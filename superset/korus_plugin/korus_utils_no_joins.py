from __future__ import annotations

import time
import uuid
from typing import Any, Optional
from collections import defaultdict

import sqlalchemy as sa
from sqlalchemy.sql import Select, column
from sqlalchemy.sql.selectable import Select, CTE

from dataclasses import dataclass, field

import re

from superset.korus_plugin.korus_utils import (
    KorusUtils,
    SELECTOR_DATASOURCES,
    PRODUCT_SELECTOR_NAME,
    HIER_NUM_COLUMN,
    CHAR_SOFT_EMPTY,
    logger
)
from superset.constants import CHARS_SELECTOR_NAME, SOFT_CHARS_ORDER_TABLE

# флаг для отключения плавающих на stage и prod. на время, пока там не появится soft_chars_order
_soft_chars_available: bool = True

@dataclass
class ProductSearchExpression:
    """Разобранное выражение поиска продуктов."""
    operation: str                        # "contains" | "starts_with" | "not_contains" | "or" | "wildcard"
    term: str = ""                        # для contains, starts_with
    terms: list[str] = field(default_factory=list)  # для or

def _parse_product_search(raw_search: str) -> ProductSearchExpression | None:
    """
    Разбирает строку поиска в структурированное выражение поиска продуктов.

    Поддерживаются форматы:
    - foa          — поиск подстроки (обычное поведение)
    - "foa"        — поиск подстроки, кавычки просто убираются
    - !foa / $foa  — продукт должен начинаться с этой подстроки
    - -foa         — вернуть всё, где term отсутствует (обратный поиск)
    - foa * mon    — между словами хотя бы одно слово, порядок важен
    - foa | mon    — совпадение по любому из перечисленных слов

    Parameters
    ----------
    raw_search: str
        Сырая строка поиска, как она пришла с фронта (может быть с лишними пробелами)

    Returns
    -------
    ProductSearchExpression | None
        Разобранное выражение поиска, либо None если строка пустая
    """
    # Обрезаем пробелы
    cleaned = raw_search.strip()
    if not cleaned:
        return None

    # "foa" → кавычки просто убираем, дальше обычный поиск подстроки
    if cleaned.startswith('"') and cleaned.endswith('"') and len(cleaned) > 2:
        return ProductSearchExpression(
            operation="contains",
            term=cleaned[1:-1].lower(),
        )

    # !foa или $foa → продукт должен начинаться с этой подстроки
    if cleaned[0] in ("!", "$"):
        return ProductSearchExpression(
            operation="starts_with",
            term=cleaned[1:].lower(),
        )

    # -foa → вернуть всё, где term отсутствует (обратный поиск)
    if cleaned[0] == "-" and len(cleaned) > 1:
        return ProductSearchExpression(
            operation="not_contains",
            term=cleaned[1:].lower(),
        )

    # foa * mon → между словами должно быть хотя бы одно слово.
    # Порядок слов важен, позиция первого слова в строке — нет.
    # Например: "salon foa extra mon" → совпадёт,
    #           "foa mon" → не совпадёт (ноль слов между, нужно хотя бы одно)
    if "*" in cleaned:
        parts = []
        for part in cleaned.split("*"):
            part = part.strip().lower()
            if part:
                parts.append(part)
        # Нужно минимум два непустых слова вокруг *, иначе выражение
        # бессмысленно — проваливаемся в обычный contains ниже
        if len(parts) >= 2:
            # Собираем регулярку: mon\s+\S+.*?professional
            # \s+\S+ гарантирует хотя бы одно слово между частями.
            # re.escape защищает от спецсимволов в именах (точки, скобки и т.д.)
            regex = r"\s+\S+.*?".join(re.escape(part) for part in parts)
            return ProductSearchExpression(
                operation="wildcard",
                term=regex,
            )

    # foa | mon → совпадение по любому из слов через ИЛИ
    if "|" in cleaned:
        terms = []
        for part in cleaned.split("|"):
            part = part.strip().lower()
            if part:
                terms.append(part)

        if terms:
            return ProductSearchExpression(operation="or", terms=terms)

    # foa → обычный поиск подстроки, поведение по умолчанию
    return ProductSearchExpression(operation="contains", term=cleaned.lower())

def _matches_product_name(prod_name: str, expression: ProductSearchExpression) -> bool:
    """
    Проверяет, совпадает ли имя продукта с выражением поиска.

    Поиск идёт только по последнему сегменту prod_name (после последнего '|-|'),
    т.е. по собственному имени узла, а не по всему пути от корня.

    Parameters
    ----------
    prod_name: str
        Полное имя продукта с путём от корня, сегменты разделены '|-|'
    expression: ProductSearchExpression
        Разобранное выражение поиска (см. _parse_product_search)

    Returns
    -------
    bool
        True, если последний сегмент имени совпадает с выражением поиска
    """
    # Берём только собственное имя узла, а не весь путь от корня.
    last_segment = prod_name.split("|-|")[-1].lower()

    # foa, "foa" → обычный поиск подстроки
    if expression.operation == "contains":
        return expression.term in last_segment

    # -foa → совпадение, если term НЕ содержится в имени
    if expression.operation == "not_contains":
        return expression.term not in last_segment

    # !foa, $foa → имя должно начинаться с term, а не просто содержать его
    if expression.operation == "starts_with":
        return last_segment.startswith(expression.term)

    # foa * mon → поиск по регулярке, term содержит паттерн вида "foa\s+\S+.*?mon"
    if expression.operation == "wildcard":
        return bool(re.search(expression.term, last_segment))

    # foa | mon → достаточно совпадения хотя бы с одним словом из списка
    if expression.operation == "or":
        return any(term in last_segment for term in expression.terms)

    # Неизвестная операция — считаем, что совпадения нет
    return False

def _apply_search_with_ancestors(
    products: list[dict[str, Any]],
    search: str,
    selected_levels: list[int],
    filter_levels: Optional[set[int]] = None,
) -> list[dict[str, Any]]:
    """
    Применяет фильтрацию по поисковой строке только на выбранных уровнях иерархии.

    Для каждого совпавшего продукта:
    - поднимается вверх по prod_parent_tag и добавляет всех предков
    - спускается вниз по children_by_parent до max(selected_levels) и добавляет потомков

    Parameters
    ----------
    products: list[dict[str, Any]]
        Плоский список продуктов.
    search: str
        Поисковая строка.
    selected_levels: list[int]
        Список выбранных уровней — поиск идёт ТОЛЬКО по ним.

    Returns
    -------
    list[dict[str, Any]]
        Отфильтрованный список продуктов, включая предков и потомков совпавших продуктов.
    """
    # Если нет продуктов или поисковой строки, возвращаем как есть
    if not products or not search:
        return products

    # Приводим поисковую строку к нижнему регистру для case-insensitive поиска
    #search_lower = search.lower()

    # Разбираем строку поиска в структурированное выражение.
    # Например: "foa" → contains, "!foa" → starts_with, "foa | mon" → or.
    # Если строка пустая или невалидная (например "|") — возвращаем все продукты без фильтрации
    expression = _parse_product_search(search)
    if expression is None:
        return products

    selected_levels_set = set(selected_levels)
    max_keep_level = max(selected_levels)
    if filter_levels:
        max_keep_level = max(max_keep_level, max(filter_levels))

    # Создаём индекс продуктов по (order_id, prod_tag) для быстрого доступа O(1)
    # Это нужно, чтобы быстро находить родителей по prod_parent_tag
    products_index: dict[tuple[int, str], dict[str, Any]] = {}
    children_by_parent: dict[tuple[int, str], list[dict[str, Any]]] = defaultdict(list)
    for p in products:
        key = (int(p["order_id"]), str(p["prod_tag"]))
        products_index[key] = p
        parent_tag = str(p.get("prod_parent_tag") or "")
        if parent_tag:
            children_by_parent[(int(p["order_id"]), parent_tag)].append(p)


    # Находим все продукты, чьё имя совпадает с выражением поиска.
    # Для всех операторов, кроме "starts_with", матчим по склеенному пути всех выбранных уровней вдоль ветки
    # Проверяем только продукты на выбранных уровнях (selected_levels),
    # чтобы не матчить промежуточные уровни, которые пользователь не выбирал
    matched_keys: set[tuple[int, str]] = set()
    for p in products:
        if int(p.get("prod_level", 0)) not in selected_levels_set:
            continue

        if expression.operation != "starts_with":
            # Собираем сегменты выбранных уровней, поднимаясь от текущего узла к корню.
            # Например: узел уровня 3 → поднимаемся до уровня 2 →  до уровня 1,
            # но в segments попадут только те, чей уровень в selected_levels_set
            segments = []
            node = p
            while node:
                if int(node["prod_level"]) in selected_levels_set:
                    segments.append(node["prod_name"].split("|-|")[-1])
                parent_tag = node.get("prod_parent_tag") or ""
                if not parent_tag:
                    break
                node = products_index.get((int(node["order_id"]), parent_tag))

            # segments собраны снизу вверх — разворачиваем в порядке уровней
            segments.reverse()
            combined = " ".join(segments)
            if _matches_product_name(combined, expression):
                matched_keys.add((int(p["order_id"]), str(p["prod_tag"])))
        else:
            name = str(p.get("prod_name", ""))
            #last_part = name.split("|-|")[-1] if "|-|" in name else name
            #if search_lower in last_part.lower():
            if _matches_product_name(name, expression):
                matched_keys.add((int(p["order_id"]), str(p["prod_tag"])))

    if not matched_keys:
        return []

    # Начинаем с множества совпавших продуктов
    keep: set[tuple[int, str]] = set(matched_keys)
    
    # Для каждого совпавшего продукта поднимаемся вверх по иерархии
    # и добавляем всех предков в множество keep, даже если они не совпали с поиском
    for key in list(matched_keys):
        prod = products_index.get(key)
        if prod is None:
            continue

        order_id = int(prod["order_id"])

        # Идём ВВЕРХ — добавляем всех предков до корня
        parent_tag = str(prod.get("prod_parent_tag") or "")
        while parent_tag:
            parent_key = (order_id, parent_tag)
            parent = products_index.get(parent_key)
            if parent is None:
                break
            keep.add(parent_key)
            parent_tag = str(parent.get("prod_parent_tag") or "")

    # Идём ВНИЗ — добавляем потомков до max(selected_levels)
    # Запускаем от всех совпавших продуктов сразу
    stack: list[tuple[int, str]] = list(matched_keys)
    while stack:
        cur_key = stack.pop()
        for child in children_by_parent.get(cur_key, []):
            child_level = int(child.get("prod_level", 0))
            if child_level > max_keep_level:
                continue
            child_key = (int(child["order_id"]), str(child["prod_tag"]))
            if child_key in keep:
                continue
            keep.add(child_key)
            stack.append(child_key)
    
    # Возвращаем только те продукты, которые либо совпали с поиском, либо являются предками совпавших
    return [p for p in products if (int(p["order_id"]), str(p["prod_tag"])) in keep]

