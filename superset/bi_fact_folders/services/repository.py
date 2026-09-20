import logging
from typing import Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from superset.extensions import db
from superset.korus_plugin.custom_models import BiFactList, FactFolder, FactFolderLink

logger = logging.getLogger(__name__)


class FactFoldersRepository:

    def __init__(self, session: Optional[Session] = None):
        self.session: Session = session if session else db.session

    # создаем папку
    def create(self, fact_folder: FactFolder) -> FactFolder:
        try:
            self.session.add(fact_folder)
            self.session.commit()
            logger.info("Fact folder created successfully: %s", fact_folder.name)
            return fact_folder
        except Exception as e:
            logger.error("Error creating fact folder '%s': %s", fact_folder.name, str(e))
            self.session.rollback()
            raise e

    # получаем папку по айди
    def get_by_id(self, id: int) -> Optional[FactFolder]:
        return self.session.query(FactFolder).filter_by(id=id).first()

    # получаем папку и ее детей по айди
    def get_with_children(self, id: int) -> list[FactFolder]:
        return (
            self.session.query(FactFolder)
           .filter(or_(FactFolder.id == id, FactFolder.parent_id == id))
           .all())

    # получаем все папки в отсортированном виде
    def get_all(self) -> list[FactFolder]:
        """Все папки плоским списком."""
        return (
            self.session.query(FactFolder)
            .order_by(FactFolder.display_order)
            .all()
        )

    # получаем айди папки-родителя
    def get_parent_id(self, id: int) -> Optional[int]:
        """Только parent_id — используется в обходе дерева при проверке циклов."""
        return (
            self.session.query(FactFolder.parent_id)
            .filter(FactFolder.id == id)
            .scalar()
        )
    
    # получаем айди детей
    def get_children_ids(self, id: int) -> list[int]:
        rows = (
            self.session.query(FactFolder.id)
            .filter(FactFolder.parent_id == id)
            .all()
        )
        return [row[0] for row in rows]

    # получаем папки с выбранным родителем
    def get_siblings(self, parent_id: Optional[int]) -> list[FactFolder]:
        return (
            self.session.query(FactFolder)
            .filter(FactFolder.parent_id == parent_id)
            .order_by(FactFolder.display_order)
            .all()
        )
    
    # проверяем, какие ext_code есть в справочнике
    def get_existing_ext_codes(self, ext_codes: list[str]) -> set[str]:
        rows = (
            self.session.query(BiFactList.ext_code)
            .filter(BiFactList.ext_code.in_(ext_codes))
            .all()
        )
        return {row[0] for row in rows}

    # возвращаем папку каждого привязанного факта
    def get_folders_by_ext_codes(self) -> dict:
        """Возвращает {ext_code: {"id", "name"}} для всех привязанных фактов."""
        rows = (
            self.session.query(
                FactFolderLink.ext_code, FactFolder.id, FactFolder.name
            )
            .join(FactFolder, FactFolder.id == FactFolderLink.id_folder)
            .all()
        )

        result = {}
        for ext_code, folder_id, folder_name in rows:
            result[ext_code] = {"id": folder_id, "name": folder_name}

        return result

    # считаем детей у папки
    def count_children(self, id: int) -> int:
        return self.session.query(FactFolder).filter_by(parent_id=id).count()

    # считаем кол-во фактов, связанных с папкой
    def count_facts(self, id: int) -> int:
        return self.session.query(FactFolderLink).filter_by(id_folder=id).count()

    # обновляем папку
    def update(self, fact_folder: FactFolder, data: dict) -> FactFolder:
        try:
            for key, value in data.items():
                if hasattr(fact_folder, key):
                    setattr(fact_folder, key, value)
            self.session.commit()
            logger.info("Fact folder updated successfully: %s", fact_folder.id)
            return fact_folder
        except Exception as e:
            logger.error("Error updating fact folder with id '%s': %s", fact_folder.id, str(e))
            self.session.rollback()
            raise e
    
    # удаляем папку
    def delete(self, id: int) -> None:
        try:
            fact_folder = self.get_by_id(id)
            if fact_folder:
                self.session.delete(fact_folder)
                self.session.commit()
                logger.info("Fact folder deleted successfully: %s", id)
            else:
                logger.warning("Fact folder with id '%s' not found for deletion", id)
        except Exception as e:
            logger.error("Error deleting fact folder with id '%s': %s", id, str(e))
            self.session.rollback()
            raise e

    # удаляем папку, ее связи и детей
    def delete_cascade(self, folder_ids: list[int]) -> None:
        try:
            self.session.query(FactFolderLink).filter(
                FactFolderLink.id_folder.in_(folder_ids)
            ).delete(synchronize_session=False)

            for folder_id in folder_ids:
                self.session.query(FactFolder).filter(
                    FactFolder.id == folder_id
                ).delete(synchronize_session=False)

            self.session.commit()
            logger.info("Fact folders cascade deleted successfully: %s", folder_ids)
        except Exception as e:
            logger.error("Error cascade deleting fact folders '%s': %s", folder_ids, str(e))
            self.session.rollback()
            raise e

    # проверяем, существует ли факт в bi_facts_list
    def fact_exists(self, ext_code: str) -> bool:
        """Проверка до вставки связи"""
        return (
            self.session.query(BiFactList.ext_code)
            .filter(BiFactList.ext_code == ext_code)
            .first()
            is not None
        )
    
    # проверяем, занят ли display_order у папок с тем же родителем
    def is_display_order_taken(
        self, parent_id: Optional[int], display_order: int, exclude_id: int = None
    ) -> bool:
        query = self.session.query(FactFolder).filter(
            FactFolder.parent_id == parent_id,
            FactFolder.display_order == display_order,
        )
        if exclude_id:
            query = query.filter(FactFolder.id != exclude_id)

        return query.first() is not None

    # проверяем, занят ли display_order у фактов в той же папке
    def is_link_display_order_taken(
        self, id_folder: int, display_order: int, exclude_ext_code: str = None
    ) -> bool:
        query = self.session.query(FactFolderLink).filter(
            FactFolderLink.id_folder == id_folder,
            FactFolderLink.display_order == display_order,
        )
        if exclude_ext_code:
            query = query.filter(FactFolderLink.ext_code != exclude_ext_code)

        return query.first() is not None
    
    # возвращаем все связи фактов с папками из lnk_fact_fact_folders
    def get_all_links(self) -> list[FactFolderLink]:
        """Все привязки фактов к папкам одним запросом."""
        return (
            self.session.query(FactFolderLink)
            .order_by(FactFolderLink.display_order)
            .all()
        )
    
    # возвращяем связт по ext_code
    def get_link_by_ext_code(self, ext_code: str) -> Optional[FactFolderLink]:
        return self.session.query(FactFolderLink).filter_by(ext_code=ext_code).first()

    # возвращаем связи с выбранными папками
    def get_links_by_folder(self, id_folder: int) -> list[FactFolderLink]:
        return (
            self.session.query(FactFolderLink)
            .filter_by(id_folder=id_folder)
            .all()
        )

    # находим папку, занимающую display_order у того же родителя
    def get_by_display_order(
        self, parent_id: Optional[int], display_order: int, exclude_id: int = None
    ) -> Optional[FactFolder]:
        """Возвращает папку-конфликт, чтобы указать её в тексте ошибки.

        exclude_id нужен при обновлении — папка не конфликтует сама с собой.
        """
        query = self.session.query(FactFolder).filter(
            FactFolder.parent_id == parent_id,
            FactFolder.display_order == display_order,
        )
        if exclude_id:
            query = query.filter(FactFolder.id != exclude_id)

        return query.first()

    # находим факт, занимающий display_order в той же папке
    def get_link_by_display_order(
        self, id_folder: int, display_order: int, exclude_ext_code: str = None
    ) -> Optional[FactFolderLink]:
        """Возвращает связь-конфликт, чтобы указать ext_code в тексте ошибки."""
        query = self.session.query(FactFolderLink).filter(
            FactFolderLink.id_folder == id_folder,
            FactFolderLink.display_order == display_order,
        )
        if exclude_ext_code:
            query = query.filter(FactFolderLink.ext_code != exclude_ext_code)

        return query.first()
    
    # добаляем или перезаписываем связь
    def upsert_link(self, ext_code: str, id_folder: int, display_order: int) -> FactFolderLink:
        """Привязывает факт к папке или переносит в другую, если уже привязан.

        Факт может быть только в одной папке (ext_code — PK), поэтому
        вместо INSERT/UPDATE по ситуации делаем один upsert.
        """
        try:
            link = self.get_link_by_ext_code(ext_code)
            # если связь есть, то назначаем факту другую папку
            if link:
                link.id_folder = id_folder
                link.display_order = display_order
            # иначе, создаем новую связь
            else:
                link = FactFolderLink(
                    ext_code=ext_code,
                    id_folder=id_folder,
                    display_order=display_order,
                )
                self.session.add(link)
            self.session.commit()
            logger.info("Fact link upserted successfully: %s -> %s", ext_code, id_folder)
            return link
        except Exception as e:
            logger.error("Error upserting fact link '%s': %s", ext_code, str(e))
            self.session.rollback()
            raise e

    # удаляем связь
    def delete_link(self, ext_code: str) -> None:
        try:
            link = self.get_link_by_ext_code(ext_code)
            if link:
                self.session.delete(link)
                self.session.commit()
                logger.info("Fact link deleted successfully: %s", ext_code)
            else:
                logger.warning("Fact link '%s' not found for deletion", ext_code)
        except Exception as e:
            logger.error("Error deleting fact link '%s': %s", ext_code, str(e))
            self.session.rollback()
            raise e

     # полностью очищаем иерархию перед импортом
    def clear_all(self) -> None:
        """Удаляет все связи и папки."""
        try:
            self.session.query(FactFolderLink).delete(synchronize_session=False)
            self.session.query(FactFolder).delete(synchronize_session=False)
            self.session.commit()
            logger.info("Fact folders hierarchy cleared")
        except Exception as e:
            logger.error("Error clearing fact folders hierarchy: %s", str(e))
            self.session.rollback()
            raise e
