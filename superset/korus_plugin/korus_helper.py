import json
import logging

from flask import Response
from flask_appbuilder.api import BaseApi
import sqlalchemy as sa
from sqlalchemy.sql.elements import ColumnClause

from superset.constants import PERIOD_MAPPING_SELECTOR, SELECTOR_COLUMNS

logger = logging.getLogger(__name__)


class KorusHelper:
    # noinspection PyTypeHints
    @staticmethod
    def get_datasource_for_selectors(selector: str) -> "Dataset | SqlaTable | Table | Query | SavedQuery | Response":
        """Get and validate datasource - extracted to reduce repetition."""
        from superset.tables.models import Table
        from superset.models.sql_lab import Query, SavedQuery
        from superset.connectors.sqla.models import SqlaTable
        from superset.datasets.models import Dataset
        from superset.daos.datasource import DatasourceDAO
        from superset.constants import SELECTOR_DATASOURCES, DATASOURCE_TYPE
        from superset.daos.exceptions import DatasourceTypeNotSupportedError, \
            DatasourceNotFound
        from superset.exceptions import SupersetSecurityException
        from superset.utils.core import DatasourceType

        datasource_id = KorusHelper.get_dataset_by_name(SELECTOR_DATASOURCES.get(selector))
        if not datasource_id:
            return BaseApi.response(400, message=f"Missing datasource_id for {selector} selector")

        datasource_type = DATASOURCE_TYPE
        if not datasource_type:
            return BaseApi.response(400, message=f"Missing datasource_type for {selector} selector")

        try:
            datasource = DatasourceDAO.get_datasource(
                DatasourceType(datasource_type), datasource_id
            )
            datasource.raise_for_access()
            logger.info(datasource.columns)
            return datasource
        except ValueError:
            return BaseApi.response(400, message=f"Invalid datasource type: {datasource_type}")
        except (DatasourceTypeNotSupportedError, DatasourceNotFound):
            return BaseApi.response(404, message="Datasource not found")
        except SupersetSecurityException as ex:
            return BaseApi.response(403, message=ex.message)