def _filter_basic_products(
    basic_products: dict[str, Any],
    search: str,
) -> dict[str, Any]:
    """
    Фильтрует basic_products по поисковой строке.

    Поиск идёт по ключам словаря (комбинированным именам),
    используя тот же парсер и матчер, что и для обычных продуктов.
    Поскольку ключ не содержит '|-|', _matches_product_name
    будет искать по всей строке целиком, по продукту "SUPER PREMIUM LAGER".

    Parameters
    ----------
    basic_products: dict[str, Any]
        Словарь базовых продуктов (результат _build_basic_products)
    search: str
        Сырая строка поиска с фронта

    Returns
    -------
    dict[str, Any]
        Отфильтрованный словарь
    """
    if not search or not basic_products:
        return basic_products

    expression = _parse_product_search(search)
    if expression is None:
        return basic_products

    # Переиспользуем _matches_product_name — для строки без '|-|'
    # она ищет по всей строке целиком
    filtered = {}
    for name, data in basic_products.items():
        if _matches_product_name(name, expression):
            filtered[name] = data
    return filtered

def build_hierarchy_tree(
    products: list[dict],
    selected_levels: list[int],
    hierarchy_filters: Optional[list[dict]] = None,
    build_filters: bool = True,
    min_loaded_level: int = 1,
) -> tuple[dict, dict, list[dict]]:
    """
    Строит дерево иерархии продуктов из плоского списка, используя связи parent_tag.
    
    Это основная функция построения дерева. Она:
    1. Индексирует продукты для быстрого доступа
    2. Применяет фильтры по уровням (если есть)
    3. Строит вложенную структуру дерева рекурсивно
    
    Parameters
    ----------
    products: list[dict]
        Список продуктов с полями: prod_tag, prod_parent_tag, prod_level,
        prod_name, prod_level_name, prod_display_order, order_id
    selected_levels: list[int]
        Список выбранных уровней (например, [1, 2, 3])
    hierarchy_filters: Optional[list[dict]]
        Фильтры по именам продуктов на каждом уровне
    build_filters: bool
        Если False, агрегация опций фильтров пропускается для снижения CPU и памяти.
    min_loaded_level: int
        Минимальный уровень иерархии, присутствующий во входных `products`.
        Используется для определения корней, когда верхние уровни не загружены
        (например, загружены только уровни 5..9).
        
    Returns
    -------
    tuple[dict, dict, list[dict]]
        (products_tree, filters_dict, levels_list, keep_keys).
        keep_keys — продукты, прошедшие фильтры по уровням (None, если фильтров нет)
    """
    # Если продуктов нет, возвращаем пустые структуры
    if not products:
        return {}, {}, [], None

    # Определяем максимальный выбранный уровень (нужно для логики фильтрации)
    max_selected = max(selected_levels) if selected_levels else 0

    # ИНДЕКСАЦИЯ: Создаём словари (dict) для быстрого поиска продуктов
    # 
    # Что такое "индексация" в этом контексте?
    # Это НЕ про SQL-индексы в БД, а про создание Python-словарей для O(1) поиска.
    #
    # БЕЗ индексации (плохо для больших объёмов):
    #   products = [prod1, prod2, ..., prod_1_600_000]  # список из 1.6M элементов
    #   Чтобы найти продукт с tag="ABC", нужно пройти весь список: O(n)
    #   for prod in products:  # может быть 1.6M итераций!
    #       if prod['prod_tag'] == 'ABC':
    #           return prod
    #
    # С индексацией (хорошо):
    #   products_index = {(order_id, tag): prod, ...}  # словарь
    #   Чтобы найти продукт: products_index[(123, 'ABC')]  # O(1) - мгновенно!
    #
    # Индексы, которые мы создаём:
    # - products_index: быстрый поиск продукта по (order_id, prod_tag) - O(1)
    #   Используется когда нужно найти продукт по его тегу (например, найти родителя по parent_tag)
    #
    # - children_by_parent: список детей для каждого родителя - для построения дерева
    #   Ключ = (order_id, parent_tag), значение = список всех детей этого родителя
    #   Используется при рекурсивном обходе дерева: зная родителя, сразу получаем всех его детей
    #
    # - roots_by_order: корневые узлы для каждого order_id
    #   Используется для определения, с каких узлов начинать построение дерева
    #
    # - products_by_level: индекс продуктов по уровню (только если есть фильтры)
    #   Ключ = уровень (1, 2, 3...), значение = список всех продуктов этого уровня
    #   Оптимизация: вместо сканирования всего списка products для каждого уровня фильтра,
    #   сразу берём продукты нужного уровня
    products_index: dict[tuple[int, str], dict] = {}
    children_by_parent: dict[tuple[int, str], list[dict]] = defaultdict(list)
    roots_by_order: dict[int, list[dict]] = defaultdict(list)
    products_by_level: Optional[dict[int, list[dict]]] = defaultdict(list) if hierarchy_filters else None

    # Проходим по всем продуктам один раз и строим все индексы одновременно
    # Это оптимизация: вместо нескольких проходов делаем один
    for prod in products:
        order_id = prod["order_id"]
        tag = prod["prod_tag"]
        parent_tag = prod.get("prod_parent_tag") or ""
        level = prod.get("prod_level")

        # Индекс для быстрого поиска продукта по ключу (order_id, prod_tag)
        # Теперь вместо поиска по списку можем сразу получить продукт: products_index[(123, 'ABC')]
        products_index[(order_id, tag)] = prod

        # Если у продукта есть родитель, добавляем его в список детей родителя
        # Это нужно для построения дерева: зная родителя, можем найти всех его детей
        if parent_tag:
            children_by_parent[(order_id, parent_tag)].append(prod)
    
        # Если есть фильтры, строим индекс по уровням для оптимизации
        # Вместо того чтобы каждый раз сканировать весь список products для уровня N,
        # мы сразу знаем, какие продукты на уровне N
        if products_by_level is not None and isinstance(level, int):
            products_by_level[level].append(prod)

    # Определяем корневые узлы для обхода дерева:
    # - если загружен верх (min_loaded_level == 1), корни = продукты уровня 1 без родителя
    # - если загружен срез (например 5..9), корни = продукты уровня min_loaded_level,
    #   у которых нет родителя в загруженном наборе (или prod_parent_tag пустой)
    # Это нужно, чтобы начать построение дерева с правильных узлов
    for prod in products:
        level = int(prod.get("prod_level", 0))
        if level != min_loaded_level:
            continue
        order_id = prod["order_id"]
        parent_tag = prod.get("prod_parent_tag") or ""
        # Узел считается корневым, если:
        # 1. У него нет родителя (prod_parent_tag пустой), ИЛИ
        # 2. Родитель не присутствует в загруженном наборе (не загружен верхний уровень)
        if not parent_tag or (order_id, parent_tag) not in products_index:
            roots_by_order[order_id].append(prod)

    # keep_keys: множество продуктов, которые нужно оставить после применения фильтров
    # Если фильтров нет, keep_keys = None, и все продукты проходят дальше
    keep_keys: Optional[set[tuple[int, str]]] = None

    # Применяем фильтры по уровням (если есть)
    # Логика фильтрации работает в несколько проходов для корректной обработки всех случаев
    if hierarchy_filters:
        # Множество продуктов, которые нужно оставить после фильтрации
        valid_products: set[tuple[int, str]] = set()
        # Множество уровней, на которых есть активные фильтры (для оптимизации)
        active_filter_levels: set[int] = set()

        # ============================================================
        # ПРОХОД 1: Применяем фильтры к продуктам на их уровне
        # ============================================================
        # Для каждого уровня с фильтром находим все продукты, которые соответствуют фильтру.
        # 
        # Два случая:
        # 1. Фильтр на уровне <= max_selected (выбран для отображения):
        #    - Добавляем совпавшие продукты напрямую в valid_products
        # 
        # 2. Фильтр на уровне > max_selected (ниже выбранных):
        #    - Находим совпавшие продукты на нижнем уровне
        #    - Поднимаемся вверх по иерархии до ближайшего выбранного уровня
        #    - Добавляем родителя на выбранном уровне
        #    Пример: выбран уровень 3, фильтр на уровне 5 ->
        #            находим продукты уровня 5, которые совпали,
        #            поднимаемся до уровня 3 и добавляем родителя
        for filter_level, filter_config in enumerate(hierarchy_filters, start=1):
            filtered_names = filter_config.get("filteredNames") or []
            if not filtered_names:
                continue
            active_filter_levels.add(filter_level)

            matching_products: set[tuple[int, str]] = set()

            # Используем индекс products_by_level для оптимизации:
            # вместо сканирования всего списка products для каждого уровня,
            # сразу берём продукты нужного уровня
            for prod in (products_by_level.get(filter_level, []) if products_by_level is not None else products):
                if prod["prod_level"] != filter_level:
                    continue

                # Извлекаем последнюю часть имени (после разделителя '|-|')
                # Это нужно, потому что prod_name может содержать полный путь, а фильтр применяется к последней части
                name_parts = str(prod["prod_name"]).split("|-|")
                last_part = name_parts[-1] if name_parts else str(prod["prod_name"])
                prod_key = (prod["order_id"], prod["prod_tag"])

                # Проверяем соответствие фильтру:
                # - reversedFilter = True: оставляем продукты, которых НЕТ в filteredNames
                # - reversedFilter = False: оставляем продукты, которые ЕСТЬ в filteredNames
                if filter_config.get("reversedFilter"):
                    if last_part not in filtered_names:
                        matching_products.add(prod_key)
                else:
                    if last_part in filtered_names:
                        matching_products.add(prod_key)

            # Если фильтр на уровне <= max_selected (выбран для отображения),
            # добавляем совпавшие продукты напрямую
            if filter_level <= max_selected:
                valid_products.update(matching_products)
            else:
                # Если фильтр на уровне > max_selected (ниже выбранных),
                # нужно найти родителей совпавших продуктов на выбранных уровнях
                # Например: выбран уровень 3, фильтр на уровне 5 ->
                # находим продукты уровня 5, которые совпали, и добавляем их родителей на уровне 3
                for prod_key in matching_products:
                    current_prod = products_index.get(prod_key)
                    if current_prod is None:
                        continue
                    order_id = current_prod["order_id"]

                    # Поднимаемся вверх по иерархии до ближайшего выбранного уровня
                    while current_prod["prod_level"] > max_selected:
                        parent_tag = current_prod.get("prod_parent_tag") or ""
                        if not parent_tag:
                            break
                        parent_key = (order_id, parent_tag)
                        parent_prod = products_index.get(parent_key)
                        if parent_prod is None:
                            break
                        current_prod = parent_prod

                    # Если дошли до выбранного уровня, добавляем родителя
                    if current_prod["prod_level"] in selected_levels:
                        valid_products.add((order_id, current_prod["prod_tag"]))

        # Вспомогательная функция: проверяет, соответствует ли продукт фильтру на своём уровне
        def _matches_level_filter(prod: dict[str, Any], level: int) -> bool:
            # Если фильтров нет или уровень вне диапазона фильтров, продукт проходит
            if not hierarchy_filters or level > len(hierarchy_filters):
                return True
            cfg = hierarchy_filters[level - 1]
            names = cfg.get("filteredNames") or []
            if not names:
                return True
            # Извлекаем последнюю часть имени и проверяем соответствие
            nm = str(prod.get("prod_name", ""))
            last_part = (nm.split("|-|")[-1] if nm else "")
            if cfg.get("reversedFilter"):
                return last_part not in names
            return last_part in names

        # Вспомогательная функция: добавляет всех потомков продукта, которые соответствуют фильтрам
        # Используется для того, чтобы при наличии фильтра на верхнем уровне
        # добавить все подходящие продукты на выбранных уровнях ниже
        def _add_descendants(start_key: tuple[int, str]) -> None:
            # Используем стек для итеративного обхода (избегаем рекурсии для глубоких деревьев)
            stack: list[tuple[int, str]] = [start_key]
            while stack:
                cur_key = stack.pop()
                cur_prod = products_index.get(cur_key)
                if cur_prod is None:
                    continue
                cur_level = int(cur_prod.get("prod_level", 0))
                # Не добавляем потомков, если уже достигли max_selected
                if cur_level >= max_selected:
                    continue
                # Обрабатываем всех детей текущего продукта
                for child in children_by_parent.get(cur_key, []):
                    child_level = int(child.get("prod_level", 0))
                    if child_level > max_selected:
                        continue
                    # Проверяем, соответствует ли ребёнок фильтру на своём уровне
                    if not _matches_level_filter(child, child_level):
                        continue
                    child_key = (int(child["order_id"]), str(child["prod_tag"]))
                    if child_key in valid_products:
                        continue
                    valid_products.add(child_key)
                    stack.append(child_key)

        # Проверяем, есть ли фильтры на уровнях ниже выбранных
        has_filters_below = any(
            level > max_selected and (hierarchy_filters[level - 1].get("filteredNames") or [])
            for level in range(1, len(hierarchy_filters) + 1)
        )

        # Проверяем, есть ли фильтры на уровнях <= max_selected (на выбранных или выше)
        has_filters_at_or_above = any(level <= max_selected for level in active_filter_levels)

        # ============================================================
        # ПРОХОД 2: Добавляем продукты на выбранных уровнях
        # ============================================================
        # Этот проход нужен, чтобы добавить продукты на выбранных уровнях,
        # у которых НЕТ фильтра (или фильтр пустой).
        # 
        # Важно: работает по-разному в зависимости от наличия фильтров:
        # 
        # 1. Если есть фильтры на уровнях <= max_selected (на выбранных или выше):
        #    - НЕ добавляем "всё" на уровнях без фильтра
        #    - Вместо этого добавляем только потомков продуктов, которые уже в valid_products
        #    - Это нужно, чтобы верхние фильтры реально ограничивали выбранный уровень
        #    Пример: фильтр на уровне 3 (MANUFACTURER), выбран уровень 4 (BRAND) ->
        #            добавляем только те BRAND, которые являются потомками совпавших MANUFACTURER
        # 
        # 2. Если нет фильтров ниже выбранных:
        #    - Добавляем все продукты на уровнях <= max_selected, у которых нет фильтра
        #    Пример: выбран уровень 3, фильтров нет ->
        #            добавляем все продукты уровня 3 (и уровней 1-2 для построения дерева)
        if has_filters_at_or_above:
            # Для каждого продукта, который уже в valid_products, добавляем его потомков
            # которые соответствуют фильтрам на своих уровнях
            for key in list(valid_products):
                prod = products_index.get(key)
                if prod is None:
                    continue
                lvl = int(prod.get("prod_level", 0))
                if lvl <= max_selected and _matches_level_filter(prod, lvl):
                    _add_descendants(key)
        elif not has_filters_below:
            # Если нет фильтров ниже выбранных, добавляем все продукты на уровнях <= max_selected,
            # у которых нет фильтра (или фильтр пустой)
            for prod in products:
                if prod["prod_level"] > max_selected:
                    continue
                level = prod["prod_level"]
                prod_key = (prod["order_id"], prod["prod_tag"])
                if prod_key in valid_products:
                    continue
                # Если на этом уровне нет фильтра, добавляем продукт
                if level > len(hierarchy_filters) or not (hierarchy_filters[level - 1].get("filteredNames") or []):
                    valid_products.add(prod_key)

        # ============================================================
        # ПРОХОД 3: Добавляем предков продуктов (чтобы дерево было полным)
        # ============================================================
        # Этот проход нужен, чтобы построить полные пути от корня до листьев.
        # Для каждого продукта в valid_products поднимаемся вверх по иерархии
        # и добавляем всех предков, НО только тех, которые соответствуют фильтрам
        # на своих уровнях (или не имеют фильтров).
        # 
        # Если предок не соответствует фильтру на своём уровне, останавливаемся
        # (не добавляем его и не идём выше).
        # 
        # Пример: продукт уровня 5 в valid_products ->
        #         добавляем предка уровня 4 (если соответствует фильтру или фильтра нет),
        #         затем предка уровня 3 (если соответствует), и т.д. до корня
        products_to_add: set[tuple[int, str]] = set()
        for prod_key in list(valid_products):
            ancestor = products_index.get(prod_key)
            if ancestor is None:
                continue
            order_id = ancestor["order_id"]

            # Поднимаемся вверх по иерархии до корня
            while True:
                parent_tag = ancestor.get("prod_parent_tag") or ""
                if not parent_tag:
                    break
                parent_key = (order_id, parent_tag)
                parent_prod = products_index.get(parent_key)
                if parent_prod is None:
                    break

                # Проверяем, соответствует ли предок фильтру на своём уровне
                parent_level = parent_prod["prod_level"]
                if parent_level <= len(hierarchy_filters):
                    filter_config = hierarchy_filters[parent_level - 1]
                    filtered_names = filter_config.get("filteredNames") or []
                    if filtered_names:
                        name_parts = str(parent_prod["prod_name"]).split("|-|")
                        last_part = name_parts[-1] if name_parts else str(parent_prod["prod_name"])
                        # Если предок не соответствует фильтру, останавливаемся
                        # (не добавляем его и не идём выше)
                        if filter_config.get("reversedFilter"):
                            if last_part in filtered_names:
                                break
                        else:
                            if last_part not in filtered_names:
                                break

                # Предок соответствует фильтру (или фильтра нет), добавляем его
                products_to_add.add(parent_key)
                ancestor = parent_prod

        # Объединяем valid_products с предками
        valid_products.update(products_to_add)
        # keep_keys - это финальное множество продуктов, которые нужно оставить
        keep_keys = valid_products
    
    # Сортируем детей каждого родителя по prod_display_order
    # Это нужно для правильного порядка отображения в UI
    # (продукты должны отображаться в том порядке, в котором они идут в БД)
    for key in children_by_parent:
        children_by_parent[key].sort(key=lambda x: x.get('prod_display_order', 0))
    
    # ============================================================
    # ПОСТРОЕНИЕ ДЕРЕВА: Преобразуем плоский список в вложенную структуру
    # ============================================================
    # Итоговая структура дерева:
    # {
    #   'tag1': {'n': 'Name1', 'c': {
    #     'tag2': {'n': 'Name2', 'c': {
    #       'tag3': {'n': 'Name3'}
    #     }}
    #   }}
    # }
    # где 'n' = name (имя продукта), 'c' = children (дети)
    # 
    # Алгоритм:
    # 1. Находим все уникальные order_id (разные заказы могут иметь разные иерархии)
    # 2. Для каждого order_id находим корневые узлы (уровень min_loaded_level)
    # 3. Для каждого корня рекурсивно строим пути до листьев
    # 
    # products_tree: вложенная структура дерева (изменяется рекурсивно)
    # filters_dict: опции фильтров по имени уровня {level_name: {option1, option2, ...}}
    # levels_dict: имена уровней {level_num: level_name}
    products_tree: dict = defaultdict(dict)
    filters_dict: dict[str, set] = defaultdict(set) if build_filters else {}
    levels_dict: dict[int, str] = {}
    
    # Для каждого order_id начинаем построение дерева с корневых узлов
    # Разные заказы могут иметь разные иерархии продуктов
    for order_id, roots in roots_by_order.items():
        # Сортируем корни по display_order
        roots.sort(key=lambda x: x.get("prod_display_order", 0))
        for root in roots:
            # Если есть фильтры, проверяем, что корень в keep_keys
            if keep_keys is not None and (order_id, root.get("prod_tag")) not in keep_keys:
                continue
            # Рекурсивно строим пути от корня
            _build_paths_recursive(
                root,
                order_id,
                products_index,
                children_by_parent,
                selected_levels,
                products_tree,
                filters_dict,
                levels_dict,
                path_by_level={},
                keep_keys=keep_keys,
                build_filters=build_filters,
            )
    
    # Преобразуем levels_dict в список для ответа API
    # Формат: [{'#': '1', 'n': 'Level Name'}, ...]
    levels_list = [
        {'#': str(level), 'n': name}
        for level, name in sorted(levels_dict.items())
        if level in selected_levels
    ]
    
    return dict(products_tree), dict(filters_dict), levels_list, keep_keys

