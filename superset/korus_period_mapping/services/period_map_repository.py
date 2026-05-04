from __future__ import annotations
from typing import Optional

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy import exists, select, func, insert, update, bindparam

from superset.constants import PERIOD_MAP_COLUMNS_FOR_JSON
from superset.extensions import db
from superset.korus_plugin.custom_models import PeriodMap
from superset.korus_period_mapping.constants import (
    PeriodMapFilter,
    PeriodMapFilterList,
    PeriodMapList,
    PeriodMapOptional,
    RepositorySession,
    RepositoryUpdateData,
)


class PeriodMapRepository:
    """Репозиторий для работы с объектами PeriodMap"""

    _BULK_UPDATE_COLS = [
        col.name for col in PeriodMap.__table__.columns if not col.primary_key
    ]

    def __init__(self, session: Optional[RepositorySession] = None):
        """
        Инициализация репозитория с указанной сессией базы данных или по умолчанию.

        Args:
            session: Опциональная сессия SQLAlchemy. Если не указана, используется db.session.
        """
        self._session: RepositorySession = session if session else db.session


    def create(self, period_map: PeriodMap) -> PeriodMap:
        """
        Создаёт новый объект PeriodMap.
        
        Args:
            period_map: Объект PeriodMap который необходимо создать

        Returns:
            PeriodMap: Созданный объект PeriodMap
            
        Raises:
            ValueError: Если операция не выполнена
        """
        try:
            self._session.add(period_map)
            self._session.commit()
            self._session.refresh(period_map)
            return period_map
        except SQLAlchemyError as e:
            self._session.rollback()
            raise ValueError(f"Error during database operation: {e}") from e


    def bulk_upsert(self, create_list: PeriodMapList, update_list: PeriodMapList) -> None:
        """
        Выполняет массовые операции вставки и обновления объектов PeriodMap.

        Args:
            create_list: Список объектов PeriodMap для вставки.
            update_list: Список объектов PeriodMap для обновления существующих записей.

        Raises:
            ValueError: При ошибке выполнения транзакции.
        """
        try:
            if update_list:
                update_list.sort(key=lambda x: x.get('id'))

                query = (
                    update(PeriodMap)
                    .where(PeriodMap.id == bindparam('b_id'))
                    .values({col : bindparam(col) for col in self._BULK_UPDATE_COLS})
                )
                # Мапаем id к b_id, чтобы не допустить ошибки
                # при использовании bindparam с названием колонки
                params = [{**item, 'b_id': item['id']} for item in update_list]
                self._session.execute(query, params)

            if create_list:
                self._session.execute(insert(PeriodMap), create_list)

            self._session.commit()

        except SQLAlchemyError as e:
            self._session.rollback()
            raise ValueError(f"Error during database operation: {e}") from e


    def update(self, period_map: PeriodMap, update_data: RepositoryUpdateData) -> PeriodMap:
        """
        Обновляет поля объекта PeriodMap согласно переданным данным.

        Args:
            period_map: Объект PeriodMap для обновления.
            update_data: Словарь с полями и новыми значениями.

        Returns:
            PeriodMap: Обновленный объект PeriodMap.

        Raises:
            ValueError: При ошибке сохранения транзакции.
        """
        try:
            for field, value in update_data.items():
                if hasattr(period_map, field):
                    setattr(period_map, field, value)
            self._session.commit()
            return period_map
        except SQLAlchemyError as e:
            self._session.rollback()
            raise ValueError(f"Error during database operation: {e}") from e


    def delete(self, id: int) -> None:
        """
        Удаляет объект PeriodMap по ID.

        Args:
            id: ID объекта PeriodMap для удаления.

        Raises:
            ValueError: При ошибке удаления записи.
        """
        try:
            period_map = self.get_by_id(id)
            if period_map:
                self._session.delete(period_map)
                self._session.commit()
        except SQLAlchemyError as e:
            self._session.rollback()
            raise ValueError(f"Error during database operation: {e}") from e


    def exists(self, id: int) -> bool:
        """
        Проверяет существование объекта PeriodMap по ID.

        Args:
            id: ID объекта PeriodMap для проверки.

        Returns:
            bool: True, если запись существует, иначе False.
        """
        result = self._session.execute(
            select(exists().where(PeriodMap.id == id))
        )
        return result.scalar()


    def get_by_id(self, id: int) -> PeriodMapOptional:
        """
        Получает объект PeriodMap по его ID.

        Args:
            id: Уникальный ID объекта PeriodMap.

        Returns:
            PeriodMapOptional: Найденный объект или None, если запись не найдена.
        """
        return self._session.get(PeriodMap, id)


    def get_all(self) -> PeriodMapList:
        """
        Получает все объекты PeriodMap из базы данных, отсортированные по ID.

        Returns:
            PeriodMapList: Список всех объектов PeriodMap.
        """
        result = self._session.execute(
            select(PeriodMap).order_by(PeriodMap.id.asc())
        )
        return result.scalars().all()


    def get_all_with_filters(
        self, 
        filters: PeriodMapFilterList
    ) -> PeriodMapList:
        """
        Получает объекты PeriodMap с применением фильтров.

        Args:
            filters: Список фильтров для выбора записей. Если пуст, возвращаются все записи.

        Returns:
            PeriodMapList: Отфильтрованный список объектов PeriodMap.

        Raises:
            ValueError: Если переданы невалидные фильтры.
        """
        if not filters:
            return self.get_all()

        query = select(PeriodMap).order_by(PeriodMap.id.asc())

        for filter_item in filters:
            if filter_item.is_exact_match:
                query = query.where(getattr(PeriodMap, filter_item.key) == filter_item.value)
            else:
                query = query.where(getattr(PeriodMap, filter_item.key).like(f"%{filter_item.value}%"))

        result = self._session.execute(query)
        return result.scalars().all()


    def get_count(self) -> int:
        """
        Получает количество объектов PeriodMap в базе данных.

        Returns:
            int: Количество записей PeriodMap.
        """
        query = select(func.count(PeriodMap.id))
        result = self._session.execute(query).scalar()
        return result

