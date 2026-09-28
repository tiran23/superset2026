import { U, U_CUR, V, V_COMP, V_CUR } from './baseFacts.mock';
import { resolveAllBiFacts } from './resolveFactDependencies';

const PU_TM = {
  aggr_mkt: 'Сумма переменных -> расчёт формулы',
  aggr_per: 'Сумма переменных -> расчёт формулы',
  aggr_prod: 'Сумма переменных -> расчёт формулы',
  calc_rule: 'Sales Value [100% Рынок] / Sales Units [100% Рынок]',
  calc_rule_ecode: 'V [100% Рынок] / U [100% Рынок]',
  calc_rule_ru: '',
  calc_rule_sql: 'V_CUR_TM / U_CUR_TM',
  calc_rule_sql_parsed: 'V_CUR_TM/U_CUR_TM',
  definition:
    'Средневзвешенная цена за упаковку продукта на 100% рынке. Например, продажи Бренда на 100% рынке на составили 1 млн рублей, в упаковках - 8 тысяч. Средняя цена за упаковку Бренда на 100% рынке = 1 000 000 / 8 000 = 125 руб/уп',
  ext_code: 'PU_TM',
  fact_type: 'Расчётный',
  id: 127,
  ldesc: 'Price per Unit on 100% Market',
  ldesc_ru: 'Средняя цена за упаковку на 100% рынке',
  sdesc: 'Price per Unit 100% Market',
  sdesc_ru: 'Цена за упаковку, 100% рынок',
  source_data_column: null,
};

const externalCodes = [PU_TM, V, U, V_CUR, U_CUR];

describe('resolveAllBiFacts - PU_TM по клиенту не должен попадать в конечный список в таблицу', () => {
  it('PU_TM запрошенный напрямую из с данных дашборда исключается черным списком', () => {
    const result = resolveAllBiFacts(new Set(['PU_TM']), externalCodes);
    expect(result.has('PU_TM')).toBe(false);
  });

  it('V_CUR / U_CUR (также есть в исключении остаются в списке', () => {
    const result = resolveAllBiFacts(new Set(['PU_TM']), externalCodes);
    expect(result.has('V_CUR')).toBe(true);
    expect(result.has('U_CUR')).toBe(true);
  });

  it('голые V и U исключаются (обычный кейс блэклиста)', () => {
    const result = resolveAllBiFacts(new Set(['V', 'U']), externalCodes);
    expect(result.has('V')).toBe(false);
    expect(result.has('U')).toBe(false);
  });
});

const V_CHG_ABS = {
  aggr_mkt: 'Сумма переменных -> расчёт формулы',
  aggr_per: 'Сумма переменных -> расчёт формулы',
  aggr_prod: 'Сумма переменных -> расчёт формулы',
  calc_rule: 'Sales Value - Sales Value [Период сравнения]',
  calc_rule_ecode: 'V - V [Период сравнения]',
  calc_rule_ru: '',
  calc_rule_sql: 'V_CUR - V_COMP',
  calc_rule_sql_parsed: '-V_COMP + V_CUR',
  definition:
    'Изменение продаж в деньгах, в рублях. Относительно заданного периода сравнения.',
  ext_code: 'V_CHG_ABS',
  fact_type: 'Расчётный',
  id: 12,
  ldesc: 'Sales Value Abs. Chg.',
  ldesc_ru: 'Абс. изменение продаж в деньгах',
  sdesc: 'Sales Value Abs. Chg.',
  sdesc_ru: 'Aбс. изм. продаж в руб.',
  source_data_column: null,
};

describe('клиент говорит - нет _CHG а должны быть', () => {
  it('какой то тест', () => {
    const result = resolveAllBiFacts(new Set(['V_CHG_ABS']), [
      V_CHG_ABS,
      V,
      V_CUR,
      V_COMP,
    ]);
    console.log(result);
    expect(result.has('V')).toBe(false);
    expect(result.has('U')).toBe(false);
  });
});
