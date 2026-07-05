import { t } from '@superset-ui/core';

// дефолтный текст, который будет отображаться если нет сохранненого другого текста
export const DEFAULT_HELP_TEMPLATE_TEXT = `# GGG ${t(
  'Help Center',
)}\n\nинформация еще не добавлена, можете ее добавить через состояние редактирования дашборда`;

// javascript: splitting strings
const splitProtocol = (need: boolean) => {
  let protocol = 'java';
  if (need) protocol += 'script:';
  return protocol;
};
export const PROTOCOL = splitProtocol(true);

// максимально допустимая длина текста для md формата help text
export const MAX_MARKDOWN_LENGTH = 2500;

// TODO: доделать типо безопасно + добавить типы для полей
type Dict = Record<string, any>;

function isDict(val: unknown): val is Dict {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

const addMetric = (metric: unknown, codes: Set<string>) => {
  if (typeof metric === 'string') {
    if (metric) codes.add(metric);
  } else if (isDict(metric)) {
    const mFields = ['label', 'metric_name', 'optionName'];

    mFields.forEach(m => {
      if (m in metric && typeof metric[m] === 'string' && metric[m]) {
        codes.add(metric[m]);
      }
    });

    if (
      isDict(metric.column) &&
      typeof metric.column.column_name === 'string' &&
      metric.column.column_name
    ) {
      codes.add(metric.column.column_name);
    }
  }
};

// достаем би факты с дашборда по слайсам (чартам)
export const getDashBoardBiFacts = (slices: unknown): Set<string> => {
  const codes = new Set<string>();

  if (!isDict(slices)) {
    return codes;
  }

  const objOfSlices = Object.values(slices);

  objOfSlices.forEach((slice: unknown) => {
    if (!isDict(slice)) return;

    const formData = slice.formData || slice.form_data || {};
    if (!isDict(formData)) return;

    // траим по обычным типам
    ['metric', 'size'].forEach(field => {
      if (field in formData) {
        addMetric(formData[field], codes);
      }
    });

    // траим по массивам
    ['metrics', 'metrics_b'].forEach(field => {
      if (field in formData) {
        const metricsArray = formData[field];
        if (Array.isArray(metricsArray)) {
          metricsArray.forEach(metric => {
            addMetric(metric, codes);
          });
        }
      }
    });

    // траим по остальными полям
    const columnFields = ['columns', 'groupby', 'all_columns'];
    columnFields.forEach(field => {
      if (field in formData) {
        const columnsArray = formData[field];
        if (Array.isArray(columnsArray)) {
          columnsArray.forEach(column => {
            if (typeof column === 'string') {
              if (column) codes.add(column);
            } else if (isDict(column)) {
              const colName = column.label || column.column_name;
              if (typeof colName === 'string' && colName) {
                codes.add(colName);
              }
            }
          });
        }
      }
    });
  });

  return codes;
};