def _build_basic_products(
    products: list[dict[str, Any]],
    selected_levels: list[int],
    prod_hier_level: int,
) -> dict[str, Any]:
    """
    Строит словарь базовых продуктов — комбинаций последних сегментов
    имён вдоль каждой ветки дерева по выбранным уровням.

    Комбинации строятся строго в рамках одной ветки дерева.
    Например: выбраны уровни [5, 7], ветка SUPER PREMIUM → LAGER
    → комбинация "SUPER PREMIUM LAGER".

    Parameters
    ----------
    products: list[dict[str, Any]]
        Плоский список продуктов из БД (до фильтрации по s)
    selected_levels: list[int]
        Выбранные уровни иерархии
    prod_hier_level: int
        Текущий уровень иерархии продуктов (значение h в ответе)

    Returns
    -------
    dict[str, Any]
        Словарь {комбинация: {"h": ..., "cp": {...}}}
    """
    if not products or not selected_levels:
        return {}

    selected_levels_sorted = sorted(selected_levels)
    max_selected = max(selected_levels_sorted)
    selected_set = set(selected_levels_sorted)

    # Строим индексы — тот же паттерн, что в _apply_search_with_ancestors
    children_by_parent: dict[tuple[int, str], list[dict[str, Any]]] = defaultdict(list)
    products_index: dict[tuple[int, str], dict[str, Any]] = {}

    for p in products:
        order_id = int(p["order_id"])
        tag = str(p["prod_tag"])
        products_index[(order_id, tag)] = p
        parent_tag = str(p.get("prod_parent_tag") or "")
        if parent_tag:
            children_by_parent[(order_id, parent_tag)].append(p)

    # Находим корневые узлы — продукты, чей родитель не в загруженном наборе.
    # Это верхние точки входа для обхода дерева
    roots = []
    for p in products:
        order_id = int(p["order_id"])
        parent_tag = str(p.get("prod_parent_tag") or "")
        if not parent_tag or (order_id, parent_tag) not in products_index:
            roots.append(p)

    result: dict[str, Any] = {}

    def _walk(product: dict[str, Any], path: list[tuple[str, int, str]]) -> None:
        """
        Рекурсивный обход дерева от корня к листьям.
        На каждом выбранном уровне добавляем последний сегмент имени в путь.
        При достижении max(selected_levels) — формируем комбинацию.
        """
        level = int(product["prod_level"])
        order_id = int(product["order_id"])
        tag = str(product["prod_tag"])

        # Если уровень выбран — добавляем последний сегмент имени в путь
        if level in selected_set:
            name = str(product.get("prod_name", ""))
            last_segment = name.split("|-|")[-1]
            level_name = str(product.get("prod_level_name", ""))
            path = path + [(last_segment, level, level_name)]

        # Достигли самого глубокого выбранного уровня — формируем комбинацию
        if level == max_selected:
            if path:
                # Ключ комбинации — конкатенация сегментов через пробел
                combo_name = " ".join(segment for segment, _, _ in path)
                # Первый встреченный путь побеждает (дубликаты пропускаем)
                if combo_name not in result:
                    cp = []
                    for segment, lvl, lvl_name in path:
                        cp.append({"n": segment, "l": lvl, "t": lvl_name})
                    result[combo_name] = {
                        "h": prod_hier_level,
                        "cp": cp,
                    }
            return

        # Спускаемся к детям, продолжаем обход до max_selected
        for child in children_by_parent.get((order_id, tag), []):
            if int(child["prod_level"]) <= max_selected:
                _walk(child, path)

    # Запускаем обход от каждого корня
    for root in roots:
        _walk(root, [])

    return result

