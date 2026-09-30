import type { ExternalCode } from 'src/dashboard/reducers/customizeSlice';

// паттерны типа
// Sales_valume / Sales_value_100%*100
// V / U
// SUM(PU) / COUNT_DISTINCT(V)
// Ucur / Vcur * 100
const BI_FACT_IDENTIFIER_PATTERN = /[A-Za-z_][A-Za-z0-9_%]*/g;
const BI_FACT_CODE_PATTERN = /^[A-Za-z_][A-Za-z0-9_%]*$/;
const BI_FACT_AGGREGATE_PATTERN =
  /^(SUM|AVG|MIN|COUNT|MAX|COUNT_DISTINCT|LM)\s*\(\s*([A-Za-z_][A-Za-z0-9_%]*)\s*\)$/i;

// TODO: надо понять как не зная точно все суффиксы и рекурсивно обходить,
// скорее всего их много
const KNOWN_SUFFIXES = [
  '_TP',
  '_TM',
  '_COMP',
  '_TP_TM',
  '_TM_TP',
  '_TTM',
  '_TP_COMP',
  '_TM_COMP',
  '_COMP_TP',
  '_COMP_TM',
  'V_CHG',
];

// черный список суффиксов которые будут исключены из конечного списка фактов
const BLACKLIST_SUFFIXES = new Set([
  'V',
  'E',
  'U',
  'E2',
  'E3',
  'E4',
  'E5',
  'PU',
]);

// исключения из черного списка, которые будут дальше идти по алгоритму
const BLACKLIST_EXCEPTIONS = new Set([
  'V_CUR',
  'E_CUR',
  'U_CUR',
  'E2_CUR',
  'PU_CUR',
]);

//  функции для будущего резолва вложенных фактов
const BI_FACT_WRAPPER_FUNCTIONS = new Set([
  'SUM',
  'AVG',
  'MIN',
  'COUNT',
  'MAX',
  'COUNT_DISTINCT',
  'LM',
]);

// V_CUR_TP_TM -> V_CUR_TP -> V_CUR -> V
// V_CHG_ABS_TM -> V_CHG_ABS -> V_CHG -> V
const resolveKnownCode = (
  rawToken: string,
  knownCodes: Set<string>,
): string | null => {
  let current = rawToken;

  for (let i = 0; i < 10; i += 1) {
    if (knownCodes.has(current)) {
      return current;
    }

    const upper = current.toUpperCase();
    const matchedSuffix = KNOWN_SUFFIXES.find(suffix => upper.endsWith(suffix));

    if (!matchedSuffix) {
      return null;
    }

    current = current.slice(0, -matchedSuffix.length);
  }

  return null;
};

// нормализуем все факты по пути
// убираем с них все возможные агрегатные функции или подобное
// пытаемся зарезолвить итоговый токен к известному эксткоду
const normalizeDashboardBiFactCode = (
  biFactCode: string,
  knownCodes: Set<string>,
): string[] => {
  const trimmed = biFactCode.trim();

  const aggregateMatch = trimmed.match(BI_FACT_AGGREGATE_PATTERN);

  if (aggregateMatch) {
    const inner = aggregateMatch[2];
    return [resolveKnownCode(inner, knownCodes) ?? inner];
  }

  if (BI_FACT_CODE_PATTERN.test(trimmed)) {
    return [resolveKnownCode(trimmed, knownCodes) ?? trimmed];
  }

  return [];
};

// проходимся регуляркой
const tokenizeFormulaIdentifiers = (formula: string): string[] => {
  const matches = formula.match(BI_FACT_IDENTIFIER_PATTERN);
  return matches ?? [];
};

// строим граф зависимости 1 раз
// TODO: по mock.ts видно, что calc_rule_ecode не имеет суффиксов cur, tp, tm, comp
// там просто "V [100% Рынок]" и плюс еще какое-то описание на русском
// реально теперь возможно суффиксы есть в поле calc_rule_sql
// поэтому попробую парсить оба поля и объединю найденные зависимости
const buildBiFactDependencyGraph = (externalCodes: ExternalCode[]) => {
  const knownCodes = new Set(externalCodes.map(item => item.ext_code));
  const graph = new Map<string, Set<string>>();

  externalCodes.forEach(item => {
    const formulas = [
      item.calc_rule_ecode || '',
      item.calc_rule_sql_parsed || '',
    ];

    const deps = new Set<string>();

    formulas.forEach(formula => {
      const tokenizedFormulaIdentifiers = tokenizeFormulaIdentifiers(formula);
      tokenizedFormulaIdentifiers.forEach(token => {
        const normalized = resolveKnownCode(token, knownCodes);

        if (normalized && normalized !== item.ext_code) {
          deps.add(normalized);
        }
      });
    });

    graph.set(item.ext_code, deps);
  });

  return graph;
};

