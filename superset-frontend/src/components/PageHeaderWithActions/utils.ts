import { t } from '@superset-ui/core';
import { Slice } from 'src/dashboard/types';
import { IDashboardFormData, SlicesById, StringRecord } from './types';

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

// тайпгард на object
function isStringRecord(val: unknown): val is StringRecord {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

// вынес функцию добавлению в сет, передавая ориг сет
function addCode(codes: Set<string>, value: unknown) {
  if (typeof value === 'string' && value.trim()) {
    codes.add(value);
  }
}

// добавление метрики в ориг сет
const addMetric = (metric: unknown, codes: Set<string>) => {
  if (typeof metric === 'string') {
    addCode(codes, metric);
    return;
  }

  if (!isStringRecord(metric)) {
    return;
  }

  ['label', 'metric_name', 'optionName'].forEach(field => {
    addCode(codes, metric[field]);
  });

  if (isStringRecord(metric.column)) {
    addCode(codes, metric.column.column_name);
  }
};

// добавление колонки
const addColumn = (column: unknown, codes: Set<string>) => {
  if (typeof column === 'string') {
    addCode(codes, column);
    return;
  }

  if (!isStringRecord(column)) {
    return;
  }

  addCode(codes, column.label);
  addCode(codes, column.column_name);
};

// тайпгард на форм дату
const getFormData = (slice: Slice): IDashboardFormData => {
  const formData = slice.form_data;
  return isStringRecord(formData) ? (formData as IDashboardFormData) : {};
};

// Извлекаем би факт идентификаторы с чартов из дашборда.
export const getDashboardBiFactCodes = (slices: SlicesById): Set<string> => {
  const codes = new Set<string>();

  Object.values(slices).forEach(slice => {
    const formData = getFormData(slice);

    ['metric', 'size'].forEach(field => {
      addMetric(formData[field as keyof IDashboardFormData], codes);
    });

    ['metrics', 'metrics_b'].forEach(field => {
      const metrics = formData[field as 'metrics' | 'metrics_b'];
      if (Array.isArray(metrics)) {
        metrics.forEach(metric => addMetric(metric, codes));
      }
    });

    ['columns', 'groupby', 'all_columns'].forEach(field => {
      const columns = formData[field as 'columns' | 'groupby' | 'all_columns'];
      if (Array.isArray(columns)) {
        columns.forEach(column => addColumn(column, codes));
      }
    });
  });

  return codes;
};