def _build_single_level_result(
    products: list[dict[str, Any]],
    selected_level: int,
    build_filters: bool,
    hierarchy_filters: Optional[list[dict]] = None,
) -> tuple[dict[str, Any], dict[str, set[str]], list[dict[str, str]], set[tuple[int, str]]]:
    """
    Строит плоское "дерево" для одного выбранного уровня (fast-path оптимизация).

    Когда выбран только один уровень и UX не требует веток/путей, можно вернуть
    простую структуру {tag: {n: name}} без построения полного дерева.
    Это значительно ускоряет обработку для больших иерархий.

    Parameters
    ----------
    products: list[dict[str, Any]]
        Строки продуктов (уже отфильтрованные), содержащие минимум prod_tag, prod_name,
        prod_level, prod_level_name, prod_display_order.
    selected_level: int
        Номер выбранного уровня.
    build_filters: bool
        Если True, агрегирует опции фильтров для этого уровня.
    hierarchy_filters: Optional[list[dict]]
        Фильтры по уровням (для применения фильтра на выбранном уровне).

    Returns
    -------
    tuple[dict[str, Any], dict[str, set[str]], list[dict[str, str]]]
        (products_tree, filters_dict, levels_list, keep_keys).
        keep_keys — продукты, прошедшие фильтр по уровню (используется для basic_products)
    """
    # Инициализация структур результата
    products_tree: dict[str, Any] = {}
    filters_dict: dict[str, set[str]] = defaultdict(set) if build_filters else {}
    level_name: str = ""
    keep_keys: set[tuple[int, str]] = set()
    
    # Извлекаем фильтр для выбранного уровня (если есть)
    level_filter: dict[str, Any] = (
        hierarchy_filters[selected_level - 1]
        if hierarchy_filters and len(hierarchy_filters) >= selected_level
        else {}
    )
    filtered_names = level_filter.get("filteredNames") or []
    reversed_filter = bool(level_filter.get("reversedFilter"))

    # Проходим по всем продуктам и обрабатываем только те, что на выбранном уровне
    for prod in products:
        if int(prod.get("prod_level", 0)) != selected_level:
            continue
        tag = str(prod.get("prod_tag", ""))
        name = str(prod.get("prod_name", ""))
        if not tag:
            continue

        # Применяем фильтр на выбранном уровне (если есть)
        if filtered_names:
            name_parts = name.split("|-|")
            last_part = name_parts[-1] if name_parts else name
            # reversedFilter = True: пропускаем продукты, которые ЕСТЬ в filteredNames
            # reversedFilter = False: пропускаем продукты, которых НЕТ в filteredNames
            if reversed_filter:
                if last_part in filtered_names:
                    continue
            else:
                if last_part not in filtered_names:
                    continue

        # Добавляем продукт в дерево (плоская структура, без вложенности)
        products_tree[tag] = {"n": name}
        keep_keys.add((int(prod["order_id"]), tag))

        # Сохраняем имя уровня (берём из первого продукта)
        if not level_name:
            level_name = str(prod.get("prod_level_name", "")) or ""

        # Если нужно собирать фильтры, добавляем опцию в filters_dict
        if build_filters and level_name:
            name_parts = name.split("|-|")
            last_part = name_parts[-1] if name_parts else name
            filters_dict[level_name].add(last_part)

    # Формируем список уровней для ответа
    levels_list = [{"#": str(selected_level), "n": level_name}] if level_name else []
    return products_tree, dict(filters_dict), levels_list, keep_keys


