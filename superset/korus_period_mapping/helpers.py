from superset import security_manager
from superset.extensions import db
from superset.korus_plugin.exceptions import ForbiddenError, NotFoundError
from superset.korus_plugin.custom_models import PeriodMap
from superset.korus_period_mapping.constants import (
    PeriodMapFilter,
    PeriodMapList,
    PeriodMapUpdateData,
)
from superset.korus_period_mapping.services import PeriodMapRepository
from sqlalchemy import String


class PeriodMapHelpers:
    PERMISSION_NAME = "can_write"
    PERMISSION_OBJECT = "PeriodMapping"


    def __init__(self) -> None:
        """
        Инициализация PeriodMapHelpers с репозиторием и менеджером безопасности.
        """
        self._session = db.session
        self._period_map_repositary = PeriodMapRepository(self._session)
        self._security_manager = security_manager

        columns = PeriodMap.__table__.columns
        self._period_map_valid_fields = {
            column.name for column in columns
        }
        self._period_map_like_fields = {
            column.name for column in columns if isinstance(column, String)
        }
        self._period_map_forbidden_fields = {'id'}


    def _can_write_period_map(self) -> None:
        """
        Проверка наличия у пользователя разрешения "can write on PeriodMapping".
        
        Raises:
            ForbiddenError: Если у пользователя нет разрешения "can write on PeriodMapping"
        """
        if not self._security_manager.can_access(self.PERMISSION_NAME, self.PERMISSION_OBJECT):
            raise ForbiddenError(f"User does not have {self.PERMISSION_NAME} on {self.PERMISSION_OBJECT} permission")


    def _validate_period_map_exists_by_id(self, id: int) -> None:
        """
        Проверка существования PeriodMap с предоставляенным id.

        Args:
            id: id объекта PeriodMap для проверки.

        Raises:
            NotFoundError: Если PeriodMap не существует
        """
        if not self._period_map_repositary.exists(id):
            raise NotFoundError(f"PeriodMap with id: {id} does not exist")


    def _validate_update_data(self, data: PeriodMapUpdateData) -> None:
        """
        Валидация данных для обновления PeriodMap.

        Args:
            data: Словарь, содержащий поля для обновления

        Raises:
            ValueError: Если обновление некорректно
        """
        
        #TODO: добавить логику валидации полей
        pass


    def _validate_period_map_filters(self, filters: list[dict]) -> None:
        """
        Валидация списка фильтров для запроса к таблице PeriodMap.

        Метод последовательно вызывает проверку каждого фильтра из предоставленного списка.

        Args:
            filters: Список словарей, содержащих параметры фильтрации.

        Raises:
            ValueError: Если хотя бы один из фильтров в списке не прошел валидацию.
        """
        
        if filters:
            for filter_item in filters:
                self._validate_period_map_filter(filter_item)


    def _validate_period_map_filter(self, filter: dict) -> None:
        """
        Валидация фильтра для запроса к таблице PeriodMap.

        Args:
            filter: Словарь, содержащий параметры фильтрации:
                - key: название поля для фильтрации (обязательно)
                - value: значение для фильтрации (обязательно)
                - is_exact_match: флаг точного совпадения (опционально, по умолчанию False)

        Raises:
            ValueError: Если фильтры некорректные
        """

        column_name = filter["key"]
        is_exact = filter["is_exact_match"]
        
        # проверка на наличие поля у таблицы
        if column_name not in self._period_map_valid_fields:
            raise ValueError(f"Table period_map doesn't have a column with name: {column_name}")
        if column_name in self._period_map_forbidden_fields:
            raise ValueError(f"Filtering by column {column_name} is not allowed")
        # проверка на использование like с не строковыми полями
        if not is_exact and column_name not in self._period_map_like_fields:
            raise ValueError(
                f"Partial match (is_exact_match=False) is only supported for string columns. "
                f"Column {column_name} is not a string."
            )


    def get_period_map_by_id(self, id: int) -> PeriodMap:
        """
        Получение экземпляра PeriodMap по id.

        Args:
            id: id объекта PeriodMap, который необходимо получить.
            
        Returns:
            PeriodMap: Экземпляр PeriodMap

        Raises:
            NotFoundError: Если PeriodMap не существует
        """
        self._validate_period_map_exists_by_id(id)

        return self._period_map_repositary.get_by_id(id)
    

    def get_period_map_list(self) -> PeriodMapList:
        """
        Получение списка со всеми экземплярами PeriodMap.
            
        Returns:
            PeriodMapList: список объектов PeriodMap
        """

        return self._period_map_repositary.get_all()


    def create_period_map(self, data: dict) -> PeriodMap:
        """
        Создание объекта PeriodMap из предоставленной data.

        Args:
            data: Словарь, содержащий данные PeriodMap

        Returns:
            PeriodMap: Созданный экземпляр PeriodMap

        Raises:
            ForbiddenError: Если у пользователя нет прав на создание PeriodMap
            ValueError: Если произошла ошибка при сохранении PeriodMap 
        """
        self._can_write_period_map()

        period_map = PeriodMap(
            alias=data.get("alias"),
            period_variant=data["period_variant"],
            period_value=data["period_value"],
            comparison_period_value=data["comparison_period_value"],
            use_alias=data.get("use_alias", False),
            use_last_period_date=data.get("use_last_period_date", False),
            use_label=data.get("use_label", False),
        )

        try:
            return self._period_map_repositary.create(period_map)
        except Exception as e:
            raise ValueError("Failed to create period_map")


    def delete_period_map(self, id: int) -> None:
        """
        Удаление PeriodMap по id.

        Args:
            id: id PeriodMap, который необходимо удалить.

        Raises:
            ForbiddenError: Если у пользователя нет прав на удаление PeriodMap
            NotFoundError: Если PeriodMap не существует
            ValueError: Если произошла ошибка при удалении PeriodMap
        """
        self._can_write_period_map()

        self._validate_period_map_exists_by_id(id)

        self._period_map_repositary.delete(id)


    def update_period_map(self, id: int, data: PeriodMapUpdateData) -> PeriodMap:
        """
        Обновление существующего PeriodMap с валидацией.

        Args:
            id: ID PeriodMap, который необходимо обновить
            data: Словарь, содержащий поля для обновления

        Returns:
            PeriodMap: Обновленный экземпляр PeriodMap

        Raises:
            ForbiddenError: Если у пользователя нет прав на обновление PeriodMap
            NotFoundError: Если PeriodMap не существует
            ValueError: Если произошла ошибка при обновлении PeriodMap
        """
        self._can_write_period_map()

        self._validate_period_map_exists_by_id(id)

        self._validate_update_data(data)

        period_map = self._period_map_repositary.get_by_id(id)

        try:
            return self._period_map_repositary.update(period_map, data)
        except Exception as e:
            raise ValueError("Failed to update period_map")


    def get_period_map_list_filtered(
        self, 
        filters_data: list[dict]
    ) -> PeriodMapList:
        """
        Получение списка PeriodMap с применением фильтров.

        Args:
            filters_data: Список словарей, содержащих параметры фильтрации:
                - key: название поля для фильтрации (обязательно)
                - value: значение для фильтрации (обязательно)
                - is_exact_match: флаг точного совпадения (опционально, по умолчанию False)

        Returns:
            PeriodMapList: Список отфильтрованных объектов PeriodMap

        Raises:
            ValueError: Если переданы некорректные данные или невалидный ключ фильтра
        """
        
        self._validate_period_map_filters(filters_data)

        # Преобразование словарей в объекты PeriodMapFilter
        period_map_filters = [
            PeriodMapFilter(
                key=filter_item["key"],
                value=filter_item["value"],
                is_exact_match=filter_item.get("is_exact_match", False)
            )
            for filter_item in filters_data
        ]

        
        try:
            return self._period_map_repositary.get_all_with_filters(period_map_filters)
        except ValueError as e:
            raise e