export const canonicalizeBiFactCode = (code: string): string => {
  const upper = code.toUpperCase();

  const basesByLengthDesc = Array.from(BLACKLIST_SUFFIXES).sort(
    (a, b) => b.length - a.length,
  );

  for (let i = 0; i < basesByLengthDesc.length; i += 1) {
    const base = basesByLengthDesc[i];
    const legacyPrefix = `${base}CUR`;
    if (upper.startsWith(legacyPrefix) && code[base.length] !== '_')
      return `${base}_CUR${upper.slice(legacyPrefix.length)}`;
  }

  return upper;
};

// fix: теперь код факта приравнивается к блэклисту через распознание
// KNOWN_SUFFIXES, а не через произвольное совпадение первых символов
// DO: переиспользована логика с resolveKnownCode
const isBlackListedBiFactCode = (code: string): boolean => {
  const canonicalizedCode = canonicalizeBiFactCode(code);
  if (BLACKLIST_EXCEPTIONS.has(canonicalizedCode)) return false;
  if (BLACKLIST_SUFFIXES.has(canonicalizedCode)) return true;

  let currentCode = canonicalizedCode;

  for (let i = 0; i < 10; i += 1) {
    const upperCode = currentCode.toUpperCase();
    const matchedSuffix = KNOWN_SUFFIXES.find(suffix =>
      upperCode.endsWith(suffix),
    );

    if (!matchedSuffix) return false;

    currentCode = currentCode.slice(0, -matchedSuffix.length);

    if (
      BLACKLIST_EXCEPTIONS.has(currentCode) ||
      BLACKLIST_SUFFIXES.has(currentCode)
    )
      return true;
  }

  return false;
};

// резолвим все биай факты
// собираем детские факты от родительских calc_rule правил
export const resolveAllBiFacts = (
  dashboardBiFactCodes: Set<string>,
  externalCodes: ExternalCode[],
) => {
  const resultCodes = new Set<string>();
  const queue: string[] = [];

  const knownCodes = new Set(externalCodes.map(item => item.ext_code));
  // заранее построим граф, чтобы не бегать для каждого правила по всем externalCodes
  const graph = buildBiFactDependencyGraph(externalCodes);

  // для заказчика: понять что не удалось зарезолвить
  // todo: заказчик должен скинуть скрин варнов в консоли для дальнейшей аналитики
  const unresolvedCodes = new Set<string>();

  // логи по проблеме с TP/TM
  const logs: Array<{
    raw: string;
    normalized: string[];
  }> = [];

  // заполняем очередь
  dashboardBiFactCodes.forEach(rawCode => {
    const normalizedDashboardBiFactCode = normalizeDashboardBiFactCode(
      rawCode,
      knownCodes,
    );

    logs.push({
      raw: rawCode,
      normalized: normalizedDashboardBiFactCode,
    });

    normalizedDashboardBiFactCode.forEach(normalizedCode => {
      resultCodes.add(normalizedCode);

      if (knownCodes.has(normalizedCode)) {
        queue.push(normalizedCode);
      } else {
        unresolvedCodes.add(rawCode);
      }
    });
  });

  const TP_TM_REGULAR = /_TP|_TM/i;

  const tpAndTmRaws = logs.filter(entry => TP_TM_REGULAR.test(entry.raw));
  if (tpAndTmRaws.length > 0)
    console.warn(
      '[resolveAllBiFacts][DEBUG] сырые коды с дашборда, в которых есть TP/TM:',
      tpAndTmRaws,
    );

  if (unresolvedCodes.size > 0) {
    console.warn(
      'resolveAllBiFacts module не удалось зарезолвить bi_fact коды:',
      Array.from(unresolvedCodes),
    );
  }

  let index = 0;

  // обходим граф по слоям
  while (index < queue.length) {
    const currentCode = queue[index];
    index += 1;

    const dependencies = graph.get(currentCode);

    if (!dependencies) {
      continue;
    }

    dependencies.forEach(dependencyCode => {
      if (!resultCodes.has(dependencyCode)) {
        resultCodes.add(dependencyCode);
        queue.push(dependencyCode);
      }
    });
  }

  const tpAndTmCodes = Array.from(resultCodes).filter(code =>
    TP_TM_REGULAR.test(code),
  );
  if (tpAndTmCodes.length > 0)
    console.warn(
      '[resolveAllBiFacts][DEBUG] TP/TM коды перед фильтрацией от черного списка:',
      tpAndTmCodes.map(code => ({
        code,
        blacklisted: isBlackListedBiFactCode(code),
      })),
    );

  return new Set(
    Array.from(resultCodes).filter(code => !isBlackListedBiFactCode(code)),
  );
};
