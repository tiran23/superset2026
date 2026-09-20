from typing import Optional, List
from superset.bi_facts.services.bi_fact_repository import BiFactRepository
from superset.superset_typing import QueryObjectDict
import logging
import sympy as sp
import re

logger = logging.getLogger(__name__)

class BaseFactResolver:
    """Class for resolving base facts from selected metrics."""

    def __init__(self, fact_repo: Optional[BiFactRepository] = None):
        """
        Initialize the BaseFactResolver.
        
        Args:
            fact_repo: BiFactRepository instance to use for fact retrieval
        """
        self._fact_repo = fact_repo or BiFactRepository()

    # получаем базовые факты из выбранных метрик
    def get_base_facts_from_metrics(self, query_obj: QueryObjectDict) -> List[str]: # JSON_DATASET
        """
        Extract and resolve base facts from selected metrics.
        
        Takes calculated facts and breaks them down into their base components.
        
        Args:
            query_obj: Query object containing metrics
            
        Returns:
            List of base fact names (cleaned of postfixes)
            
        Example:
            Input metrics: ["U_CUR", "U_CUR_TM_TP", "SH_V"]
            Output: ["U", "SH"]
        """

        # выбранные факты на чарте (ВЫНЕСТИ В ОТДЕЛЬНУЮ ФУНКЦИЮ, используется много раз!)
        selected_metrics = query_obj.get("metrics", [])
        if not selected_metrics:
            return []

        logger.info(f"selected_metrics: {selected_metrics}")
        
        selected_facts = []

        # собираем id фактов из selected_metrics
        for fact in selected_metrics:
            # берем ExternalCode факта из query_object
            column_name = fact.get("column", {}).get("column_name")
            if column_name:
                selected_facts.append(column_name)
            else:
                raise ValueError("Missing column_name in a column of a query_object in a Chart")

        if not selected_facts:
            return []

        logger.info(f"selected_facts: {selected_facts}")
        
        # запросим из справочника фактов все факты по ext_code из selected_facts
        try:
            results = self._fact_repo.get_facts_formulas_by_ext_codes(selected_facts)
        except Exception as e:
            logger.error(f"Failed to fetch fact formulas: {e}")
            return []
        
        logger.info(f"results: {results}")

        # все используемые факты
        chosen_base_facts = set()

        for ext_code, fact_type, calc_rule_sql_parsed in results:
            if fact_type == 'Базовый':
                chosen_base_facts.add(calc_rule_sql_parsed)
            # раскладываем на базовые факты
            else:
                try:
                    # парсим выражение
                    expression = sp.sympify(calc_rule_sql_parsed)
                    
                    # извлекаем все символы (названия переменных)
                    symbols = expression.free_symbols

                    chosen_base_facts.update(str(s) for s in symbols)
                except Exception as e:
                    logger.error(f"Error parsing expression: {e}")
                    continue
        
        
        logger.info(f"chosen_base_facts: {chosen_base_facts}")

        # убрать постфиксы "_cur", "_comp", "_tm", "_tp"
        BASE_FACTS_POSTFIXES_PATTERN = r"(_cur|_comp|_tm|_tp)+$"

        cleaned_facts = set()

        for fact in chosen_base_facts:
            fact_cleaned = re.sub(BASE_FACTS_POSTFIXES_PATTERN, "", fact, flags=re.IGNORECASE)
            cleaned_facts.add(fact_cleaned)

        logger.info(f"cleaned_facts: {cleaned_facts}")
        
        return list(cleaned_facts)