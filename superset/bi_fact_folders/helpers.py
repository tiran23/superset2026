import logging

import json
import hashlib
from datetime import datetime, timezone
from io import BytesIO
from zipfile import ZipFile

import yaml

from superset import security_manager
from superset.extensions import db
from superset.korus_plugin.custom_models import FactFolder, FactFolderLink
from superset.korus_plugin.exceptions import NotFoundError, ForbiddenError
from superset.bi_fact_folders.services import FactFoldersRepository
from superset.constants import EXPORT_IMPORT_FACT_FOLDERS_VERSION

logger = logging.getLogger(__name__)

# защита от зацикливания на битых данных, залитых мимо API
MAX_TREE_DEPTH = 100

class FactAlreadyLinkedError(Exception):
    """Факт уже привязан к другой папке. Несёт путь до неё для ответа."""

    def __init__(self, ext_code: str, path: list[dict]):
        self.path = path
        super().__init__(f"Fact '{ext_code}' already belongs to another folder")


class FactFoldersHelpers:

    def __init__(self):
        self._session = db.session
        self._security_manager = security_manager
        self.fact_folders_repository = FactFoldersRepository(self._session)

    def _can_edit(self) -> None:
        # проверяем права на работу с папками
        if not self._security_manager.can_access("can_write", "FactFolders"):
            raise ForbiddenError("You do not have permission to work with fact folders")

    # создаем папку, но сперва проверки юзера и парента
    def create_fact_folder(self, data: dict) -> FactFolder:
        self._can_edit()
        self._validate_parent(data.get("parent_id"))

        # порядок не задан — сохраняем NULL
        display_order = data.get("display_order")
        if display_order is not None:
            occupied_by = self.fact_folders_repository.get_by_display_order(
                data.get("parent_id"), display_order
            )
            if occupied_by:
                raise ValueError(
                    f"display_order {display_order} уже используется папкой "
                    f"'{occupied_by.name}' (id {occupied_by.id})"
                )

        fact_folder = FactFolder(**data)
        self.fact_folders_repository.create(fact_folder)

        return fact_folder

    # получаем все факты и их папки
    def get_fact_folders(self) -> dict:
        return {
            "folders": self.fact_folders_repository.get_all(),
            "links": self.fact_folders_repository.get_all_links(),
        }

    # папка каждого привязанного факта
    def get_fact_folders_map(self) -> dict:
        return self.fact_folders_repository.get_folders_by_ext_codes()

    # получаем папку и ее детей по айди
    def get_fact_folder_with_children(self, id: int) -> dict:
        
        folders = self.fact_folders_repository.get_with_children(id)

        if not folders:
            raise NotFoundError("Fact folder with this id does not exist")

        return {
            "folders": folders,
            "links": self.fact_folders_repository.get_links_by_folder(id),
        }

    # обновляем папку по id
    def update_fact_folder(self, id: int, data: dict) -> FactFolder:
        self._can_edit()

        fact_folder = self.fact_folders_repository.get_by_id(id)
        if not fact_folder:
            raise NotFoundError("Fact folder with this id does not exist")

        # если меняется родитель, проверяем, не существует ли этот айди как родитель выше по связям
        if "parent_id" in data and data["parent_id"] != fact_folder.parent_id:
            self._validate_parent(data["parent_id"])
            if data["parent_id"] is not None and self._creates_cycle(id, data["parent_id"]):
                raise ValueError("Cannot move folder into itself or its descendant")

        # порядок проверяем среди соседей по новому родителю, если он меняется
        if "display_order" in data and data["display_order"] is not None:
            parent_id = data.get("parent_id", fact_folder.parent_id)
            occupied_by = self.fact_folders_repository.get_by_display_order(
                parent_id, data["display_order"], exclude_id=id
            )
            if occupied_by:
                raise ValueError(
                    f"display_order {data['display_order']} уже используется папкой "
                    f"'{occupied_by.name}' (id {occupied_by.id})"
                )

        return self.fact_folders_repository.update(fact_folder, data)

    # удаляем папку по айди, если у нее нет детей и ее нет в таблице связей с фактом
    def delete_fact_folder(self, id: int, cascade: bool = False) -> None:
        self._can_edit()

        fact_folder = self.fact_folders_repository.get_by_id(id)
        if not fact_folder:
            raise NotFoundError("Fact folder with this id does not exist")

        # с этим параметром каскадно удаляем папку, всех ее детей и детей детей
        # а так же факты, связанные с этой папкой
        if cascade:
            folder_ids = self._collect_subtree_ids(id)
            self.fact_folders_repository.delete_cascade(folder_ids)
            return

        # удаляем только пустую папку: подпапки защищены RESTRICT,
        # а связи с фактами стоят на CASCADE и снеслись бы молча
        children_count = self.fact_folders_repository.count_children(id)
        if children_count > 0:
            raise ValueError(f"Folder contains {children_count} subfolders")

        facts_count = self.fact_folders_repository.count_facts(id)
        if facts_count > 0:
            raise ValueError(f"Folder contains {facts_count} facts")

        self.fact_folders_repository.delete(id)

    # изменяем или добавляем связь факта и папки
    def upsert_fact_link(self, ext_code: str, data: dict) -> FactFolderLink:
        self._can_edit()

        if not self.fact_folders_repository.fact_exists(ext_code):
            raise NotFoundError("Fact with this ext_code does not exist")

        id_folder = data["id_folder"]
        if not self.fact_folders_repository.get_by_id(id_folder):
            raise NotFoundError("Fact folder with this id does not exist")
        
        # факт уже в другой папке — блокируем и отдаём путь до неё
        existing_link = self.fact_folders_repository.get_link_by_ext_code(ext_code)
        if existing_link and existing_link.id_folder != id_folder:
            raise FactAlreadyLinkedError(
                ext_code, self.get_folder_path(existing_link.id_folder)
            )
        
        # порядок не задан — сохраняем NULL
        display_order = data.get("display_order")
        if display_order is not None:
            occupied_by = self.fact_folders_repository.get_link_by_display_order(
                id_folder, display_order, exclude_ext_code=ext_code
            )
            if occupied_by:
                raise ValueError(
                    f"display_order {display_order} уже занят фактом "
                    f"'{occupied_by.ext_code}' в этой папке"
                )

        return self.fact_folders_repository.upsert_link(ext_code, id_folder, display_order)

    # массово привязываем факты к папкам
    def create_fact_links_bulk(self, data: dict) -> dict:
        self._can_edit()

        # дедуплицируем
        links_by_ext_code = {}
        for item in data["links"]:
            links_by_ext_code[item["ext_code"]] = item

        ext_codes = list(links_by_ext_code.keys())

        # проверяем наличие ext_codes в справочнике
        existing_ext_codes = self.fact_folders_repository.get_existing_ext_codes(ext_codes)

        # собираем папки
        existing_folder_ids = set()
        for folder in self.fact_folders_repository.get_all():
            existing_folder_ids.add(folder.id)

        # пары (папка, порядок), уже занятые в этом же запросе
        used_orders = set()
        
        linked = []
        errors = []
        for ext_code, item in links_by_ext_code.items():
            id_folder = item["id_folder"]
            display_order = item.get("display_order")

            if ext_code not in existing_ext_codes:
                errors.append({
                    "ext_code": ext_code,
                    "error_message": "Факт не найден в справочнике bi_fact_list",
                })
                continue
            
            if id_folder not in existing_folder_ids:
                errors.append({
                    "ext_code": ext_code,
                    "error_message": f"Папка {id_folder} не существует",
                })
                continue
            
            existing_link = self.fact_folders_repository.get_link_by_ext_code(ext_code)
            if existing_link and existing_link.id_folder != id_folder:
                errors.append({
                    "ext_code": ext_code,
                    "error_message": "Факт уже привязан к другой папке",
                    "folder_path": self.get_folder_path(existing_link.id_folder),
                })
                continue

            if display_order is not None:
                if (id_folder, display_order) in used_orders:
                    errors.append({
                        "ext_code": ext_code,
                        "error_message": (
                            f"display_order {display_order} дублируется "
                            f"в этом же запросе"
                        ),
                    })
                    continue

                occupied_by = self.fact_folders_repository.get_link_by_display_order(
                    id_folder, display_order, exclude_ext_code=ext_code
                )
                if occupied_by:
                    errors.append({
                        "ext_code": ext_code,
                        "error_message": (
                            f"display_order {display_order} уже занят фактом "
                            f"'{occupied_by.ext_code}' в этой папке"
                        ),
                    })
                    continue

                used_orders.add((id_folder, display_order))

            link = self.fact_folders_repository.upsert_link(ext_code, id_folder, display_order)
            linked.append(link)

        return {"linked": linked, "errors": errors}

    # строим путь от корня до папки
    def get_folder_path(self, id_folder: int) -> list[dict]:
        """Возвращает [{"id", "name"}, ...] от корня до указанной папки."""
        path = []
        current_id = id_folder

        for _ in range(MAX_TREE_DEPTH):
            folder = self.fact_folders_repository.get_by_id(current_id)
            if folder is None:
                break
            path.insert(0, {"id": folder.id, "name": folder.name})
            if folder.parent_id is None:
                break
            current_id = folder.parent_id

        return path
    
    # удаляем связь факт-папка по ext_code
    def delete_fact_link(self, ext_code: str) -> None:
        self._can_edit()

        if not self.fact_folders_repository.get_link_by_ext_code(ext_code):
            raise NotFoundError("Fact link with this ext_code does not exist")

        self.fact_folders_repository.delete_link(ext_code)
    
    # проверка на наличие папки с id, который обозначен как parent в создаваемой папке
    def _validate_parent(self, parent_id: int) -> None:
        if parent_id is not None and not self.fact_folders_repository.get_by_id(parent_id):
            raise NotFoundError("Parent folder with this id does not exist")

    # cобираем id всего поддерева от листьев к корню.
    def _collect_subtree_ids(self, root_id: int) -> list[int]:

        levels = [[root_id]]

        # спускаемся по уровням, пока есть дети
        for _ in range(MAX_TREE_DEPTH):
            next_level = []
            for folder_id in levels[-1]:
                next_level.extend(self.fact_folders_repository.get_children_ids(folder_id))
            if not next_level:
                break
            levels.append(next_level)

        # разворачиваем: сначала самые глубокие уровни
        result = []
        for level in reversed(levels):
            result.extend(level)

        return result
    
    # проверка на циклическую связь. 
    # например, если назначаемый родитель уже является родителем на узле выше
    def _creates_cycle(self, folder_id: int, new_parent_id: int) -> bool:
        """Функция идёт вверх по новому родителю до корня и смотрит: 
           не встретится ли по пути сама перемещаемая папка"""
        if folder_id == new_parent_id:
            return True

        current_id = new_parent_id
        for _ in range(MAX_TREE_DEPTH):
            parent_id = self.fact_folders_repository.get_parent_id(current_id)
            if parent_id is None:
                return False
            if parent_id == folder_id:
                return True
            current_id = parent_id

        return True

    # выгружаем всю структуру каталогов и связей
    def export_fact_folders(self) -> BytesIO:
        folders = self.fact_folders_repository.get_all()
        links = self.fact_folders_repository.get_all_links()

        folders_data = [
            {
                "id": folder.id,
                "parent_id": folder.parent_id,
                "name": folder.name,
                "display_order": folder.display_order,
            }
            for folder in folders
        ]

        links_data = [
            {
                "ext_code": link.ext_code,
                "id_folder": link.id_folder,
                "display_order": link.display_order,
            }
            for link in links
        ]

        data_content = json.dumps(
            {"folders": folders_data, "links": links_data},
            indent=2, ensure_ascii=False, sort_keys=True,
        )

        metadata = {
            "version": EXPORT_IMPORT_FACT_FOLDERS_VERSION,
            "type": "fact_folders",
            "timestamp": datetime.now(tz=timezone.utc).isoformat(),
            "export_info": {
                "total_folders": len(folders_data),
                "total_links": len(links_data),
                "hash_sum": hashlib.md5(data_content.encode()).hexdigest(),
            },
        }
        metadata_content = yaml.safe_dump(metadata, sort_keys=False)

        zip_buffer = BytesIO()
        with ZipFile(zip_buffer, "w") as zip_file:
            zip_file.writestr("metadata.yaml", metadata_content)
            zip_file.writestr("fact_folders/data.json", data_content)

        zip_buffer.seek(0)
        return zip_buffer

    # # загружаем структуру каталогов из файла, полностью заменяя текущую
    # def import_fact_folders(self, file) -> dict:
    #     self._can_edit()

    #     zip_buffer = BytesIO(file.read())
    #     with ZipFile(zip_buffer, "r") as zip_file:
    #         file_list = zip_file.namelist()

    #         if "metadata.yaml" not in file_list:
    #             raise ValueError("metadata.yaml not found in ZIP")
    #         if "fact_folders/data.json" not in file_list:
    #             raise ValueError("fact_folders/data.json not found in ZIP")

    #         metadata = yaml.safe_load(zip_file.read("metadata.yaml").decode("utf-8"))
    #         data_content = zip_file.read("fact_folders/data.json").decode("utf-8")

    #     version = metadata.get("version")
    #     if version != EXPORT_IMPORT_FACT_FOLDERS_VERSION:
    #         raise ValueError(
    #             f"Import version {version} does not match {EXPORT_IMPORT_FACT_FOLDERS_VERSION}"
    #         )

    #     # проверяем целостность
    #     expected_hash = metadata.get("export_info", {}).get("hash_sum")
    #     calculated_hash = hashlib.md5(data_content.encode()).hexdigest()
    #     if expected_hash and calculated_hash != expected_hash:
    #         raise ValueError("Hash sum does not match — file may be corrupted")
        
    #     data = json.loads(data_content)
    #     folders = data["folders"]
    #     links = data["links"]

    #     # очищаем обе таблицы
    #     self.fact_folders_repository.clear_all()

    #     # раскладываем по уровням: сначала корни, потом дети
    #     by_parent = {}
    #     for folder in folders:
    #         by_parent.setdefault(folder["parent_id"], []).append(folder)

    #     # создаём папки сверху вниз, собирая маппинг id
    #     folder_id_map = {}
    #     current_level = by_parent.get(None, [])

    #     while current_level:
    #         next_level = []
    #         for folder in current_level:
    #             new_parent_id = None
    #             if folder["parent_id"] is not None:
    #                 new_parent_id = folder_id_map[folder["parent_id"]]

    #             new_folder = FactFolder(
    #                 parent_id=new_parent_id,
    #                 name=folder["name"],
    #                 display_order=folder["display_order"],
    #             )
    #             self.fact_folders_repository.create(new_folder)
    #             folder_id_map[folder["id"]] = new_folder.id

    #             next_level.extend(by_parent.get(folder["id"], []))

    #         current_level = next_level

    #     # проверяем все ext_code одним запросом
    #     ext_codes = [link["ext_code"] for link in links]
    #     existing_ext_codes = self.fact_folders_repository.get_existing_ext_codes(ext_codes)

    #     # создаём связи, пропуская несуществующие факты
    #     skipped = []
    #     imported_count = 0
    #     for link in links:
    #         ext_code = link["ext_code"]
    #         if ext_code not in existing_ext_codes:
    #             skipped.append(ext_code)
    #             continue

    #         self.fact_folders_repository.upsert_link(
    #             ext_code, folder_id_map[link["id_folder"]], link["display_order"]
    #         )
    #         imported_count += 1

    #     return {
    #         "folders_imported": len(folder_id_map),
    #         "links_imported": imported_count,
    #         "links_skipped": len(skipped),
    #         "skipped_facts": skipped,
    #     }

    
    # проверяем структуру до того, как что-то стирать
    def _validate_folders_structure(self, folders: list, links: list) -> None:
        """Ловит битые ссылки и дубли в переданной структуре.

        Проверки идут до очистки таблиц — если структура невалидна,
        текущее дерево остаётся нетронутым.
        """
        
        # папки: дубли id, самоссылки, дубли порядка
        parents_by_id = {}
        seen_orders = set()
        for folder in folders:
            folder_id = folder["id"]
            parent_id = folder.get("parent_id")
            display_order = folder.get("display_order")

            if folder_id in parents_by_id:
                raise ValueError(f"Папка с id {folder_id} указана несколько раз")

            if parent_id == folder_id:
                raise ValueError(f"Папка с id {folder_id} ссылается сама на себя")

            if display_order is not None:
                if (parent_id, display_order) in seen_orders:
                    raise ValueError(
                        f"display_order {display_order} дублируется среди папок "
                        f"с родителем {parent_id}"
                    )
                seen_orders.add((parent_id, display_order))

            parents_by_id[folder_id] = parent_id

        # родителей проверяем вторым проходом: ребёнок может идти раньше родителя
        for folder_id, parent_id in parents_by_id.items():
            if parent_id is not None and parent_id not in parents_by_id:
                raise ValueError(
                    f"Папка с id {folder_id} ссылается на несуществующего "
                    f"родителя {parent_id}"
                )

        # циклы: поднимаемся от каждой папки вверх, пока не дойдём до корня
        for folder_id in parents_by_id:
            current_id = parents_by_id[folder_id]
            for _ in range(MAX_TREE_DEPTH):
                if current_id is None:
                    break
                if current_id == folder_id:
                    raise ValueError(f"Папка с id {folder_id} участвует в циклической связи")
                current_id = parents_by_id[current_id]

        # связи: дубли ext_code, битые ссылки на папки, дубли порядка
        seen_ext_codes = set()
        seen_link_orders = set()
        for link in links:
            ext_code = link["ext_code"]
            id_folder = link["id_folder"]
            display_order = link.get("display_order")

            if ext_code in seen_ext_codes:
                raise ValueError(f"Факт {ext_code} указан в связях несколько раз")
            seen_ext_codes.add(ext_code)

            if id_folder not in parents_by_id:
                raise ValueError(
                    f"Связь факта {ext_code} ссылается на папку {id_folder}, "
                    f"которой нет в переданной структуре"
                )

            if display_order is not None:
                if (id_folder, display_order) in seen_link_orders:
                    raise ValueError(
                        f"display_order {display_order} дублируется среди фактов "
                        f"папки c айди {id_folder}"
                    )
                seen_link_orders.add((id_folder, display_order))

    # полностью заменяем структуру каталогов переданными данными
    def _apply_fact_folders(self, folders: list, links: list) -> dict:
        """Стирает обе таблицы и создаёт дерево заново.

        Папки создаются уровнями сверху вниз, чтобы parent_id ссылался
        на уже созданную папку. Связи привязываются по маппингу новых id.
        Факты, которых нет в справочнике, пропускаются.
        """
        self.fact_folders_repository.clear_all()

        # раскладываем по уровням: сначала корни, потом дети
        by_parent = {}
        for folder in folders:
            by_parent.setdefault(folder["parent_id"], []).append(folder)

        folder_id_map = {}
        current_level = by_parent.get(None, [])

        while current_level:
            next_level = []
            for folder in current_level:
                new_parent_id = None
                if folder["parent_id"] is not None:
                    new_parent_id = folder_id_map[folder["parent_id"]]

                new_folder = FactFolder(
                    parent_id=new_parent_id,
                    name=folder["name"],
                    display_order=folder.get("display_order"),
                )
                self.fact_folders_repository.create(new_folder)
                folder_id_map[folder["id"]] = new_folder.id

                next_level.extend(by_parent.get(folder["id"], []))

            current_level = next_level

        # проверяем все ext_code одним запросом
        ext_codes = [link["ext_code"] for link in links]
        existing_ext_codes = self.fact_folders_repository.get_existing_ext_codes(ext_codes)

        # создаём связи, пропуская несуществующие факты
        skipped = []
        added_count = 0
        for link in links:
            ext_code = link["ext_code"]
            if ext_code not in existing_ext_codes:
                skipped.append(ext_code)
                continue

            self.fact_folders_repository.upsert_link(
                ext_code,
                folder_id_map[link["id_folder"]],
                link.get("display_order"),
            )
            added_count += 1

        return {
            "folders_added": len(folder_id_map),
            "links_added": added_count,
            "links_skipped": len(skipped),
            "skipped_facts": skipped,
        }

    # загружаем структуру каталогов из файла, полностью заменяя текущую
    def import_fact_folders(self, file) -> dict:
        self._can_edit()

        zip_buffer = BytesIO(file.read())
        with ZipFile(zip_buffer, "r") as zip_file:
            file_list = zip_file.namelist()

            if "metadata.yaml" not in file_list:
                raise ValueError("metadata.yaml not found in ZIP")
            if "fact_folders/data.json" not in file_list:
                raise ValueError("fact_folders/data.json not found in ZIP")

            metadata = yaml.safe_load(zip_file.read("metadata.yaml").decode("utf-8"))
            data_content = zip_file.read("fact_folders/data.json").decode("utf-8")

        version = metadata.get("version")
        if version != EXPORT_IMPORT_FACT_FOLDERS_VERSION:
            raise ValueError(
                f"Import version {version} does not match {EXPORT_IMPORT_FACT_FOLDERS_VERSION}"
            )

        # проверяем целостность
        expected_hash = metadata.get("export_info", {}).get("hash_sum")
        calculated_hash = hashlib.md5(data_content.encode()).hexdigest()
        if expected_hash and calculated_hash != expected_hash:
            raise ValueError("Hash sum does not match — file may be corrupted")

        data = json.loads(data_content)
        return self._apply_fact_folders(data["folders"], data["links"])

    # полностью заменяем структуру каталогов данными из запроса
    def replace_fact_folders(self, data: dict) -> dict:
        self._can_edit()

        folders = data["folders"]
        links = data["links"]

        # тело пишут руками, поэтому проверяем смысл данных, а не только формат
        self._validate_folders_structure(folders, links)

        return self._apply_fact_folders(folders, links)