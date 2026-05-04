import datetime
from sqlalchemy.orm import Session
from typing import Dict, TypedDict, List, Optional, Any
from superset.korus_plugin.custom_models import PeriodMap


# Типизация для констант
class PeriodMapCreateData:
    """Данные для создания записи period_map"""
    alias: Optional[str]
    period_variant: str
    period_value: str
    comparison_period_value: str
    use_alias: bool = False
    use_last_period_date: bool = False
    use_label: bool = False


class PeriodMapUpdateData:
    """Данные для обновления записи period_map"""
    alias: Optional[str]
    period_variant: Optional[str]
    period_value: Optional[str]
    comparison_period_value: Optional[str]
    use_alias: Optional[bool]
    use_last_period_date: Optional[bool]
    use_label: Optional[bool]


# Типизация внутреннего объекта ImportStats для api import
class PeriodMapImportStats(TypedDict):
    updated: int
    created: int
    skipped: int
    total_imported: int
    updated_objects: list
    created_objects: list
    skipped_objects: list
    errors: bool
    error_message: str


# Типизация внутреннего объекта фильтров для api find_by_key
class PeriodMapFilter:
    """Структура для хранения параметров фильтрации
    
    Attributes:
        key: Название поля для фильтрации
        value: Значение для фильтрации
        is_exact_match: Флаг точного совпадения (False - поиск по подстроке, True - точное совпадение)
    """
    
    def __init__(self, key: str, value: str, is_exact_match: bool = False):
        """
        Инициализация фильтра.
        
        Args:
            key: Название поля для фильтрации
            value: Значение для фильтрации
            is_exact_match: Флаг точного совпадения
        """
        self.key = key
        self.value = value
        self.is_exact_match = is_exact_match

# Типизация для работы с БД
PeriodMapOptional = Optional[PeriodMap]
PeriodMapList = List[PeriodMap]
# Типизация внутренних объектов
PeriodMapFilterList = List[PeriodMapFilter]
# Дефолтная сессия
RepositorySession = Session
# Словарь для обновления объекта PeriodMap
RepositoryUpdateData = Dict[str, Any]