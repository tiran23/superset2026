import logging
import sqlalchemy as sa
from superset.models.core import Database
from superset.utils.core import get_database_by_name
from superset.extensions import cache_manager, db
import os


logger = logging.getLogger(__name__)
ORDER_EXT_CODES_CACHE_TIMEOUT = 300


class DbFactsRepository:
    def __init__(self, connection_name, schema, order_table, db_facts_table):
        self._connection_name = connection_name
        self._schema = schema
        self._order_table = order_table
        self._db_facts_table = db_facts_table

    def _get_database(self) -> Database:
        """Fetch the configured database object from Superset metadata.

        Returns:
            Database object representing the data mart connection.

        Raises:
            ValueError: If database configuration is missing or invalid.
        """
        if not self._connection_name:
            raise ValueError("Connection name is not configured")

        try:
            database_id = get_database_by_name(self._connection_name)
        except ValueError as exc:
            logger.error(
                "Database '%s' is not registered in Superset metadata",
                self._connection_name,
            )
            raise ValueError("Invalid data mart connection name") from exc

        database = db.session.get(Database, database_id)
        if database is None:
            logger.error("Database with id '%s' not found", database_id)
            raise ValueError("Invalid data mart database configuration")

        return database

    def get_ext_codes_by_order_id(self, order_id: int) -> list[str]:
        """
        Get ext codes by order id

        Args:
            order_id: The order id to get ext codes for

        Returns:
            List of ext codes
        """
        cache = getattr(cache_manager, "cache", None)
        cache_key = (
            f"bi_facts:order_ext_codes:{self._connection_name or ''}:"
            f"{self._schema or ''}:{self._order_table}:{self._db_facts_table}:{order_id}"
        )
        if cache is not None:
            try:
                cached = cache.get(cache_key)
                if isinstance(cached, (list, tuple)):
                    return list(cached)
            except Exception as exc:
                logger.warning("Failed to read ext_codes cache for order_id=%s: %s", order_id, exc)

        database = self._get_database()
        metadata = sa.MetaData()
        order_tbl = sa.Table(self._order_table, metadata, schema=self._schema)
        db_facts_tbl = sa.Table(self._db_facts_table, metadata, schema=self._schema)
        
        iddb_subq = (
            sa.select(sa.cast(sa.column("iddb"), sa.BigInteger))
            .select_from(order_tbl)
            .where(sa.column("ord_id") == order_id)
        )
        qry = (
            sa.select(sa.column("ext_code"))
            .select_from(db_facts_tbl)
            .where(sa.column("iddb").in_(iddb_subq))
            .distinct()
        )

        try:
            with database.get_sqla_engine_with_context(schema=self._schema) as engine:
                with engine.connect() as conn:
                    ext_codes = [row["ext_code"] for row in conn.execute(qry).mappings()]
        except Exception as e:
            logger.error("Error getting ext codes by order id: %s", e)
            raise e

        if cache is not None:
            try:
                cache.set(cache_key, list(ext_codes), timeout=ORDER_EXT_CODES_CACHE_TIMEOUT)
            except Exception as exc:
                logger.warning("Failed to write ext_codes cache for order_id=%s: %s", order_id, exc)

        return list(ext_codes)