def _has_soft_filters(soft_chars: dict[str, Any]) -> bool:
    """
    Проверяет, есть ли хотя бы одно выбранное значение в плавающих характеристиках.

    Эта функция используется для определения, нужно ли применять фильтрацию по soft chars.
    Если хотя бы одна характеристика имеет непустой список значений, возвращает True.

    Parameters
    ----------
    soft_chars: dict[str, Any]
        Маппинг {char_name: [values]}.

    Returns
    -------
    bool
        True, если есть хотя бы один непустой список значений.
    """
    if not soft_chars or not isinstance(soft_chars, dict):
        return False
    # Проверяем, есть ли хотя бы одна характеристика с непустым списком значений
    return any(isinstance(v, (list, tuple, set)) and len(v) > 0 for v in soft_chars.values())


def _filter_products_by_soft_chars(
    products: list[dict[str, Any]],
    rls_restriction: dict[str, Any],
    soft_chars: dict[str, list[str]],
    request_id: str,
) -> list[dict[str, Any]]:
    """
    Фильтрует продукты по выбранным плавающим характеристикам и сохраняет предков для построения дерева.

    Плавающие характеристики (soft characteristics) - это дополнительные атрибуты продуктов,
    которые не привязаны к конкретному уровню иерархии. Они используются для дополнительной фильтрации.

    Логика фильтрации:
    - Продукт считается подходящим, если у него есть хотя бы одна пара (char_name, char_val)
      из выбранных фильтров (OR между парами)
    - Все предки совпавших продуктов сохраняются для поддержания целостности дерева

    Parameters
    ----------
    products: list[dict[str, Any]]
        Плоский список продуктов, загруженных из Product selector.
    rls_restriction: dict[str, Any]
        Ограничение row level security.
    soft_chars: dict[str, list[str]]
        Маппинг выбранных плавающих характеристик {char_name: [values]}.
    request_id: str
        Идентификатор запроса для логирования.

    Returns
    -------
    list[dict[str, Any]]
        Отфильтрованный список продуктов (включая необходимых предков).
    """
    if not products:
        return products

    prod_db, schema = KorusUtils.get_product_order_db()

    soft_tbl = sa.table(SOFT_CHARS_ORDER_TABLE)
    soft_tbl.schema = schema

    # chars_ds = sa.select(
    #     sa.column("order_id"),
    #     sa.column("prod_tag"),
    #     sa.column("char_name"),
    #     sa.column("char_val_name"),
    # ).select_from(soft_tbl)

    # Применяем фильтры RLS и prod_hier_level к datasource характеристик
    filters: dict[str, Any] = {}
    if rls_restriction and isinstance(rls_restriction, dict):
        rls_column = rls_restriction.get("column")
        rls_value = rls_restriction.get("value")
        if rls_column and rls_value:
            filters[rls_column] = rls_value

    # # Применяем фильтры к запросу характеристик
    # for col_name, val in filters.items():
    #     col_obj = column(col_name)
    #     if isinstance(val, (list, tuple, set)):
    #         chars_ds = chars_ds.where(col_obj.in_(val))
    #     else:
    #         chars_ds = chars_ds.where(col_obj == val)

    #tc = chars_ds.cte(name="soft_src")

    # Формируем условия для фильтрации по характеристикам
    # Логика: продукт подходит, если у него есть хотя бы одна пара (char_name, char_val)
    # из выбранных (OR между условиями)
    soft_conditions: list[Any] = []
    for ch_name, ch_vals in soft_chars.items():
        if not ch_vals:
            continue
        # Специальный случай: CHAR_SOFT_EMPTY - это характеристики без названия
        if ch_name == CHAR_SOFT_EMPTY:
            soft_conditions.append(
                sa.and_(
                    sa.column("char_name") == '',
                    sa.column("char_val_name").in_(list(ch_vals)),
                )
            )
        else:
            # Обычный случай: фильтр по конкретному char_name
            soft_conditions.append(
                sa.and_(
                    sa.column("char_name") == ch_name,
                    sa.column("char_val_name").in_(list(ch_vals)),
                )
            )

    if not soft_conditions:
        return products

    # Выполняем SQL-запрос: находим все продукты, которые имеют подходящие характеристики
    qry = (
        sa.select(
            sa.column("order_id").label("order_id"),
            sa.column("prod_tag").label("prod_tag"),
        )
        .distinct()
        .select_from(soft_tbl)
        .where(sa.or_(*soft_conditions))  # OR между всеми условиями
    )

    for col_name, val in filters.items():
        col_obj = column(col_name)
        if isinstance(val, (list, tuple, set)):
            qry = qry.where(col_obj.in_(val))
        else:
            qry = qry.where(col_obj == val)

    with prod_db.get_sqla_engine_with_context() as engine:
        with engine.connect() as conn:
            sql_str = str(qry.compile(engine, compile_kwargs={"literal_binds": True}))
            logger.info(f"[SQL][product_set_no_joins!!!!!!][{request_id}][soft_filter] {sql_str}")

            # Выполняем запрос и получаем множество совпавших продуктов
            query_start = time.perf_counter()
            res = conn.execute(qry).mappings()
            matched_keys = {(int(row["order_id"]), str(row["prod_tag"])) for row in res}
            query_end = time.perf_counter()
            logger.info(
                f"[PERF][product_set_no_joins][{request_id}] Soft chars filter query time: {query_end - query_start:.4f}s, matched: {len(matched_keys)}"
            )

    if not matched_keys:
        return []

    # Создаём индекс продуктов для быстрого поиска
    index: dict[tuple[int, str], dict[str, Any]] = {}
    for prod in products:
        index[(int(prod["order_id"]), str(prod["prod_tag"]))] = prod

    # Для каждого совпавшего продукта добавляем его и всех предков
    keep: set[tuple[int, str]] = set()
    for key in matched_keys:
        current = index.get(key)
        if not current:
            continue
        # Добавляем сам совпавший продукт
        keep.add(key)

        # Поднимаемся вверх по иерархии и добавляем всех предков
        parent_tag = current.get("prod_parent_tag") or ""
        while parent_tag:
            parent_key = (int(current["order_id"]), str(parent_tag))
            parent = index.get(parent_key)
            if not parent:
                break
            # Добавляем предка (даже если у него нет подходящих характеристик)
            keep.add(parent_key)
            parent_tag = parent.get("prod_parent_tag") or ""
            current = parent

    # Возвращаем только те продукты, которые либо совпали, либо являются предками совпавших
    return [p for p in products if (int(p["order_id"]), str(p["prod_tag"])) in keep]


