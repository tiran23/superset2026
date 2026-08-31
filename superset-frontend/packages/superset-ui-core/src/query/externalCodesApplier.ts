/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * Минимально необходимая часть ExternalCode (полный тип живёт в приложении,
 * src/dashboard/reducers/customizeSlice). Пакет не должен импортировать код
 * приложения — обратный импорт создаёт цикл инициализации модулей.
 */
export type ExternalCodeLabel = {
  ext_code: string;
  sdesc_ru: string;
};

/**
 * Ключи `formData`, в которых находится объект/массив значений с `label`
 * (и которые могут потребовать подстановки названия факта).
 */
const FORM_DATA_LABEL_KEYS = [
  'x',
  'y',
  'size',
  'metric',
  'metrics',
  'metrics_b',
  'percent_metrics',
  'dotted_x_axis',
  'dotted_y_axis',
] as const;

/**
 * Заменяет текст в строке:
 * - если есть `(` и `)` и `replaceAll=false`, то заменяет содержимое внутри скобок
 * - если `replaceAll=true`, заменяет всю строку целиком
 */
function replaceTextInParentheses(
  text: string | undefined,
  replacement: string | undefined,
  options?: { replaceAll?: boolean },
): string | undefined {
  if (!text) {
    return replacement;
  }

  const openIdx = text.indexOf('(');
  const closeIdx = text.indexOf(')');

  if (openIdx !== -1 && closeIdx !== -1 && openIdx < closeIdx) {
    if (options?.replaceAll) {
      return replacement;
    }

    return text.slice(0, openIdx + 1) + replacement + text.slice(closeIdx);
  }

  return replacement;
}

export const externalCodesApplier = (
  formData: any,
  externalCodes: ExternalCodeLabel[],
) => {
  const externalCodeToLabel = new Map(
    externalCodes.map(code => [code.ext_code, code.sdesc_ru]),
  );

  // Поверхностная копия, чтобы не мутировать исходный объект напрямую.
  const nextFormData: Record<string, any> = { ...formData };

  FORM_DATA_LABEL_KEYS.forEach(key => {
    const currentValue = nextFormData[key];
    if (!currentValue) return;

    const replaceLabel = (label: string, columnName: string) => {
      const externalLabel = externalCodeToLabel.get(columnName);
      return replaceTextInParentheses(label, externalLabel ?? label, {
        replaceAll: true,
      });
    };

    if (Array.isArray(currentValue)) {
      nextFormData[key] = currentValue.map((item: any) => {
        const columnName = item?.column?.column_name;
        if (!columnName) return item;

        return {
          ...item,
          label: replaceLabel(item.label, columnName),
        };
      });
      return;
    }

    const columnName = currentValue?.column?.column_name;
    if (!columnName) return;

    nextFormData[key] = {
      ...currentValue,
      label: replaceLabel(currentValue.label, columnName),
    };
  });

  return nextFormData;
};
