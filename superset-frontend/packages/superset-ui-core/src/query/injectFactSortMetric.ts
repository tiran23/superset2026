import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { unwrapSortByFactColumn } from './sortByFactPlaceholder';

const generateMetric = (externalCode: ExternalCode) => ({
  aggregate: 'SUM',
  column: {
    advanced_data_type: null,
    certification_details: null,
    certified_by: null,
    column_name: externalCode.ext_code,
    description: null,
    expression: null,
    filterable: true,
    groupby: true,
    id: externalCode.id,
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
  label: externalCode.sdesc_ru || externalCode.ext_code,
  optionName: `metric_${externalCode.ext_code}`,
  sqlExpression: null,
  drop: true,
});

export const injectFactSortMetric = ({
  metrics,
  formData,
}: {
  metrics: any[] | undefined;
  formData: any;
}) => {
  if (!metrics) {
    return metrics;
  }
  const factSortMetric =
    formData.use_sort_by_fact && unwrapSortByFactColumn(formData.sort_by_fact);
  if (!factSortMetric) {
    return metrics;
  }

  const hasFactSortMetric = metrics
    ?.map(m => m.column?.column_name || m.optionName)
    .includes(factSortMetric);
  if (hasFactSortMetric) {
    return metrics;
  }

  const foundExtCode = formData.customizeOptions?.externalCodes.find(
    code => code.ext_code === factSortMetric,
  );
  if (!foundExtCode) {
    return metrics;
  }

  const formedMetric = generateMetric(foundExtCode);
  return [...metrics, formedMetric];
};
