// функция для добавления группирующих метрик в зависимости от настроек пользователя нужно для дашборда 6.4
export const injectMeric = ({
  metrics,
  formData,
}: {
  metrics: any[] | undefined;
  formData: any;
}) => {
  if (!metrics) {
    return metrics;
  }
  // если добавляем колонку с инфо то добавляем и факт для рассчета второго столбца
  const needAddInfoColumn = formData.add_info_column;

  // мэппинг для второго столбца
  const totalFactMapping = {
    PU_TP_TM: ['PU_IND_TM', 'PU_TM'],
    PE_TP_TM: ['PE_IND_TM', 'PE_TM'],
  };

  const groupEnabled = formData.selectors?.groupsEnabled;

  const groupMetric =
    formData.customizeOptions?.productGroupOptions?.externalCodeToGroup;

  const currentTotalMetric = formData.customizeOptions?.externalCodes.find(
    code =>
      code.ext_code ===
      (Object.entries(totalFactMapping).find(([key, value]) =>
        value.includes(groupMetric?.ext_code),
      )?.[0] || 'PU_TP_TM'),
  );

  const formedGroupMetric = {
    aggregate: 'SUM',
    column: {
      advanced_data_type: null,
      certification_details: null,
      certified_by: null,
      column_name: groupMetric?.ext_code,
      description: null,
      expression: null,
      filterable: true,
      groupby: true,
      id: Date.now(),
      is_certified: false,
      is_dttm: false,
      python_date_format: null,
      type: 'FLOAT64',
      type_generic: 0,
      verbose_name: null,
      warning_markdown: null,
    },
    datasourceWarning: false,
    expressionType: 'SIMPLE',
    hasCustomLabel: false,
    label: groupMetric?.sdesc_ru,
    optionName: `metric_${Date.now()}`,
    sqlExpression: null,
    drop: true,
  };

  const formedTotalMetric = {
    aggregate: 'SUM',
    column: {
      advanced_data_type: null,
      certification_details: null,
      certified_by: null,
      column_name: currentTotalMetric?.ext_code,
      description: null,
      expression: null,
      filterable: true,
      groupby: true,
      id: Date.now() + 1,
      is_certified: false,
      is_dttm: false,
      python_date_format: null,
      type: 'FLOAT64',
      type_generic: 0,
      verbose_name: null,
      warning_markdown: null,
    },
    datasourceWarning: false,
    expressionType: 'SIMPLE',
    hasCustomLabel: false,
    label: currentTotalMetric?.sdesc_ru,
    optionName: `metric_${Date.now()}_t`,
    sqlExpression: null,
    drop: true,
    group_total: true,
  };

  const needGroup =
    groupEnabled &&
    !metrics
      ?.map(m => m.column?.column_name || m)
      .includes(groupMetric.ext_code);
  // group metric part
  const needTotalMetric =
    groupEnabled &&
    needAddInfoColumn &&
    currentTotalMetric &&
    !metrics
      ?.map(m => m.column?.column_name || m.optionName)
      .includes(currentTotalMetric);

  const preResult = needGroup
    ? [
        ...(metrics || []).map(metric =>
          (metric.column?.column_name || metric.optionName) ===
          currentTotalMetric?.ext_code
            ? { ...metric, group_total: true }
            : metric,
        ),
        formedGroupMetric,
      ]
    : metrics;
  const result = needTotalMetric
    ? [...preResult, formedTotalMetric]
    : preResult;
  return result;
};
