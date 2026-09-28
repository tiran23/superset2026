// базовый V факт
export const V = {
  aggr_mkt: 'SUM',
  aggr_per: 'SUM',
  aggr_prod: 'SUM',
  calc_rule: 'Sales Value',
  calc_rule_ecode: 'V',
  calc_rule_ru: '',
  calc_rule_sql: 'V_CUR',
  calc_rule_sql_parsed: 'V_CUR',
  definition: 'Объём продаж, измеренный в рублях.',
  ext_code: 'V',
  fact_type: 'Базовый',
  id: 3,
  ldesc: 'Sales Value',
  ldesc_ru: 'Продажи в деньгах',
  sdesc: 'Value',
  sdesc_ru: 'Продажи, руб.',
  source_data_column: 'V',
};

// базовый факт U
export const U = {
  aggr_mkt: 'SUM',
  aggr_per: 'SUM',
  aggr_prod: 'SUM',
  calc_rule: 'Sales Units',
  calc_rule_ecode: 'U',
  calc_rule_ru: '',
  calc_rule_sql: 'U_CUR',
  calc_rule_sql_parsed: 'U_CUR',
  definition:
    'Объём продаж, измеренный в упаковках. Мультипаки, наборы или блоки сигарет считаются за 1 упаковку.',
  ext_code: 'U',
  fact_type: 'Базовый',
  id: 1,
  ldesc: 'Sales Units',
  ldesc_ru: 'Продажи в упаковках',
  sdesc: 'Units',
  sdesc_ru: 'Продажи в упаковках',
  source_data_column: 'U',
};

// базовый факт V_CUR
export const V_CUR = {
  aggr_mkt: 'SUM',
  aggr_per: 'SUM',
  aggr_prod: 'SUM',
  calc_rule: 'Sales Value [Период]',
  calc_rule_ecode: 'V [Период]',
  calc_rule_ru: '',
  calc_rule_sql: 'V_CUR',
  calc_rule_sql_parsed: 'V_CUR',
  definition: 'Объём продаж, измеренный в рублях.',
  ext_code: 'V_CUR',
  fact_type: 'Базовый',
  id: 118,
  ldesc: 'Sales Value',
  ldesc_ru: 'Продажи в деньгах',
  sdesc: 'Value',
  sdesc_ru: 'Продажи в деньгах',
  source_data_column: 'V',
};

// базовый факт U_CUR
export const U_CUR = {
  aggr_mkt: 'SUM',
  aggr_per: 'SUM',
  aggr_prod: 'SUM',
  calc_rule: 'Sales Units [Период]',
  calc_rule_ecode: 'U [Период]',
  calc_rule_ru: '',
  calc_rule_sql: 'U_CUR',
  calc_rule_sql_parsed: 'U_CUR',
  definition:
    'Объём продаж, измеренный в упаковках. Мультипаки, наборы или блоки сигарет считаются за 1 упаковку.',
  ext_code: 'U_CUR',
  fact_type: 'Базовый',
  id: 128,
  ldesc: 'Sales Units',
  ldesc_ru: 'Продажи в упаковках',
  sdesc: 'Units',
  sdesc_ru: 'Продажи в упаковках',
  source_data_column: 'U',
};

export const V_COMP = {
  aggr_mkt: 'SUM',
  aggr_per: 'SUM',
  aggr_prod: 'SUM',
  calc_rule: 'Sales Value [Период сравнения]',
  calc_rule_ecode: 'V [Период сравнения]',
  calc_rule_ru: '',
  calc_rule_sql: 'V_COMP',
  calc_rule_sql_parsed: 'V_COMP',
  definition:
    'Объём продаж, измеренный в рублях, за указанный период сравнения.',
  ext_code: 'V_COMP',
  fact_type: 'Базовый',
  id: 175,
  ldesc: 'Sales Value comp. per.',
  ldesc_ru: 'Продажи в деньгах, период сравнения',
  sdesc: 'Value comp. per.',
  sdesc_ru: 'Продажи в деньгах, период сравнения',
  source_data_column: null,
};
