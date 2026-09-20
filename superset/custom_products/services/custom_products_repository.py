import logging
from typing import Optional

from sqlalchemy.orm import Session
from sqlalchemy import or_
from flask_sqlalchemy import BaseQuery

from superset.extensions import db

from datetime import datetime

from superset.korus_plugin.custom_models import CustomProducts
from superset.custom_products.constants import (
    CustomProductsList,
    CustomProductsOptional,
)

logger = logging.getLogger(__name__)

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