def _build_paths_recursive(
    product: dict,
    order_id: int,
    products_index: dict[tuple[int, str], dict],
    children_by_parent: dict[tuple[int, str], list[dict]],
    selected_levels: list[int],
    products_tree: dict,
    filters_dict: dict[str, set],
    levels_dict: dict[int, str],
    path_by_level: dict[int, str],
    keep_keys: Optional[set[tuple[int, str]]] = None,
    build_filters: bool = True,
):
    """
    Рекурсивно строит пути в дереве продуктов.

    Эта функция обходит дерево от корня к листьям и строит вложенную структуру:
    {tag: {n: name, c: {child_tag: {...}}}}

    Parameters
    ----------
    product: dict
        Текущий продукт для обработки
    order_id: int
        ID заказа для группировки продуктов
    products_index: dict[tuple[int, str], dict]
        Индекс продуктов по (order_id, tag) для доступа O(1)
    children_by_parent: dict[tuple[int, str], list[dict]]
        Индекс детей по (order_id, parent_tag)
    selected_levels: list[int]
        Список выбранных уровней для включения в дерево
    products_tree: dict
        Структура дерева, которая строится (изменяется на месте)
    filters_dict: dict[str, set]
        Словарь опций фильтров по имени уровня (изменяется на месте)
    levels_dict: dict[int, str]
        Словарь имён уровней по номеру уровня (изменяется на месте)
    path_by_level: dict[int, str]
        Словарь {level: tag} для пути от корня до текущего узла
    keep_keys: Optional[set[tuple[int, str]]]
        Множество продуктов, которые нужно оставить (результат фильтрации)
    build_filters: bool
        Если True, собирает опции фильтров
    """
    level = product['prod_level']
    tag = product['prod_tag']
    name = product['prod_name']
    hier_name = product.get('prod_level_name', '')

    # Если есть фильтры и текущий продукт не в keep_keys, пропускаем его
    if keep_keys is not None and (order_id, tag) not in keep_keys:
        return
    
    # Добавляем текущий продукт в путь (создаём копию, чтобы не мутировать исходный)
    path_by_level = dict(path_by_level)
    path_by_level[level] = tag
    
    # Если уровень выбран для отображения, добавляем его в дерево
    if level in selected_levels:
        # Находим узел в дереве по пути (только для выбранных уровней)
        # Например, если выбран уровень 3, а мы обрабатываем продукт уровня 3,
        # нужно пройти по пути: products_tree[tag_1]['c'][tag_2]['c'][tag_3]
        node = products_tree
        for path_level in sorted(path_by_level.keys()):
            # Обрабатываем только выбранные уровни, которые выше текущего
            if path_level in selected_levels and path_level < level:
                path_tag = path_by_level[path_level]
                # Если узла ещё нет в дереве, создаём его
                if path_tag not in node:
                    # Находим продукт по тегу для получения имени
                    path_prod = products_index.get((order_id, path_tag))
                    if path_prod:
                        node[path_tag] = {
                            'n': path_prod['prod_name'],
                            'c': defaultdict(dict)  # 'c' = children
                        }
                # Переходим к следующему уровню вложенности
                node = node[path_tag]['c']
        
        # Добавляем текущий продукт в дерево
        is_last = level == max(selected_levels)
        if tag not in node:
            # Если это последний выбранный уровень, не добавляем 'c' (нет детей для отображения)
            if is_last:
                node[tag] = {'n': name}
            else:
                # Если не последний, добавляем 'c' для возможных детей
                node[tag] = {'n': name, 'c': defaultdict(dict)}
    
    # Если нужно собирать фильтры, добавляем опцию в filters_dict
    if build_filters and hier_name and level in selected_levels:
        name_parts = name.split('|-|')
        last_part = name_parts[-1] if name_parts else name
        filters_dict[hier_name].add(last_part)
    
    # Сохраняем имя уровня (берём из первого встреченного продукта этого уровня)
    if hier_name and level in selected_levels and level not in levels_dict:
        levels_dict[level] = hier_name
    
    # Рекурсивно обрабатываем дочерние продукты
    children = children_by_parent.get((order_id, tag), [])
    
    for child in children:
        # Если есть фильтры и ребёнок не в keep_keys, пропускаем его
        if keep_keys is not None and (order_id, child["prod_tag"]) not in keep_keys:
            continue
        # Обрабатываем только детей, которые на выбранных уровнях или ниже
        if child['prod_level'] <= max(selected_levels):
            _build_paths_recursive(
                child,
                order_id,
                products_index,
                children_by_parent,
                selected_levels,
                products_tree,
                filters_dict,
                levels_dict,
                path_by_level,
                keep_keys=keep_keys,
                build_filters=build_filters,
            )


