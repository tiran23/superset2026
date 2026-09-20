import re
import logging
from tokenize import TokenError
from typing import List, Optional, Set

import sympy as sp
from sympy.parsing.sympy_parser import parse_expr

from superset.constants import FACT_TYPE_MAPPING
from superset.bi_facts.constants import Record, FormulaMap, TypeMap
from superset.bi_facts.exceptions import ParserError

logger = logging.getLogger(__name__)


class BiFactFormulaParser:
    """Class for expanding formulas by resolving derived variables to base variables."""
    def __init__(self):
        self.type_map: Optional[TypeMap] = None

    @classmethod
    def expand_formula(
        cls, raw_formula: str, records: List[Record]
    ) -> sp.Expr:
        """
        Main method to expand a formula to base variables.

        Args:
            raw_formula: The raw formula string to expand
            records: List of dictionaries containing variable definitions

        Returns:
            Expanded sympy expression with all variables resolved to base variables
        """
        logger.debug("Expanding formula: %s", raw_formula[:50] + "..." if len(raw_formula) > 50 else raw_formula)
        logger.debug("Processing with %s records", len(records))
        
        cls.type_map = cls._build_type_map(records)
        formula_map = cls._build_formula_map(records)
        logger.debug("Built formula map with %s variables", len(formula_map))
        
        cls._validate_raw_formula(raw_formula)

        processed_formula = cls._preprocess_formula(raw_formula)
        
        expr = cls._parse_formula(processed_formula, formula_map)
        logger.debug("Formula parsed successfully")
        
        expanded = cls._expand_expression(expr, records, formula_map)
        logger.info("Formula expanded successfully")

        result = cls._postprocess_result(expanded, raw_formula)
        
        return result
    
    @classmethod
    def _validate_raw_formula(cls, raw_formula: str) -> None:
        """
        Validates the raw formula string.

        Args:
            raw_formula: The raw formula string to validate
        """
        if not raw_formula:
            raise ParserError("Raw formula is empty")
        if not raw_formula.strip():
            raise ParserError("Raw formula is empty")
    
    @classmethod
    def _preprocess_formula(cls, raw_formula: str) -> str:
        """
        Preprocesses the formula to handle logarithm functions correctly.
        
        Converts:
        - ln(x) to ln_func(x) (natural logarithm) - custom function
        - log(x) to log_func(x) (decimal logarithm) - custom function
        
        Args:
            raw_formula: The raw formula string to preprocess
            
        Returns:
            Preprocessed formula string
        """

        formula = re.sub(r'\bln\s*\(', 'ln_func(', raw_formula)

        def replace_log(match):
            content = match.group(1)
            return f'log_func({content})'

        formula = re.sub(r'\blog\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)', replace_log, formula)
        
        logger.debug("Preprocessed formula: %s -> %s", raw_formula, formula)
        return formula
    
    @classmethod
    def _postprocess_result(cls, result: sp.Expr, original_formula: str) -> sp.Expr:
        """
        Postprocesses the result to restore ln and log notation.
        
        Converts back:
        - log(x) to ln(x) if original had ln
        - log(x, 10) to log(x) if original had log
        
        Args:
            result: The parsed sympy expression
            original_formula: The original formula string to check for ln usage
            
        Returns:
            Postprocessed sympy expression
        """

        has_ln = bool(re.search(r'\bln\s*\(', original_formula))
        has_log = bool(re.search(r'\blog\s*\(', original_formula))
        
        result_str = str(result)

        result_str = re.sub(r'\bln_func\s*\(', 'ln(', result_str)

        if has_ln and has_log:
            result_str = re.sub(r'\blog_func\s*\(', 'log(', result_str)
        elif has_ln:
            result_str = re.sub(r'\blog_func\s*\(', 'ln(', result_str)
        elif has_log:
            result_str = re.sub(r'\blog_func\s*\(', 'log(', result_str)

        return result_str
    
    @classmethod
    def _build_formula_map(cls, records: List[Record]) -> FormulaMap:
        """
        Builds a mapping from ext_code to calc_rule_sql.

        Args:
            records: List of variable definition dictionaries

        Returns:
            Dictionary mapping ext_code to calc_rule_sql
        """
        return {r["ext_code"]: r["calc_rule_sql"] for r in records}

    @classmethod
    def _build_type_map(cls, records: List[Record]) -> TypeMap:
        """
        Builds a mapping from ext_code to fact_type.

        Args:
            records: List of variable definition dictionaries

        Returns:
            Dictionary mapping ext_code to fact_type
        """
        return {r["ext_code"]: r["fact_type"] for r in records}

    @classmethod
    def _parse_formula(cls, raw_formula: str, formula_map: FormulaMap) -> sp.Expr:
        """
        Parses the raw formula string into a sympy expression.

        Args:
            raw_formula: The formula string to parse
            formula_map: Dictionary mapping variable names to their definitions

        Returns:
            Parsed sympy expression
        """
        logger.debug("Parsing formula with %s variables", len(formula_map))
        try:
            local_dict = {k: sp.Symbol(k) for k in formula_map}

            class ln_func(sp.Function):
                """Natural logarithm function - matches JavaScript ln(x)"""
                pass
            
            class log_func(sp.Function):
                """Decimal logarithm function - matches JavaScript log(x)"""
                pass
            
            local_dict['ln_func'] = ln_func
            local_dict['log_func'] = log_func
            
            result = parse_expr(raw_formula, local_dict=local_dict)
            logger.debug("Formula parsed successfully")
            return result
        except SyntaxError as e:
            logger.error("Syntax error parsing formula: %s", e.msg)
            raise ParserError(f"Error parsing formula: {e.msg}")
        except TokenError as e:
            logger.error("Token error parsing formula: %s", e.args[0])
            raise ParserError(f"Error parsing formula: {e.args[0]}")

    @classmethod
    def _expand_expression(
        cls, expr: sp.Expr, records: List[Record], formula_map: FormulaMap, seen: Optional[Set[str]] = None
    ) -> sp.Expr:
        """
        Expands an expression by replacing all variables with their base equivalents.

        Args:
            expr: Sympy expression to expand
            records: List of variable definition dictionaries
            formula_map: Dictionary mapping variable names to their definitions
            seen: Set of already processed variables to detect cycles

        Returns:
            Expanded sympy expression
        """
        if seen is None:
            seen = set()
        
        return expr.xreplace({
            s: cls._expand_var(str(s), records, formula_map, seen)
            for s in expr.free_symbols
        })

    @classmethod
    def _expand_var(
        cls,
        var_name: str,
        records: List[Record],
        formula_map: FormulaMap,
        seen: Optional[Set[str]] = None,
    ) -> sp.Symbol:
        """
        Recursively expands a variable to its base variables.

        Args:
            var_name: Name of the variable to expand
            records: List of variable definition dictionaries
            formula_map: Dictionary mapping variable names to their definitions
            seen: Set of already processed variables to detect cycles

        Returns:
            Sympy symbol representing the expanded variable
        """
        if seen is None:
            seen = set()

        if cls._is_cyclic_dependency(var_name, seen):
            logger.warning("Cyclic dependency detected for variable: %s", var_name)
            return sp.Symbol(var_name)

        if cls._is_base_variable(var_name, records, formula_map):
            logger.debug("Variable '%s' is base variable", var_name)
            return sp.Symbol(var_name)

        logger.debug("Expanding derived variable: %s", var_name)
        seen.add(var_name)
        try:
            return cls._expand_derived_variable(var_name, records, formula_map, seen)
        finally:
            seen.discard(var_name)

    @classmethod
    def _is_cyclic_dependency(cls, var_name: str, seen: Set[str]) -> bool:
        """
        Checks for cyclic dependencies in variable expansion.

        Args:
            var_name: Name of the variable to check
            seen: Set of already processed variables

        Returns:
            True if cyclic dependency detected, False otherwise
        """
        return var_name in seen

    @classmethod
    def _is_base_variable(
        cls, var_name: str, records: List[Record], formula_map: FormulaMap
    ) -> bool:
        """
        Determines if a variable is a base variable.

        Args:
            var_name: Name of the variable to check
            records: List of variable definition dictionaries
            formula_map: Dictionary mapping variable names to their definitions

        Returns:
            True if the variable is base, False if derived
        """
        if var_name not in formula_map:
            return True

        type_map = cls.type_map if cls.type_map else cls._build_type_map(records)
        return type_map.get(var_name) == FACT_TYPE_MAPPING["BASIC"]

    @classmethod
    def _expand_derived_variable(
        cls, var_name: str, records: List[Record], formula_map: FormulaMap, seen: Optional[Set[str]] = None
    ) -> sp.Expr:
        """
        Expands a derived variable by processing its formula.

        Args:
            var_name: Name of the derived variable to expand
            records: List of variable definition dictionaries
            formula_map: Dictionary mapping variable names to their definitions
            seen: Set of already processed variables to detect cycles

        Returns:
            Expanded sympy expression
        """
        if seen is None:
            seen = set()
            
        expr = cls._parse_formula(formula_map[var_name], formula_map)
        expanded = cls._expand_expression(expr, records, formula_map, seen)
        return expanded