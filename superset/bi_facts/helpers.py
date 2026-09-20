import logging
import os
from typing import Optional, Union

from superset.constants import PARSE_BATCH_SIZE, FACT_TYPE_MAPPING
from superset.bi_facts.services import BiFactRepository, BiFactFormulaParser, DataMartRepository, DbFactsRepository
from superset.korus_plugin.custom_models import BiFactList
from superset.bi_facts.exceptions import ParserError, DuplicateFieldError
from superset.bi_facts.constants import (
    ParsedStats,
    BatchUpdates,
    AllParsedResults,
    ParsedResult,
    FiltersForReceiving,
    ParserData,
)
from superset.bi_facts.schemas.requests import BiFactCreateSchema, BiFactPatchUpdateSchema

logger = logging.getLogger(__name__)


class BiFactHelpers:

    def __init__(self):
        self.bi_fact_repository = BiFactRepository()
        self.bi_fact_formula_parser = BiFactFormulaParser()
        self.data_mart_repository = DataMartRepository(
            connection_name=os.environ.get("CLICKHOUSE_DWH_DB_CONN_NAME"),
            schema=os.environ.get("CLICKHOUSE_DWH_DB"),
            table_name=os.environ.get("DATAMART_TABLE_NAME"),
        )
        self.db_facts_repository = DbFactsRepository(
            connection_name=os.environ.get("CLICKHOUSE_DWH_DB_CONN_NAME"),
            schema=os.environ.get("CLICKHOUSE_DWH_DB"),
            order_table=os.environ.get("ORDER_TABLE_NAME", "order"),
            db_facts_table=os.environ.get("DB_FACTS_TABLE_NAME", "db_facts"),
        )

    UNIQUE_FIELDS = [
        ("ext_code", "ext_code"),
        # ("sdesc", "short description (EN)"),
        # ("sdesc_ru", "short description (RU)"),
        # ("calc_rule_sql", "SQL calculation rule"),
    ]

    def _check_unique_fields(self, data: dict) -> None:
        """Raises DuplicateFieldError if any unique field already exists in DB."""
        for field_name, label in self.UNIQUE_FIELDS:
            value = data.get(field_name)
            if value and self.bi_fact_repository.exists_by_field(field_name, value):
                raise DuplicateFieldError(label, value)

    def _process_data(self, raw_formula: str) -> Optional[str]:
        """
        Process the data for the formula

        Args:
            raw_formula: The raw formula to process

        Returns:
            The processed formula
        """
        logger.debug("Processing formula data: %s", raw_formula[:50] + "..." if len(raw_formula) > 50 else raw_formula)
        
        raw_results = self.bi_fact_repository.get_for_parser()
        if not raw_results:
            logger.warning("No parser data found, returning original formula")
            return raw_formula
        
        logger.debug("Retrieved %s records for parser", len(raw_results))
        
        records: ParserData = [
            {
                "ext_code": item.ext_code,
                "calc_rule_sql": item.calc_rule_sql,
                "fact_type": item.fact_type,
            }
            for item in raw_results
        ]
        
        logger.debug("Expanding formula with %s available facts", len(records))
        result = self.bi_fact_formula_parser.expand_formula(raw_formula, records)
        
        if result is not None:
            logger.debug("Formula expanded successfully")
            return str(result)
        else:
            logger.warning("Formula expansion failed, returning original")
            return raw_formula
    
    def _delete_bi_fact(self, bi_fact: BiFactList) -> Optional[str]:
        """
        Delete a BI Fact

        Args:
            bi_fact: The BI Fact to delete

        Returns:
            Optional string with usage details
        """
        logger.debug("Checking dependencies for BI Fact: %s", bi_fact.ext_code)
        
        usage_details = self.bi_fact_repository.get_usage_details(bi_fact.ext_code)
        if usage_details:
            logger.warning("BI Fact '%s' is used in %s other formulas", bi_fact.ext_code, len(usage_details))
            usage_info = [
                f"'{detail.ext_code}' ({detail.sdesc})"
                for detail in usage_details
            ]
            usage_message = ", ".join(usage_info)
            logger.debug("Usage details: %s", usage_message)
            return usage_message

        logger.info("Deleting BI Fact: %s", bi_fact.ext_code)
        self.bi_fact_repository.delete(bi_fact.id)
        logger.debug("BI Fact deleted successfully")
        return None

    def _parse_all_formulas(self, batch_size: int = PARSE_BATCH_SIZE) -> AllParsedResults:
        """
        Parse all BI Facts formulas and update their calc_rule_sql_parsed field
        Uses ID ranges to process data in batches for memory efficiency to avoid loading all data into memory
        
        Args:
            batch_size: Number of records to process in each batch
            
        Returns:
            Dictionary with parsing results and statistics for memory efficiency
        """
        logger.info("Starting parse_all_formulas with batch_size: %s", batch_size)
        
        min_id = self.bi_fact_repository.get_min_id()
        max_id = self.bi_fact_repository.get_max_id()
        
        logger.debug("ID range: %s to %s", min_id, max_id)

        stats: ParsedStats = {
            'results': [],
            'successful_parses': 0,
            'failed_parses': 0,
            'errors': []
        }

        current_id = min_id
        batch_count = 0
        
        while current_id <= max_id:
            batch_count += 1
            logger.debug("Processing batch %s (ID range: %s to %s)", batch_count, current_id, current_id + batch_size - 1)
            
            batch_bi_facts = self.bi_fact_repository.get_by_id_range(
                start_id=current_id,
                end_id=current_id + batch_size - 1
            )
            
            if not batch_bi_facts:
                logger.debug("No more records found, stopping batch processing")
                break

            logger.debug("Retrieved %s records in batch %s", len(batch_bi_facts), batch_count)
            batch_updates: BatchUpdates = self._process_batch(batch_bi_facts, stats)
            
            if batch_updates:
                logger.debug("Updating %s records in batch %s", len(batch_updates), batch_count)
                self.bi_fact_repository.bulk_update_parsed_formulas(batch_updates)
            else:
                logger.debug("No updates needed for batch %s", batch_count)

            current_id += batch_size
        
        logger.info("Parse_all_formulas completed: %s successful, %s failed", 
                   stats['successful_parses'], stats['failed_parses'])
        
        return {
            'total_count': max_id - min_id + 1,
            'successful_parses': stats['successful_parses'],
            'failed_parses': stats['failed_parses'],
            'results': stats['results'],
            'errors': stats['errors']
        }

    def _process_batch(self, batch_bi_facts: list[BiFactList], stats: ParsedStats) -> BatchUpdates:
        """
        Process a batch of BI Facts and collect parsing results
        
        Args:
            batch_bi_facts: List of BI Facts to process
            stats: Dictionary to accumulate statistics
            
        Returns:
            Dictionary of updates to apply to database
        """
        logger.debug("Processing batch of %s BI Facts", len(batch_bi_facts))
        batch_updates: BatchUpdates = {}
        
        for bi_fact in batch_bi_facts:
            try:
                logger.debug("Parsing formula for BI Fact: %s", bi_fact.ext_code)
                result = self._parse_single_formula(bi_fact)
                stats['results'].append(result)
                stats['successful_parses'] += 1
                
                if result['parsed_formula'] is not None:
                    batch_updates[bi_fact.ext_code] = result['parsed_formula']
                    logger.debug("Formula parsed successfully for: %s", bi_fact.ext_code)
                else:
                    logger.debug("No parsed formula generated for: %s", bi_fact.ext_code)
                    
            except ParserError as e:
                logger.error("Parser error for BI Fact '%s': %s", bi_fact.ext_code, str(e))
                stats['failed_parses'] += 1
                stats['errors'].append({
                    'ext_code': bi_fact.ext_code,
                    'id': bi_fact.id,
                    'original_formula': bi_fact.calc_rule_sql,
                    'error': str(e)
                })
        
        logger.debug("Batch processing completed: %s updates ready", len(batch_updates))
        return batch_updates

    def _parse_single_formula(self, bi_fact: BiFactList) -> ParsedResult:
        """
        Parse a single BI Fact formula
        
        Args:
            bi_fact: The BI Fact to parse
            
        Returns:
            Dictionary with parsing result
        """
        logger.debug("Parsing single formula for BI Fact: %s", bi_fact.ext_code)
        
        result: ParsedResult = {
            'ext_code': bi_fact.ext_code,
            'id': bi_fact.id,
            'original_formula': bi_fact.calc_rule_sql,
            'parsed_formula': None
        }
        
        if not bi_fact.calc_rule_sql:
            logger.debug("No formula to parse for BI Fact: %s", bi_fact.ext_code)
            return result
        
        logger.debug("Processing formula for BI Fact: %s", bi_fact.ext_code)
        parsed_result = self._process_data(bi_fact.calc_rule_sql)
        
        if parsed_result is not None:
            result['parsed_formula'] = str(parsed_result)
            logger.debug("Formula parsed successfully for BI Fact: %s", bi_fact.ext_code)
        else:
            logger.warning("Failed to parse formula for BI Fact: %s", bi_fact.ext_code)
        
        return result
    
    def _find_by_filter(self, filters: FiltersForReceiving) -> list[BiFactList]:
        """
        Find BI Facts by filter using SQL-level filtering for better performance
        
        Args:
            filters: List of filter criteria
            
        Returns:
            List of BI Facts
        """
        logger.debug("Finding BI Facts with %s filters", len(filters))
        logger.debug("Filter criteria: %s", [f"{f.get('key', 'unknown')}: {f.get('value', 'unknown')}" for f in filters])
        
        results = self.bi_fact_repository.get_by_filters(filters)
        logger.info("Found %s BI Facts matching filters", len(results))
        
        return results
    
    def _get_bi_facts_by_order_id(self, order_id: int) -> list[BiFactList]:
        """
        Get BI Facts by order id

        Args:
            order_id: The order id to get BI Facts for

        Returns:
            List of BI Facts
        """
        ext_codes = self.db_facts_repository.get_ext_codes_by_order_id(order_id)
        if not ext_codes:
            return []
        return self.bi_fact_repository.get_by_calc_rule_contains_any(ext_codes)
    
    def _validate_source_data_column(self, data: Union[BiFactCreateSchema, BiFactPatchUpdateSchema], ext_code: Optional[str] = None, id: Optional[int] = None, is_update: bool = False) -> None:
        """
        Validate source data column
        
        Args:
            data: The data to validate
            ext_code: The ext_code of the BI Fact to validate
            id: The id of the BI Fact to validate
            is_update: Whether the data is being updated
        """
        if data.get('source_data_column') and data.get('fact_type') == FACT_TYPE_MAPPING["ADVANCED"]:
            logger.warning("Source data column is not allowed for advanced facts")
            raise ValueError("Source data column is not allowed for advanced facts")

        elif not data.get('source_data_column') and data.get('fact_type') == FACT_TYPE_MAPPING["BASIC"]:
            logger.warning("Source data column is required for basic facts")
            raise ValueError("Source data column is required for basic facts")
        
        if is_update:
            if ext_code:
                bi_fact = self.bi_fact_repository.get_by_ext_code(ext_code)
            elif id:
                bi_fact = self.bi_fact_repository.get_by_id(id)

            if not bi_fact:
                logger.warning("BI Fact not found with id: %s", id)
                raise ValueError("BI Fact not found")

            if bi_fact.fact_type == FACT_TYPE_MAPPING["ADVANCED"]:

                if data.get('source_data_column'):
                    logger.warning("Source data column is not allowed for advanced facts")
                    raise ValueError("Source data column is not allowed for advanced facts")
                elif data.get('fact_type') == FACT_TYPE_MAPPING["BASIC"] and not data.get('source_data_column'):
                    logger.warning("Source data column is required for advanced facts")
                    raise ValueError("Source data column is required for advanced facts")

            elif bi_fact.fact_type == FACT_TYPE_MAPPING["BASIC"]:
                if data.get('fact_type') == FACT_TYPE_MAPPING["ADVANCED"] and data.get('source_data_column'):
                    logger.warning("Source data column is required for basic facts")
                    raise ValueError("Source data column is required for basic facts")
        
        if source_data_column := data.get('source_data_column'):
            self.__validate_source_data_column_in_db(source_data_column)
    
    def __validate_source_data_column_in_db(self, source_data_column: str) -> None:
        """
        Validate source data column in database
        
        Args:
            source_data_column: The source data column to validate
        """
        column_to_check = source_data_column.strip()
        if not column_to_check:
            logger.warning("Source data column name is empty after stripping")
            raise ValueError("Source data column must be a non-empty string")

        if not self.data_mart_repository.column_exists(column_to_check):
            logger.warning(
                "Source data column '%s' does not exist in the data mart table",
                column_to_check,
            )
            raise ValueError(
                f"Column '{source_data_column}' does not exist in the data mart table"
            )

        logger.debug(
            "Source data column '%s' validated successfully against the data mart table",
            column_to_check,
        )
                