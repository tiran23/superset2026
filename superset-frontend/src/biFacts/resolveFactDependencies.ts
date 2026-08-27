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

// враппер функции (для будущего резолва вложенных фактов
const BI_FACT_WRAPPER_FUNCTIONS = new Set([
  'SUM',
  'AVG',
  'MIN',
  'COUNT',
  'MAX',
  'COUNT_DISTINCT',
  'LM',
]);

// нормализуем все биай факты по пути
// убираем с них все возможные агрегатные функции или подобное
const normalizeDashboardBiFactCode = (biFactCode: string): string[] => {
  const trimmed = biFactCode.trim();

  const aggregateMatch = trimmed.match(BI_FACT_AGGREGATE_PATTERN);

  if (aggregateMatch) {
    return [aggregateMatch[2]];
  }

  if (BI_FACT_CODE_PATTERN.test(trimmed)) {
    return [trimmed];
  }

  return [];
};

// проходимся регуляркой
const tokenizeFormulaIdentifiers = (formula: string): string[] => {
  const matches = formula.match(BI_FACT_IDENTIFIER_PATTERN);
  return matches ?? [];
};

// нормализуем поле calc_rule
// убираем все префиксы и суффиксы всевозможные (будут добавляться скорее всего)
const normalizeCalcRuleToken = (
  token: string,
  knownCodes: Set<string>,
): string | null => {
  if (knownCodes.has(token)) {
    return token;
  }

  const suffixes = ['_cur', '_tp', '_pp', '_prev', 'cur', 'tp', 'pp', 'prev'];

  const normalizedToken = suffixes
    .map(suffix => {
      if (token.endsWith(suffix)) {
        return token.slice(0, -suffix.length);
      }
      return null;
    })
    .find(candidate => candidate && knownCodes.has(candidate));

  return normalizedToken || null;
};

// строим граф зависимости 1 раз
const buildBiFactDependencyGraph = (externalCodes: ExternalCode[]) => {
  const knownCodes = new Set(externalCodes.map(item => item.ext_code));
  const graph = new Map<string, Set<string>>();

  externalCodes.forEach(item => {
    const formula = item.calc_rule_ecode || '';

    const deps = new Set<string>();

    const tokenizedFormulaIdentifiers = tokenizeFormulaIdentifiers(formula);
    tokenizedFormulaIdentifiers.forEach(token => {
      const normalized = normalizeCalcRuleToken(token, knownCodes);

      if (normalized && normalized !== item.ext_code) {
        deps.add(normalized);
      }
    });

    graph.set(item.ext_code, deps);
  });

  return graph;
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

  // заполняем очередь
  dashboardBiFactCodes.forEach(rawCode => {
    const normalizedDashboardBiFactCode = normalizeDashboardBiFactCode(rawCode);
    normalizedDashboardBiFactCode.forEach(normalizedCode => {
      resultCodes.add(normalizedCode);

      if (knownCodes.has(normalizedCode)) {
        queue.push(normalizedCode);
      }
    });
  });

  let index = 0;

  // обходим граф по слоям, правило FIFO (первый зашел, первый вышел)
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

  return resultCodes;
};
