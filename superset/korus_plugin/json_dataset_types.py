from dataclasses import dataclass, field
from typing import Optional

@dataclass
class PreAggConfig:
    # обязательные поля — без дефолтов, задаются при создании
    pre_agg_needed: bool
    prod_pre_agg_needed: bool
    per_pre_agg_needed: bool
    mkt_pre_agg_needed: bool
    
    # опциональные — заполняются по ходу, дефолт None или False
    has_selector_type: bool = False
    then_concat_parts_product: Optional[list] = None
    then_concat_parts_product_100: Optional[list] = None
    basic_prod_hier_table: Optional[str] = None
    basic_prod_hier_table_100: Optional[str] = None

@dataclass
class JsonQueryContext:
    new_json_flag: bool
    columns_data_names: list = field(default_factory=list) # новый пустой список для каждого инстанса класса
    base_fact_columns: list = field(default_factory=list)
    is_estimated_context: bool = False
    estimated_candidates: list = field(default_factory=list)
