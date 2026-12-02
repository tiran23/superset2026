import logging
from typing import Any, Optional, Union

from sqlalchemy.orm import Session
from sqlalchemy import Column, func, case, select, Boolean

from superset.constants import FACT_TYPE_MAPPING
from superset.extensions import db
from superset.korus_plugin.custom_models import BiFactList
from superset.bi_facts.exceptions import InvalidFilterValueError

import re

logger = logging.getLogger(__name__)


class BiFactRepository:
    
    def __init__(self, session: Optional[Session] = None):
        self.session: Session = session if session else db.session
    
    def get_count(self) -> int:
        """
        Get the count of BI Facts
        """
        return self.session.query(BiFactList).count()

    def get_all(self) -> list[BiFactList]:
        """
        Get all BI Facts

        Returns:
            List of BI Facts
        """
        return self.session.query(BiFactList).all()
    
    def get_all_sorted(self, order_by: Optional[str] = None, order_direction: Optional[str] = None) -> list[BiFactList]:
        """
        Get all BI Facts sorted

        Args:
            order_by: The field to sort by
            order_direction: The direction to sort in

        Returns:
            List of BI Facts
        """
        data = self.session.query(BiFactList)
        if order_by and order_direction:
            data = data.order_by(
                getattr(BiFactList, order_by).desc() if order_direction == 'desc'
                else getattr(BiFactList, order_by).asc()
            )
        return data.all()

    def get_by_id(self, id: int) -> BiFactList:
        """
        Get a BI Fact by id

        Args:
            id: The id of the BI Fact to get
        """
        return self.session.query(BiFactList).filter_by(id=id).first()
    
    def get_by_ext_code(self, ext_code: str) -> BiFactList:
        """
        Get a BI Fact by ext_code

        Args:
            ext_code: The ext_code of the BI Fact to get
        """
        return self.session.query(BiFactList).filter_by(ext_code=ext_code).first()

    def get_for_parser(self) -> list[BiFactList]:
        """
        Get for parser

        Returns:
            List of BI Facts
        """
        return self.session.query(
            BiFactList.ext_code,
            BiFactList.calc_rule_sql,
            BiFactList.fact_type,
        ).all()
    
    def get_facts_formulas_by_ext_codes(self, ext_codes: list[str]) -> list[tuple[str, str, str]]:
        """
        Get multiple BI Facts formulas by ext_codes in a single query

        Args:
            ext_codes: List of external codes to find

        Returns:
            List of BI Facts
        """
        if not ext_codes:
            return []
        
        return self.session.query(
            BiFactList.ext_code,
            BiFactList.fact_type,
            BiFactList.calc_rule_sql_parsed,
        ).filter(
            BiFactList.ext_code.in_(ext_codes)
        ).all()
    
    def get_facts_estimation_data_by_ext_codes(self, ext_codes: list[str]) -> list[tuple[str, str, str]]:
        """
        Get facts data for estimation rool.

        Args:
            ext_codes: List of external codes to find

        Returns:
            List of BI Facts
        """
        if not ext_codes:
            return []

        return self.session.query(
            BiFactList.ext_code,
            BiFactList.calc_rule_sql_parsed,
            BiFactList.show_estimation_mark,
        ).filter(
            BiFactList.ext_code.in_(ext_codes)
        ).all()
    
    def create(self, bi_fact: BiFactList) -> None:
        """
        Create a BI Fact

        Args:
            bi_fact: The BI Fact to create
        """
        logger.debug("Creating BI Fact: %s", bi_fact.ext_code)
        try:
            self.session.add(bi_fact)
            self.session.commit()
            logger.info("BI Fact created successfully: %s", bi_fact.ext_code)
        except Exception as e:
            logger.error("Error creating BI Fact '%s': %s", bi_fact.ext_code, str(e))
            self.session.rollback()
            raise e
        
    def exists_by_ext_code(self, ext_code: str) -> bool:
        """
        Check if a BI Fact exists by ext_code

        Args:
            ext_code: The ext_code to check

        Returns:
            True if the BI Fact exists, False otherwise
        """
        return self.session.query(BiFactList.ext_code).filter_by(ext_code=ext_code).first() is not None
        
    def update(self, id: int, data: dict) -> Optional[BiFactList]:
        """
        Update a BI Fact

        Args:
            id: The id of the BI Fact to update
            data: Dictionary of data to update

        Returns:
            The updated BI Fact
        """
        logger.debug("Updating BI Fact with id: %s", id)
        bi_fact = self.get_by_id(id)
        try:
            if bi_fact:
                logger.debug("Updating fields: %s", list(data.keys()))
                for key, value in data.items():
                    if hasattr(bi_fact, key):
                        setattr(bi_fact, key, value)
                self.session.commit()
                logger.info("BI Fact updated successfully: %s", bi_fact.ext_code)
                return bi_fact
            logger.warning("BI Fact not found for update with id: %s", id)
            return None
        except Exception as e:
            logger.error("Error updating BI Fact with id '%s': %s", id, str(e))
            self.session.rollback()
            raise e

    def delete(self, id: int) -> None:
        """
        Delete a BI Fact

        Args:
            id: The id of the BI Fact to delete
        """
        logger.debug("Deleting BI Fact with id: %s", id)
        try:
            bi_fact = self.get_by_id(id)
            if bi_fact:
                logger.info("Deleting BI Fact: %s", bi_fact.ext_code)
                self.session.delete(bi_fact)
                self.session.commit()
                logger.debug("BI Fact deleted successfully")
            else:
                logger.warning("BI Fact not found for deletion with id: %s", id)
        except Exception as e:
            logger.error("Error deleting BI Fact with id '%s': %s", id, str(e))
            self.session.rollback()
            raise e

    def get_usage_details(self, ext_code: str) -> list[BiFactList]:
        """
        Get usage details

        Args:
            ext_code: The ext_code to get usage details for

        Returns:
            List of BI Facts
        """
        regex_pattern = rf'\y{ext_code}\y'

        stmt = (
            select(BiFactList)
            .where(
                BiFactList.calc_rule_sql_parsed.op('~')(regex_pattern),
                BiFactList.ext_code != ext_code
            )
        )
        return self.session.execute(stmt).scalars().all()

    def get_by_filters(self, filters: list[dict[str, Union[str, bool]]]) -> list[BiFactList]:
        """
        Get BI Facts by filters with SQL-level filtering
        
        Args:
            filters: List of filter criteria with keys: 'key', 'value', 'is_extract_match'
            
        Returns:
            List of filtered BI Facts
        """
        query = self.session.query(BiFactList)
        
        for filter_item in filters:
            key = filter_item['key']
            value = filter_item['value']
            is_exact_match = filter_item['is_extract_match']

            if not hasattr(BiFactList, key):
                continue
                
            column: Column = getattr(BiFactList, key)

            # спец. sql условие для колонок Bool вида
            TRUE_VALUES = {"true", "1"}
            FALSE_VALUES = {"false", "0"}

            if isinstance(column.type, Boolean):
                normalized = (value or "").strip().lower()
                if normalized in TRUE_VALUES:
                    bool_value = True
                elif normalized in FALSE_VALUES:
                    bool_value = False
                else:
                    raise InvalidFilterValueError(value=value, key=key)
                query = query.filter(column == bool_value)
                continue
            
            if is_exact_match:
                query = query.filter(column == value)
            else:
                query = query.filter(column.contains(value))
        
        return query.all()

    def get_min_id(self) -> int:
        """
        Get minimum ID from BI Facts table
        
        Returns:
            Minimum ID or 0 if no records
        """
        result = self.session.query(func.min(BiFactList.id)).scalar()
        return result or 0

    def get_max_id(self) -> int:
        """
        Get maximum ID from BI Facts table
        
        Returns:
            Maximum ID or 0 if no records
        """
        result = self.session.query(func.max(BiFactList.id)).scalar()
        return result or 0

    def get_by_id_range(self, start_id: int, end_id: int) -> list[BiFactList]:
        """
        Get BI Facts by ID range
        
        Args:
            start_id: Starting ID (inclusive)
            end_id: Ending ID (inclusive)
            
        Returns:
            List of BI Facts in the ID range
        """
        return self.session.query(BiFactList).filter(
            BiFactList.id >= start_id,
            BiFactList.id <= end_id
        ).all()

    def bulk_update_parsed_formulas(self, updates: dict) -> None:
        """
        Bulk update parsed formulas using a single SQL query with CASE statements
        
        Args:
            updates: Dictionary of ext_code and parsed formula
        """
        if not updates:
            logger.debug("No updates to apply for bulk_update_parsed_formulas")
            return
            
        logger.debug("Bulk updating %s parsed formulas", len(updates))
        try:
            case_conditions = []
            for ext_code, parsed_formula in updates.items():
                case_conditions.append(
                    (BiFactList.ext_code == ext_code, parsed_formula)
                )

            case_statement = case(*case_conditions, else_=BiFactList.calc_rule_sql_parsed)

            self.session.query(BiFactList).filter(
                BiFactList.ext_code.in_(updates.keys())
            ).update({
                'calc_rule_sql_parsed': case_statement
            }, synchronize_session=False)
            
            self.session.commit()
            logger.info("Bulk update completed successfully for %s formulas", len(updates))
            
        except Exception as e:
            logger.error("Error in bulk_update_parsed_formulas: %s", str(e))
            self.session.rollback()
            raise e
        
    def exists_by_field(self, field_name: str, value: str) -> bool:
        """Check if a BI Fact with the given field value already exists."""
        return (
            self.session.query(BiFactList)
            .filter(getattr(BiFactList, field_name) == value)
            .first() is not None
        )
    
    def get_by_calc_rule_contains_any(
        self,
        ext_codes: list[str],
        all_facts: Optional[list[Any]] = None,
    ) -> list[Any]:
        """
        Get BI Facts by calc rule contains any

        Args:
            ext_codes: List of ext codes to check
            all_facts: Optional preloaded BiFactList rows to avoid a second full table read

        Returns:
            List of BI Facts
        """
        if not ext_codes:
            return []

        ext_code_set = set(ext_codes)
        if all_facts is None:
            all_facts = self.get_all()

        def _field(fact: Any, name: str) -> Any:
            return fact.get(name) if isinstance(fact, dict) else getattr(fact, name, None)

        # SQL-колонки, покрытые базовыми фактами из db_facts
        available_sqls = {
            _field(f, "calc_rule_sql")
            for f in all_facts
            if _field(f, "fact_type") == FACT_TYPE_MAPPING["BASIC"]
            and (_field(f, "source_data_column") or _field(f, "ext_code")) in ext_code_set
            and _field(f, "calc_rule_sql")
        }
        # SQL-колонки, не покрытые ни одним фактом из db_facts
        missing_sqls = {
            _field(f, "calc_rule_sql")
            for f in all_facts
            if _field(f, "fact_type") == FACT_TYPE_MAPPING["BASIC"]
            and _field(f, "calc_rule_sql")
            and _field(f, "calc_rule_sql") not in available_sqls
        }
        if not missing_sqls:
            return [f for f in all_facts if _field(f, "calc_rule_sql_parsed")]
        pattern = re.compile(
            r'\b(' + '|'.join(re.escape(s) for s in missing_sqls) + r')\b'
        )
        return [
            f for f in all_facts
            if _field(f, "calc_rule_sql_parsed")
            and not pattern.search(_field(f, "calc_rule_sql_parsed"))
        ]