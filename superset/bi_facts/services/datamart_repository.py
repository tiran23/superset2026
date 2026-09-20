import logging
import os
from typing import Iterable, Optional, Tuple

import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.exc import SQLAlchemyError

from superset.extensions import db
from superset.models.core import Database
from superset.utils.core import get_database_by_name


logger = logging.getLogger(__name__)


class DataMartRepository:
    """Repository for interacting with the data mart metadata."""

    def __init__(
        self,
        connection_name: Optional[str] = None,
        schema: Optional[str] = None,
        table_name: Optional[str] = None,
    ) -> None:
        """Initialize repository with optional overrides.

        Args:
            connection_name: Name of the database connection in Superset metadata.
            schema: Schema (database) where the data mart table is located.
            table_name: Name of the data mart table to inspect.
        """
        self._connection_name: Optional[str] = connection_name
        self._schema: Optional[str] = schema
        self._table_name: Optional[str] = table_name

    def column_exists(self, column_name: str) -> bool:
        """Check whether a column exists in the configured data mart table.

        Args:
            column_name: Name of the column to check.

        Returns:
            True if the column exists, False otherwise.

        Raises:
            ValueError: If the repository configuration is incomplete or
                the data mart table is unreachable.
        """
        normalized_columns = {col.lower() for col in self._get_columns()}
        return column_name.lower() in normalized_columns

    def _get_columns(self) -> Iterable[str]:
        """Retrieve column names from the data mart table.

        Returns:
            Iterable of column names present in the data mart table.

        Raises:
            ValueError: If configuration is missing or the table cannot be inspected.
        """
        database = self._get_database()
        schema, table_name = self._get_schema_and_table()

        try:
            with database.get_sqla_engine_with_context(schema=schema) as engine:
                inspector = inspect(engine)
                columns = inspector.get_columns(table_name, schema=schema)
        except SQLAlchemyError as exc:
            logger.error(
                "Failed to inspect data mart table %s.%s: %s",
                schema,
                table_name,
                exc,
            )
            raise ValueError("Unable to inspect data mart table") from exc

        return (
            str(column.get("name", ""))
            for column in columns
            if column.get("name") is not None
        )

    def _get_database(self) -> Database:
        """Fetch the configured database object from Superset metadata.

        Returns:
            Database object representing the data mart connection.

        Raises:
            ValueError: If database configuration is missing or invalid.
        """
        connection_name = self._get_connection_name()

        try:
            database_id = get_database_by_name(connection_name)
        except ValueError as exc:
            logger.error(
                "Database '%s' is not registered in Superset metadata",
                connection_name,
            )
            raise ValueError("Invalid data mart connection name") from exc

        database: Optional[Database] = db.session.get(Database, database_id)
        if database is None:
            logger.error("Database with id '%s' not found", database_id)
            raise ValueError("Invalid data mart database configuration")

        return database

    def _get_connection_name(self) -> str:
        """Resolve the database connection name from overrides or environment.

        Returns:
            The resolved database connection name.

        Raises:
            ValueError: If the connection name cannot be determined.
        """
        if self._connection_name:
            return self._connection_name

        connection_name = os.environ.get("CLICKHOUSE_DWH_DB_CONN_NAME")
        if not connection_name:
            logger.error("Environment variable CLICKHOUSE_DWH_DB_CONN_NAME is not set")
            raise ValueError("Data mart connection name is not configured")

        self._connection_name = connection_name
        return connection_name

    def _get_schema_and_table(self) -> Tuple[str, str]:
        """Resolve schema and table name from overrides or environment.

        Returns:
            Tuple of schema name and table name.

        Raises:
            ValueError: If either schema or table name cannot be determined.
        """
        if self._schema and self._table_name:
            return self._schema, self._table_name

        schema = self._schema or os.environ.get("CLICKHOUSE_DWH_DB")
        table_name = self._table_name or os.environ.get("DATAMART_TABLE_NAME")

        if not schema or not table_name:
            logger.error(
                "Data mart schema or table is not configured (schema=%s, table=%s)",
                schema,
                table_name,
            )
            raise ValueError("Data mart schema or table is not configured")

        self._schema = schema
        self._table_name = table_name
        return schema, table_name

    def get_product_names_by_tags(self, tags: list[str], order_id: int) -> dict[str, str]:
        """
        Get product names by tags from ClickHouse product table.

        Args:
            tags: List of product tags to look up

        Returns:
            Dict mapping tag -> fulldesc
        """
        if not tags:
            return {}

        database = self._get_database()
        schema = self._schema or os.environ.get("CLICKHOUSE_DWH_DB")
        if not schema:
            raise ValueError("Data mart schema is not configured")
        order_table = os.environ.get("ORDER_TABLE_NAME", "order")

        metadata = sa.MetaData()
        product_tbl = sa.Table("product", metadata, schema=schema)
        order_tbl = sa.Table(order_table, metadata, schema=schema)

        iddb_subq = (
            sa.select(sa.cast(sa.column("iddb"), sa.BigInteger))
            .select_from(order_tbl)
            .where(sa.column("ord_id") == order_id)
        )

        qry = (
            sa.select(sa.column("tag"), sa.column("fulldesc"))
            .select_from(product_tbl)
            .where(sa.column("iddb").in_(iddb_subq))
            .where(sa.column("tag").in_(tags))
        )

        try:
            with database.get_sqla_engine_with_context(schema=schema) as engine:
                with engine.connect() as conn:
                    return {
                        row["tag"]: row["fulldesc"]
                        for row in conn.execute(qry).mappings()
                    }
        except SQLAlchemyError as e:
            logger.error("Error getting product names by tags: %s", e)
            raise e