def get_product_set_no_joins(
    hierarchy: list[dict[str, Any]],
    prod_hier_level: int,
    search: str,
    rls_restriction: dict[str, Any],
    what: dict[str, bool],
    soft_chars: dict[str, Any],
    use_soft_chars: bool = False,
    mode: str = "advanced", #basic
) -> dict[str, Any]:
    """
    Оптимизированная версия get_product_set без множественных JOIN'ов.

    Загружает все продукты одним простым SELECT и строит иерархию в Python.
    Этот подход устраняет дорогие JOIN'ы в ClickHouse и улучшает производительность,
    особенно для глубоких иерархий (до 13+ уровней).

    Основная идея:
    1. Загружаем все нужные продукты одним SELECT без JOIN'ов
    2. Строим индексы в Python для быстрого доступа
    3. Применяем фильтры и поиск в Python
    4. Строим дерево рекурсивно

    Parameters
    ----------
    hierarchy: list[dict[str, Any]]
        Конфигурация иерархии продуктов с флагами selected и filteredNames
    prod_hier_level: int
        Текущий уровень иерархии продуктов
    search: str
        Поисковая строка для фильтрации продуктов по имени
    rls_restriction: dict[str, Any]
        Ограничение row level security с ключами 'column' и 'value'
    what: dict[str, bool]
        Флаги, указывающие, какие части результата нужно построить
        (например, 'products' и 'filters')
    soft_chars: dict[str, Any]
        Выбранные плавающие характеристики для дополнительной фильтрации и построения
        доступных значений характеристик (возвращаются в 'chars').
    use_soft_chars: bool
        Если False, обработка плавающих характеристик полностью пропускается (нет фильтрации,
        нет получения chars). Если True, soft chars обрабатываются как обычно.
    mode: str
        Режим работы конструктора: 'basic' или 'advanced'.
        При 'basic' дополнительно строится result['basic_products'] —
        плоские комбинации продуктов по выбранным уровням.

    Returns
    -------
    dict[str, Any]
        Словарь с ключами 'products', 'filters', 'levels', 'chars', 'start_tag'
        и 'basic_products' (только если mode == 'basic')
    """
    global _soft_chars_available

    # Генерируем уникальный ID запроса для логирования
    request_id = uuid.uuid4().hex[:12]
    
    # Получаем database для продуктов
    prod_db, schema = KorusUtils.get_product_order_db()
    
    # Создаём простой CTE с фильтрами RLS и prod_hier_level
    # Это базовый запрос, к которому мы добавим фильтры по уровням
    tc: CTE = KorusUtils.get_product_order_cte(
        rls_restriction=rls_restriction,
        prod_hier_level=prod_hier_level,
        schema=schema,
    )

    # ОПТИМИЗАЦИЯ 1: Определяем выбранные уровни ДО выполнения SQL-запроса
    # Это нужно, чтобы добавить WHERE prod_level IN (...) и не загружать лишние данные
    selected_levels = []
    for s, h in enumerate(hierarchy):
        if h.get('selected'):
            selected_levels.append(s + 1)  # Уровни начинаются с 1, а не с 0
    
    # Если нет выбранных уровней, возвращаем пустой результат
    if not selected_levels:
        result = {
            'filters': defaultdict(set) if what.get('filters') else None,
            'products': defaultdict(dict) if what.get('products') else None,
            'levels': None,
            'chars': defaultdict(list),
            'start_tag': None
        }
        if mode == "basic":
            result['basic_products'] = {}
        return result

    # ОПТИМИЗАЦИЯ 2: Определяем уровни с фильтрами (даже если они ниже выбранных)
    # Это нужно, чтобы загрузить уровни с фильтрами, даже если они не выбраны для отображения
    # Например: выбран уровень 3, фильтр на уровне 5 -> нужно загрузить уровни 3, 4, 5
    filter_levels = set()
    if hierarchy:
        for level_idx, h in enumerate(hierarchy):
            level_num = level_idx + 1
            if h.get('filteredNames') and len(h.get('filteredNames', [])) > 0:
                filter_levels.add(level_num)

    # ОПТИМИЗАЦИЯ 3: Fast-path для одного уровня
    # Если выбран ровно один уровень и UX не требует веток/путей,
    # можно загрузить только этот уровень (и тем самым избежать загрузки 1..N уровней).
    # Это даёт огромный выигрыш: вместо 1.6M строк загружаем ~900K строк
    single_selected_level = selected_levels[0] if len(selected_levels) == 1 else None
    can_load_single_level_only = (
        single_selected_level is not None
        # Разрешаем fast-path только если нет фильтров на других уровнях
        # (иначе верхние фильтры не смогут ограничить выбранный уровень).
        # Например: выбран уровень 4, фильтр на уровне 3 -> нельзя использовать fast-path,
        # нужно загрузить уровни 3-4, чтобы фильтр работал
        and (not filter_levels or filter_levels == {single_selected_level})
    )

    # ОПТИМИЗАЦИЯ 4: Определяем минимальный уровень для загрузки
    # Если выбрано несколько уровней, но UX не требует верхних уровней (1..min-1),
    # можно загрузить только диапазон от min(selected_levels) до max_level_to_load.
    # Это позволяет, например, при выборе [5, 9] загрузить уровни 5..9 и построить
    # иерархию по цепочкам parent_tag внутри этого диапазона (вместо 1..9).
    min_selected_level = min(selected_levels) if selected_levels else 1
    min_level_needed = min(
        min_selected_level,
        min(filter_levels) if filter_levels else min_selected_level,
    )
    
    # Определяем максимальный уровень, который нужно загрузить
    # Нужны все уровни от min_needed до max(selected_levels, filter_levels)
    # чтобы построить полное дерево (предки нужны для путей)
    max_level_to_load = max(
        max(selected_levels) if selected_levels else 1,
        max(filter_levels) if filter_levels else 0
    )

    # Формируем список уровней для загрузки
    if can_load_single_level_only:
        # Fast-path: загружаем только один уровень
        levels_to_load = [single_selected_level]
        max_level_to_load = single_selected_level
    else:
        # Обычный путь: загружаем диапазон min_needed..max_level_to_load
        # Ранее грузили 1..max, теперь грузим min_needed..max (для снижения объёма данных).
        # Например: выбран [5, 9], фильтров нет -> загружаем 5..9 (вместо 1..9)
        start_level = max(1, int(min_level_needed))
        levels_to_load = list(range(start_level, max_level_to_load + 1))

    # Логируем оптимизацию уровней для отладки
    logger.info(
        f"[PERF][product_set_no_joins][{request_id}] Levels optimization: "
        f"selected={selected_levels}, filter={sorted(filter_levels)}, "
        f"loading={levels_to_load} (min={levels_to_load[0] if levels_to_load else None}, max={max_level_to_load})"
    )
    
    # ============================================================
    # ОСНОВНОЙ SQL-ЗАПРОС: Простой SELECT всех продуктов БЕЗ JOIN'ов
    # ============================================================
    # Ключевое отличие от старой версии: вместо множественных JOIN'ов
    # загружаем плоский список и строим дерево в Python.
    # 
    # Преимущества:
    # - ClickHouse медленно делает JOIN'ы, особенно для глубоких иерархий
    # - Один простой SELECT работает быстрее
    # - Построение дерева в Python даёт больше контроля и гибкости
    # 
    # Загружаем все поля, необходимые для построения дерева:
    # - order_id: для группировки продуктов по заказам
    # - prod_tag: уникальный идентификатор продукта
    # - prod_name: имя продукта
    # - prod_parent_tag: тег родителя (для построения связей parent-child)
    # - prod_level: уровень иерархии (1, 2, 3, ...)
    # - prod_level_name: имя уровня (для фильтров)
    # - prod_display_order: порядок отображения (для сортировки)
    qry = sa.select([
        tc.c.order_id,
        tc.c.prod_tag,
        tc.c.prod_name,
        tc.c.prod_short_name,
        tc.c.prod_parent_tag,  # Критично для построения дерева!
        tc.c.prod_level,
        tc.c.prod_level_name,
        tc.c.hier_num,
        tc.c.prod_display_order  # Нужен для сортировки
    ]).select_from(tc)
    
    # ОПТИМИЗАЦИЯ: Фильтруем по уровням в SQL, чтобы не загружать лишние данные
    # Это критично для больших иерархий: вместо 1.6M строк загружаем только нужные уровни
    # Например: выбран [5, 9] -> загружаем только уровни 5..9 (вместо 1..13)
    if levels_to_load:
        qry = qry.where(tc.c.prod_level.in_(levels_to_load))
    
    # Поисковая строка: применяем в SQL только для single-level fast-path
    # Важно: для многоуровневого ответа поиск в SQL ломает результат (теряются родители),
    # потому что если родитель не совпадает с поиском, он не попадает в выборку,
    # и дерево "рвётся". Поэтому для многоуровневых кейсов поиск применяем в Python.
    expression = _parse_product_search(search) if search else None
    is_simple_contains = expression is not None and expression.operation == "contains"

    if mode != "basic" and is_simple_contains and can_load_single_level_only:
        qry = qry.where(
            sa.func.lowerUTF8(
                sa.literal_column("splitByString('|-|', src.prod_name)[-1]")
            ).contains(expression.term)
        )
    
    # Сортируем по order_id и prod_display_order для правильного порядка отображения
    # Это гарантирует, что продукты будут в том порядке, в котором они должны отображаться в UI
    qry = qry.order_by(tc.c.order_id, tc.c.prod_display_order)
    
    # Инициализируем структуру результата
    result: dict[str, Any] = {
        'filters': defaultdict(set) if what.get('filters') else None,
        'products': defaultdict(dict) if what.get('products') else None,
        'levels': None,
        'chars': defaultdict(list),
        'start_tag': None
    }
    
    # Выполняем SQL-запрос и обрабатываем результаты
    with prod_db.get_sqla_engine_with_context() as engine:
        with engine.connect() as conn:
            # Логируем SQL-запрос для отладки
            sql_str = str(qry.compile(engine, compile_kwargs={"literal_binds": True}))
            logger.info(f"[SQL][product_set_no_joins][{request_id}][main] {sql_str}")
            
            # Загружаем все продукты из БД
            # Это единственный round-trip к ClickHouse (в отличие от старой версии с множественными JOIN'ами)
            query_start = time.perf_counter()
            resultset = conn.execute(qry).mappings()
            products = [dict(row) for row in resultset]
            query_end = time.perf_counter()
            
            logger.info(f"[PERF][product_set_no_joins][{request_id}] SQL query time: {query_end - query_start:.4f}s, rows: {len(products)}")
            
            # Если продуктов нет, возвращаем пустой результат
            if not products:
                if mode == "basic":
                    result['basic_products'] = {}
                return result

            # ============================================================
            # ОБРАБОТКА ПОИСКОВОЙ СТРОКИ
            # ============================================================
            # Для многоуровневых кейсов поиск применяем в Python, а не в SQL.
            # 
            # Причина: если поиск в SQL, родители, не совпавшие с поиском, не попадают в выборку,
            # и дерево "рвётся". Например:
            # - Поиск "ABC" совпадает только с продуктом уровня 5
            # - Если поиск в SQL, родители уровней 1-4 не попадут в выборку
            # - Результат: дерево "рвётся", нельзя построить путь от корня до листа
            # 
            # Решение: находим совпавшие узлы в Python и добавляем их родителей.
            # Для single-level fast-path поиск уже применён в SQL (там родители не нужны).

            # Пропускаем Python-фильтрацию, если SQL уже отфильтровал (simple contains + single level).
            # Во всех остальных случаях — фильтруем в Python:
            # многоуровневый путь, или новые операторы (starts_with, or) даже на одном уровне
            if mode != "basic":
                already_filtered_in_sql = is_simple_contains and can_load_single_level_only
                if search and not already_filtered_in_sql:
                    search_start = time.perf_counter()
                    products = _apply_search_with_ancestors(
                        products=products, 
                        search=search, 
                        selected_levels=selected_levels, 
                        filter_levels=filter_levels)
                    search_end = time.perf_counter()
                    logger.info(
                        f"[PERF][product_set_no_joins][{request_id}] Search filtering time: {search_end - search_start:.4f}s, rows: {len(products)}"
                    )
                    if not products:
                        result["chars"] = {}
                        return result

            # ============================================================
            # ОБРАБОТКА ПЛАВАЮЩИХ ХАРАКТЕРИСТИК (Soft Chars)
            # ============================================================
            # Плавающие характеристики - это дополнительные атрибуты продуктов,
            # которые не привязаны к конкретному уровню иерархии.
            # Они используются для дополнительной фильтрации.
            #
            # Обрабатываем их только если use_soft_chars == True (для оптимизации).
            # Если use_soft_chars == False, вся логика пропускается, что ускоряет пайплайн.
            if use_soft_chars and _soft_chars_available:
                try:
                    # Если есть выбранные значения характеристик, фильтруем продукты
                    if _has_soft_filters(soft_chars):
                        filter_start = time.perf_counter()
                        # Фильтруем продукты по характеристикам и сохраняем предков
                        products = _filter_products_by_soft_chars(
                            products=products,
                            rls_restriction=rls_restriction,
                            soft_chars=soft_chars,
                            request_id=request_id,
                        )
                        filter_end = time.perf_counter()
                        logger.info(
                            f"[PERF][product_set_no_joins][{request_id}] Soft chars filtering time (Python + SQL): {filter_end - filter_start:.4f}s, rows: {len(products)}"
                        )

                        # Если после фильтрации продуктов не осталось, возвращаем пустой результат
                        if not products:
                            result["chars"] = {}
                            return result

                    # Получаем доступные значения характеристик для отображения в UI
                    # Это нужно, чтобы пользователь видел, какие значения характеристик доступны
                    chars_start = time.perf_counter()
                    prod_tags = [p.get("prod_tag") for p in products if p.get("prod_tag") is not None]
                    if prod_tags:
                        #chars_ds, chars_db = KorusUtils.get_selectable_by_name(CHARS_SELECTOR_NAME)

                        prod_db, schema = KorusUtils.get_product_order_db()

                        soft_tbl = sa.table(SOFT_CHARS_ORDER_TABLE)
                        soft_tbl.schema = schema

                        chars_ds = sa.select(
                            sa.column("order_id"),
                            sa.column("prod_tag"),
                            sa.column("char_name"),
                            sa.column("char_val_name"),
                        ).select_from(soft_tbl)

                        result["chars"] = KorusUtils.get_available_chars(
                            char_ds=chars_ds,
                            char_db=prod_db,
                            rls_restriction=rls_restriction,
                            prod_hier_level=None,
                            prod_tags=prod_tags,  # Получаем характеристики только для загруженных продуктов
                        )
                    else:
                        result["chars"] = {}
                    chars_end = time.perf_counter()
                    logger.info(
                        f"[PERF][product_set_no_joins][{request_id}] Soft chars build time: {chars_end - chars_start:.4f}s"
                    )
                except Exception as ex:
                    _soft_chars_available = False
                    logger.warning(
                        f"[product_set_no_joins][{request_id}] Soft chars отключены, "
                        f"таблица {SOFT_CHARS_ORDER_TABLE} недоступна: {ex}"
                    )
                    result["chars"] = {}
            else:
                # Если use_soft_chars == False, возвращаем пустой chars (оптимизация)
                result["chars"] = {}
            
            # ============================================================
            # ПОСТРОЕНИЕ ИЕРАРХИИ В PYTHON
            # ============================================================
            # Это ключевой этап: из плоского списка продуктов строим вложенную структуру дерева.
            #
            # Выбираем способ построения дерева:
            # - Fast-path для одного уровня: просто плоская структура {tag: {n: name}}
            #   Используется когда выбран только один уровень и нет фильтров на других уровнях.
            #   Это значительно быстрее, т.к. не нужно строить полное дерево.
            #
            # - Обычный путь: полное дерево с вложенностью
            #   Используется когда выбрано несколько уровней или есть фильтры.
            #   Строит полное дерево рекурсивно, используя связи parent_tag.
            build_start = time.perf_counter()
            build_filters_flag = bool(what.get("filters"))

            if can_load_single_level_only and single_selected_level is not None:
                # Fast-path: строим плоское дерево для одного уровня
                products_tree, filters_dict, levels_list, keep_keys = _build_single_level_result(
                    products=products,
                    selected_level=single_selected_level,
                    build_filters=build_filters_flag,
                    hierarchy_filters=hierarchy if hierarchy else None,
                )
            else:
                # Обычный путь: строим полное дерево рекурсивно
                products_tree, filters_dict, levels_list, keep_keys = build_hierarchy_tree(
                    products,
                    selected_levels,
                    hierarchy if hierarchy else None,
                    build_filters=build_filters_flag,
                    min_loaded_level=min(levels_to_load) if levels_to_load else 1,
                )
            build_end = time.perf_counter()

            logger.info(f"[PERF][product_set_no_joins][{request_id}] Tree building time: {build_end - build_start:.4f}s")

            # ============================================================
            # ПОСТРОЕНИЕ БАЗОВЫХ ПРОДУКТОВ (mode='basic')
            # ============================================================
            # Строим basic_products ДО фильтрации по s, потому что поиск
            # в базовом режиме должен работать по комбинированным строкам
            # ("SUPER PREMIUM LAGER"), а не по отдельным сегментам дерева.
            # Фильтрация s применяется к готовым комбинациям отдельным проходом
            basic_products = None
            if mode == "basic":
                basic_start = time.perf_counter()

                filtered_products = products
                if keep_keys is not None:
                    filtered_products = [
                        p for p in products
                        if (int(p["order_id"]), str(p["prod_tag"])) in keep_keys
                    ]

                basic_products = _build_basic_products(
                    products=filtered_products,
                    selected_levels=selected_levels,
                    prod_hier_level=prod_hier_level,
                )
                if search:
                    basic_products = _filter_basic_products(basic_products, search)
                basic_end = time.perf_counter()
                logger.info(
                    f"[PERF][product_set_no_joins][{request_id}] "
                    f"Basic products build+filter time: {basic_end - basic_start:.4f}s, "
                    f"count: {len(basic_products)}"
                )
                result["basic_products"] = basic_products

            # ============================================================
            # ЗАПОЛНЕНИЕ РЕЗУЛЬТАТА
            # ============================================================
            # Добавляем в результат только те части, которые запросил фронтенд
            # (флаг what указывает, что нужно вернуть: 'products', 'filters', и т.д.)
            if what.get('products'):
                result['products'] = products_tree

            if what.get('filters'):
                # Сортируем опции фильтров для стабильного порядка в UI
                # Это нужно, чтобы опции всегда отображались в одном и том же порядке
                result['filters'] = {
                    header: sorted(options)
                    for header, options in filters_dict.items()
                }

            result['levels'] = levels_list

            # Находим start_tag (первый продукт уровня 1) для инициализации UI
            # Это используется фронтендом для определения начальной позиции в дереве
            # (для инициализации UI, чтобы знать, с какого узла начинать отображение)
            if products:
                level_1_products = [p for p in products if p['prod_level'] == 1]
                if level_1_products:
                    first = level_1_products[0]
                    result['start_tag'] = {
                        'tag': first['prod_tag'],
                        'name': first['prod_name']
                    }

    if mode == "basic":
        result['products'] = None

    return result
