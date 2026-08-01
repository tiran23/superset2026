import type { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { t } from '@superset-ui/core';
import { resolveAllBiFacts } from './resolveFactDependencies';

const createExternalCode = (
  extCode: string,
  calcRuleSqlParsed = extCode,
  calcRule: string | null = null,
  factType = 'Базовый',
): ExternalCode => ({
  ext_code: extCode,
  id: extCode.length,
  sdesc: `${extCode} short description`,
  ldesc: `${extCode} long description`,
  sdesc_ru: `${extCode} короткое описание`,
  ldesc_ru: `${extCode} длинное описание`,
  calc_rule: calcRule,
  calc_rule_ecode: calcRule,
  calc_rule_ru: t(`${calcRule}`),
  calc_rule_sql: calcRuleSqlParsed,
  calc_rule_sql_parsed: calcRuleSqlParsed,
  definition: `${extCode} definition`,
  fact_type: factType,
  source_data_column: extCode || null,
});

const resolveCodesInOrder = (
  dashboardBiFactCodes: string[],
  externalCodes: ExternalCode[],
) =>
  Array.from(resolveAllBiFacts(new Set(dashboardBiFactCodes), externalCodes));

const resolveCodes = (
  dashboardBiFactCodes: string[],
  externalCodes: ExternalCode[],
) => resolveCodesInOrder(dashboardBiFactCodes, externalCodes).sort();

describe('resolveAllBiFacts', () => {
  it('Нормализует агрегирующие функции с дашборда и распаршиваем прямых ребенков из calc_rule', () => {
    const externalCodes = [
      createExternalCode('U'),
      createExternalCode('V'),
      createExternalCode('PU', 'V / U'),
    ];

    expect(resolveCodes(['MAX(PU)'], externalCodes)).toEqual(['PU', 'U', 'V']);
  });

  it('Сохраняет порядок: сначала факты с дашборда, потом дочерние факты из BFS', () => {
    const externalCodes = [
      createExternalCode('U'),
      createExternalCode('V'),
      createExternalCode('Sales', 'V / U'),
      createExternalCode('sales_valume'),
      createExternalCode('sales_value_100%'),
      createExternalCode('Share', 'sales_valume / sales_value_100%*100'),
    ];

    expect(resolveCodesInOrder(['Sales', 'Share'], externalCodes)).toEqual([
      'Sales',
      'Share',
      'V',
      'U',
      'sales_valume',
      'sales_value_100%',
    ]);
  });

  it('Рекурсивно распаршивает ребенков транзитом', () => {
    const externalCodes = [
      createExternalCode('U'),
      createExternalCode('V'),
      createExternalCode('E'),
      createExternalCode('PU', 'V / U'),
      createExternalCode('COMPLEX_FACT', 'PU / E'),
    ];

    expect(resolveCodes(['COMPLEX_FACT'], externalCodes)).toEqual([
      'COMPLEX_FACT',
      'E',
      'PU',
      'U',
      'V',
    ]);
  });

  it('Приводит к нормальному виду известные суффиксы периода в токенах формул', () => {
    const externalCodes = [
      createExternalCode('U'),
      createExternalCode('MS_U', 'Ucur / Ucur_tp * 100'),
    ];

    expect(resolveCodes(['MS_U'], externalCodes)).toEqual(['MS_U', 'U']);
  });

  it('Сопоставляет полные айди формул вместо подстрок', () => {
    const externalCodes = [
      createExternalCode('U'),
      createExternalCode('V'),
      createExternalCode('VALUE'),
      createExternalCode('FACT', 'VALUE / U'),
    ];

    expect(resolveCodes(['FACT'], externalCodes)).toEqual([
      'FACT',
      'U',
      'VALUE',
    ]);
  });

  it('Резолвит bi facts, которые содержат знак процента', () => {
    const externalCodes = [
      createExternalCode('sales_valume'),
      createExternalCode('sales_value_100%'),
      createExternalCode('Sales', 'sales_valume / sales_value_100%*100'),
    ];

    expect(resolveCodes(['Sales'], externalCodes)).toEqual([
      'Sales',
      'sales_valume',
      'sales_value_100%',
    ]);
  });

  it('Поддерживает агрегирующие функции с использованием bi facts, содержащих знак процента', () => {
    const externalCodes = [createExternalCode('sales_value_100%')];

    expect(resolveCodes(['SUM(sales_value_100%)'], externalCodes)).toEqual([
      'sales_value_100%',
    ]);
  });

  it('Использует calc_rule, если другие поля типа calc_rule не подошли', () => {
    const externalCodes = [
      createExternalCode('U'),
      createExternalCode('V'),
      createExternalCode('PU', '', 'V / U'),
    ];

    expect(resolveCodes(['PU'], externalCodes)).toEqual(['PU', 'U', 'V']);
  });

  it('Не зацикливается бесконечно, если формулы содержат циклические ссылки', () => {
    const externalCodes = [
      createExternalCode('A', 'B'),
      createExternalCode('B', 'A'),
    ];

    expect(resolveCodes(['A'], externalCodes)).toEqual(['A', 'B']);
  });

  it('Сохраняет нормализованные факты дашборда, даже если они отсутствуют в externalCodes', () => {
    expect(
      resolveCodes(['SUM(hier_num)', 'metric_1mpve9xlikh_4j7h7vz97ck'], []),
    ).toEqual(['hier_num', 'metric_1mpve9xlikh_4j7h7vz97ck']);
  });
});
