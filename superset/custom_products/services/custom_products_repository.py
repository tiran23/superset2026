import logging
from typing import Any, Optional

from sqlalchemy.orm import Session
from sqlalchemy import and_, or_
from sqlalchemy.sql.selectable import Subquery
from flask_appbuilder.security.sqla.models import User
from flask_sqlalchemy import BaseQuery

from superset.extensions import db

from datetime import datetime

from superset.korus_plugin.custom_models import CustomProducts, Company, Order
from superset.custom_products.constants import (
    CustomProductsList,
    CustomProductsOptional,
    CustomProductsValueType,
)
from superset.user_saves.services.filter_params import (
    FIELD_DATE,
    FIELD_ENUM,
    FIELD_FLAG,
    FIELD_TEXT,
    FilterFields,
    build_filter_condition,
)
from superset.user_saves.services.list_query import fetch_page, search_condition
from superset.user_saves.services.saves_access import SavesAccess

logger = logging.getLogger(__name__)

USER_SAVES_SEARCH_LABELS = ["name", "order_name", "company_name", "owner_username"]

class CustomProductsRepository:

    def __init__(self, session: Optional[Session] = None):
        """
        Initialize CustomProductsRepo with database session.
        
        Args:
            session: Optional SQLAlchemy session, defaults to db.session
        """
        self.session: Session = session if session else db.session

    def create(self, custom_products: CustomProducts) -> None:
        """
        """
        try:
            self.session.add(custom_products)
            self.session.commit()
            logger.info("Custom product created successfully: %s", custom_products.name)
        except Exception as e:
            logger.error("Error creating custom product '%s': %s", custom_products.name, str(e))
            self.session.rollback()
            raise e

    def get_by_data(self, owner_id: int, company_id: int, order_id: int, name: str, product_base_type: str) -> CustomProductsOptional:
        """
        Get a custom product by unique constraint fields.
        Used to check for duplicates before create.
        """
        return self.session.query(CustomProducts).filter_by(
            owner_id=owner_id,
            company_id=company_id,
            order_id=order_id,
            name=name,
            product_base_type=product_base_type,
        ).first()


    def get_by_owner_id(self, owner_id: int) -> CustomProductsList:
        """
        Get all user custom products owned by a specific user ordered by freshness.
        
        Args:
            owner_id: The ID of the user who owns the products
            
        Returns:
            CustomProductsList: List of user custom selector instances owned by the user
        """
        result = self.session.query(CustomProducts).filter_by(owner_id=owner_id).order_by(CustomProducts.updated_at.desc()).all()
        
        return result

    def get_by_id(self, id: int) -> CustomProductsOptional:
        """
        Get a custom product by ID.
        
        Args:
            id: The ID of the custom product to retrieve
            
        Returns:
            CustomProductsOptional: User product or None if not found
        """
        return self.session.query(CustomProducts).filter_by(id=id).first()

    def update(self, custom_product: CustomProducts, data: dict) -> CustomProductsOptional:
        """
        Update any attr of a custom product.

        Args:
            custom_product: The custom product instance to update
            key: Atribute of the custom product

        Returns:
            CustomProductsOptional: Updated custom product or None

        Raises:
            Exception: If database operation fails
        """
        try:
            for key, value in data.items():
                if hasattr(custom_product, key) and value is not None:
                    setattr(custom_product, key, value)
            self.session.commit()
            logger.info("Custom product updated successfully: %s", custom_product.id)
            return custom_product
        except Exception as e:
            logger.error("Error updating custom product with id '%s': %s", custom_product.id, str(e))
            self.session.rollback()
            raise e
    
    def update_name(self, custom_product: CustomProducts, name: str) -> CustomProductsOptional:
        """
        Update name of a custom product.

        Args:
            custom_product: The custom product instance to update
            name: New name for the custom product

        Returns:
            CustomProductsOptional: Updated custom product or None

        Raises:
            Exception: If database operation fails
        """
        try:
            custom_product.name = name
            self.session.commit()
            logger.info("Custom product name updated successfully: %s", custom_product.id)
            return custom_product
        except Exception as e:
            logger.error("Error updating custom product name with id '%s': %s", custom_product.id, str(e))
            self.session.rollback()
            raise e

    def delete(self, id: int) -> None:
        """
        Delete a custom product by id.
        
        Args:
            id: id of a custom product to delete
            
        Raises:
            Exception: If database operation fails
        """
        try:
            custom_product = self.get_by_id(id)
            if custom_product:
                self.session.delete(custom_product)
                self.session.commit()
                logger.info("Custom product deleted successfully: %s", id)
            else:
                logger.warning("Custom product with id '%s' not found for deletion", id)
        except Exception as e:
            logger.error("Error deleting custom product with id '%s': %s", id, str(e))
            self.session.rollback()
            raise e

    def get_shared_with_query_params(self, owner_id: int, query_params: dict, is_external: bool) -> CustomProductsList:
        """
        Get all shared custom products accessible to a user (excluding their own).
        
        Args:
            owner_id: The ID of the user to get shared selectors for
            query_params: Query parameters
            
        Returns:
            CustomProductsList: List of shared custom products
        """
        # внешний видит только публично расшаренные
        if is_external:
            shared_filter = CustomProducts.is_shared == True
        # внутренний видит все расшаренные — и публичные и внутренние
        else:
            shared_filter = or_(CustomProducts.is_shared == True, CustomProducts.is_shared_internal == True)

        query: BaseQuery = self.session.query(CustomProducts).filter(
            shared_filter,
            CustomProducts.owner_id != owner_id
        )

        if query_params.get("order_id") is not None:
            query = query.filter_by(order_id=query_params.get("order_id"))
        if query_params.get("company_id") is not None:
            query = query.filter_by(company_id=query_params.get("company_id"))

        return query.all()

    def get_by_owner_id_with_query_params(self, owner_id: int, query_params: dict) -> CustomProductsList:
        """
        Get all custom products owned by a specific user with query params.
        
        Args:
            owner_id: The ID of the user who owns the selectors
            query_params: Query parameters
        """
        
        query: BaseQuery = self.session.query(CustomProducts).filter_by(owner_id=owner_id)
        if query_params.get("order_id") is not None:
            query = query.filter_by(order_id=query_params.get("order_id"))
        if query_params.get("company_id") is not None:
            query = query.filter_by(company_id=query_params.get("company_id"))

        result = query.all()
        
        return result

    def get_by_ids(self, ids: list[int]) -> CustomProductsList:
        """
        Get custom products by list of IDs.

        Args:
            ids: List of custom product IDs

        Returns:
            CustomProductsList: List of custom products
        """
        return self.session.query(CustomProducts).filter(CustomProducts.id.in_(ids)).all()

    def get_versions_by_ids(self, ids: list[int]) -> list[tuple[int, datetime]]:
        """
        Получить пары (id, updated_at) для списка кастомных продуктов.

        Parameters
        ----------
        ids : list[int]
            Список id кастомных продуктов

        Returns
        -------
        list[tuple[int, datetime]]
            Пары id и времени последнего изменения, отсортированные по id
        """
        if not ids:
            return []

        return (
            self.session.query(CustomProducts.id, CustomProducts.updated_at)
            .filter(CustomProducts.id.in_(ids))
            .order_by(CustomProducts.id)
            .all()
        )

    def get_user_saves_page(
        self,
        user_id: int,
        access: SavesAccess,
        search_string: str,
        filter_params: Optional[dict[str, Any]],
        order_by: str,
        page_number: int,
        page_size: int,
    ) -> dict[str, Any]:
        """
        Page of custom products for "My saves": own ones and shared ones from
        available orders, with names of related entities and availability flags.

        Raises:
            FilterParamsError: invalid filter_params
        """
        is_mine = CustomProducts.owner_id == user_id
        order_available = access.order_available(CustomProducts.order_id)
        company_available = access.company_available(CustomProducts.company_id)

        subquery = (
            self.session.query(
                CustomProducts.id.label("id"),
                CustomProducts.name.label("name"),
                CustomProducts.updated_at.label("updated_at"),
                CustomProducts.is_shared.label("is_shared"),
                CustomProducts.is_shared_internal.label("is_shared_internal"),
                or_(CustomProducts.is_shared, CustomProducts.is_shared_internal).label(
                    "is_any_shared"
                ),
                is_mine.label("is_mine"),
                access.owner_display_name(User.username, CustomProducts.owner_id).label(
                    "owner_username"
                ),
                CustomProducts.product_base_type.label("product_base_type"),
                CustomProducts.order_id.label("order_id"),
                Order.name.label("order_name"),
                CustomProducts.company_id.label("company_id"),
                Company.name.label("company_name"),
                order_available.label("order_available"),
                company_available.label("company_available"),
                and_(order_available, company_available).label("available"),
            )
            .join(User, User.id == CustomProducts.owner_id)
            .join(Order, Order.id == CustomProducts.order_id)
            .join(Company, Company.id == CustomProducts.company_id)
            .filter(
                or_(
                    is_mine,
                    and_(
                        access.shared_visible(
                            CustomProducts.is_shared, CustomProducts.is_shared_internal
                        ),
                        order_available,
                    ),
                )
            )
            .subquery()
        )

        query = self.session.query(subquery)

        search = search_condition(subquery, USER_SAVES_SEARCH_LABELS, search_string)
        if search is not None:
            query = query.filter(search)

        condition = build_filter_condition(filter_params, self._user_saves_filter_fields(subquery))
        if condition is not None:
            query = query.filter(condition)

        return fetch_page(query, subquery, order_by, page_number, page_size)

    @staticmethod
    def _user_saves_filter_fields(subquery: Subquery) -> FilterFields:
        return {
            "name": (subquery.c.name, FIELD_TEXT),
            "order": (subquery.c.order_name, FIELD_TEXT),
            "company": (subquery.c.company_name, FIELD_TEXT),
            "owner": (subquery.c.owner_username, FIELD_TEXT),
            "product_base_type": (
                subquery.c.product_base_type,
                FIELD_ENUM,
                {base_type.value: base_type for base_type in CustomProductsValueType},
            ),
            "updated_at": (subquery.c.updated_at, FIELD_DATE),
            "is_mine": (subquery.c.is_mine, FIELD_FLAG),
            "is_shared": (subquery.c.is_shared, FIELD_FLAG),
            "is_shared_internal": (subquery.c.is_shared_internal, FIELD_FLAG),
            "available": (subquery.c.available, FIELD_FLAG),
        }
