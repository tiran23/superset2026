/**
 * Оптимизированные функции для вычисления математических выражений
 *
 * Основные оптимизации:
 * 1. Кэширование скомпилированных выражений (RPN форма) - избегаем повторного парсинга
 * 2. Кэширование регулярных выражений для замены переменных
 * 3. Кэширование нормализованных выражений (без функций)
 *
 * Для дальнейшей оптимизации можно рассмотреть использование библиотек:
 * - math.js (https://mathjs.org/) - более мощная библиотека с поддержкой единиц измерения
 * - expr-eval (https://github.com/silentmatt/expr-eval) - легковесная библиотека для парсинга выражений
 *
 * Преимущества библиотек:
 * - Более быстрый парсинг за счет оптимизированных алгоритмов
 * - Поддержка большего количества функций
 * - Лучшая обработка ошибок
 *
 * Недостатки:
 * - Увеличение размера бандла (~50-200KB)
 * - Дополнительная зависимость
 */

// Кэш для скомпилированных выражений (RPN форма)
const expressionCache = new Map<string, string[]>();
const MAX_CACHE_SIZE = 1000; // Ограничиваем размер кэша

// Кэш для регулярных выражений в substituteVariables
const regexCache = new Map<string, RegExp>();
const MAX_REGEX_CACHE_SIZE = 500;

// Helper function to evaluate a simple expression (no functions)
// Оптимизация: кэшируем скомпилированные выражения (RPN)
export function evaluateSimpleExpression(expr: string): number {
  // No need to handle unary minus here because all functions are already replaced
  // by numbers (positive or negative), so any minus sign is part of a negative number
  const processedExpr = expr.trim();

  // Оптимизация: проверяем кэш перед парсингом
  let rpnTokens = expressionCache.get(processedExpr);

  // Определяем операторы и их приоритеты вне блока для использования в evaluate
  const precedence: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const isOperator = (t: string) => t in precedence;

  if (!rpnTokens) {
    // Парсим выражение только если его нет в кэше
    // Выходной массив для RPN
    const output: string[] = [];
    // Очередь операторов
    const ops: string[] = [];

    // Tokenize - support scientific notation and negative numbers
    // Оптимизация: используем более эффективный алгоритм токенизации
    const tokens: string[] = [];
    let buffer = '';
    let inNumber = false;

    for (let i = 0; i < processedExpr.length; i += 1) {
      const ch = processedExpr[i];

      // Обработка чисел
      if (/[0-9.]/.test(ch)) {
        buffer += ch;
        inNumber = true;
        // Обработка научной нотации
      } else if (inNumber && ch.toLowerCase() === 'e') {
        buffer += ch;
        // Обработка следующего символа после 'e' должен быть цифрой или минус/плюс
        if (i + 1 < processedExpr.length) {
          i += 1;
          const nextCh = processedExpr[i];
          if (nextCh === '-' || nextCh === '+' || /[0-9]/.test(nextCh)) {
            buffer += nextCh;
            // Continue reading digits
            while (
              i + 1 < processedExpr.length &&
              /[0-9]/.test(processedExpr[i + 1])
            ) {
              i += 1;
              buffer += processedExpr[i];
            }
          } else {
            i -= 1; // backtrack
            inNumber = false;
            tokens.push(buffer);
            buffer = '';
          }
        }
      } else if (
        ch === '-' &&
        !inNumber &&
        (i === 0 || /[(*+/-]/.test(processedExpr[i - 1]))
      ) {
        // Обработка отрицательных чисел: минус в начале или после оператора/скобки
        buffer = '-';
        inNumber = true;
      } else {
        if (buffer) {
          tokens.push(buffer);
          buffer = '';
          inNumber = false;
        }
        // Обработка операторов и скобок
        if (/[+\-*/()]/.test(ch)) {
          tokens.push(ch);
          // Обработка пробелов
        } else if (/\s/.test(ch)) {
          // skip пробелы
        } else {
          // Обработка неверных токенов
          throw new Error(`Invalid token: ${ch}`);
        }
      }
    }
    if (buffer) tokens.push(buffer);

    // Алгоритм Шенья для преобразования в RPN
    tokens.forEach(token => {
      if (!Number.isNaN(Number(token))) {
        output.push(token);
      } else if (isOperator(token)) {
        while (
          ops.length &&
          isOperator(ops[ops.length - 1]) &&
          precedence[ops[ops.length - 1]] >= precedence[token]
        ) {
          output.push(ops.pop() as string);
        }
        ops.push(token);
      } else if (token === '(') {
        ops.push(token);
      } else if (token === ')') {
        while (ops.length && ops[ops.length - 1] !== '(') {
          output.push(ops.pop() as string);
        }
        if (!ops.length) throw new Error('Mismatched parentheses');
        ops.pop();
      } else {
        throw new Error(`Invalid token in expression: ${token}`);
      }
    });

    while (ops.length) {
      const op = ops.pop() as string;
      if (op === '(' || op === ')') throw new Error('Mismatched parentheses');
      output.push(op);
    }

    rpnTokens = output;

    // Сохраняем в кэш (с ограничением размера)
    if (expressionCache.size >= MAX_CACHE_SIZE) {
      // Удаляем самый старый элемент (FIFO)
      const firstKey = expressionCache.keys().next().value;
      expressionCache.delete(firstKey);
    }
    expressionCache.set(processedExpr, rpnTokens);
  }

  // Evaluate RPN (используем закэшированные токены)
  const stack: number[] = [];
  rpnTokens.forEach((t, idx) => {
    if (!Number.isNaN(Number(t))) {
      stack.push(Number(t));
    } else if (isOperator(t)) {
      const b = stack.pop();
      const a = stack.pop();
      if (a === undefined || b === undefined) {
        // console.error(
        //   `Malformed expression at token ${idx}: "${t}", stack:`,
        //   [...stack],
        //   'a:',
        //   a,
        //   'b:',
        //   b,
        // );
        throw new Error('Malformed expression');
      }
      let res: number;
      if (t === '+') res = a + b;
      else if (t === '-') res = a - b;
      else if (t === '*') res = a * b;
      else if (t === '/') {
        if (Math.abs(b) < 1e-15) {
          // console.error(
          //   `Division by zero or near-zero: a=${a}, b=${b}, stack=${JSON.stringify(
          //     stack,
          //   )}`,
          // );
          throw new Error('Division by zero');
        }
        res = a / b;
      } else {
        throw new Error('Unknown operator');
      }
      stack.push(res);
    } else {
      throw new Error('Invalid RPN token');
    }
  });
  if (stack.length !== 1) throw new Error('Malformed expression');
  const result = stack[0];
  // Normalize very small numbers close to zero to avoid floating point precision errors
  // This handles cases like -100 + 100*84175.92961743943/84175.92961743943 which should be 0
  if (Math.abs(result) < 1e-10) {
    return 0;
  }
  return result;
}

// Кэш для нормализованных выражений (без функций)
const normalizedExprCache = new Map<string, string>();
const MAX_NORMALIZED_CACHE_SIZE = 500;

export function evaluateMathExpression(expression: string): number {
  // Оптимизация: кэшируем нормализованные выражения
  let expr = normalizedExprCache.get(expression);
  if (!expr) {
    // Normalize supported function wrappers like SUM(x) -> (x)
    expr = expression.replace(/SUM\s*\(/gi, '(');

    // Сохраняем в кэш
    if (normalizedExprCache.size >= MAX_NORMALIZED_CACHE_SIZE) {
      const firstKey = normalizedExprCache.keys().next().value;
      normalizedExprCache.delete(firstKey);
    }
    normalizedExprCache.set(expression, expr);
  }

  // Extract and evaluate all function calls (log, ln)
  let processedExpr = expr;
  let hasMoreFunctions = true;

  while (hasMoreFunctions) {
    // Match log(expression) or ln(expression)
    const funcMatch = processedExpr.match(/(log|ln)\s*\(/);

    if (!funcMatch) {
      // No more functions, evaluate as simple expression
      hasMoreFunctions = false;
      return evaluateSimpleExpression(processedExpr);
    }

    const funcName = funcMatch[1];
    const startIdx = funcMatch.index!;
    const parenStartIdx = startIdx + funcMatch[0].length - 1;

    // Find matching closing parenthesis
    let depth = 1;
    let i = parenStartIdx + 1;
    let endIdx = -1;

    while (i < processedExpr.length && depth > 0) {
      if (processedExpr[i] === '(') depth += 1;
      if (processedExpr[i] === ')') depth -= 1;
      if (depth === 0) {
        endIdx = i;
        break;
      }
      i += 1;
    }

    if (endIdx === -1) {
      throw new Error('Mismatched parentheses in function call');
    }

    // Extract the argument
    const argument = processedExpr.substring(parenStartIdx + 1, endIdx);
    // Recursively evaluate the argument
    const argValue = evaluateMathExpression(argument);

    // Apply the function
    let result: number;
    if (funcName === 'log') {
      if (argValue <= 0) throw new Error('Logarithm of non-positive number');
      result = Math.log10(argValue);
    } else if (funcName === 'ln') {
      if (argValue <= 0) throw new Error('Logarithm of non-positive number');
      result = Math.log(argValue);
    } else {
      throw new Error(`Unknown function: ${funcName}`);
    }

    // Replace the function call with the result (use enough precision)
    // For small numbers, use enough decimal places to preserve precision
    let resultStr: string;
    if (Math.abs(result) < 1e-10 && result !== 0) {
      resultStr = result.toExponential(15);
    } else if (Math.abs(result) < 1 && result !== 0) {
      resultStr = result.toFixed(20);
    } else {
      resultStr = result.toString();
    }

    const before = processedExpr.substring(0, startIdx);
    const after = processedExpr.substring(endIdx + 1);
    processedExpr = before + resultStr + after;
  }

  return evaluateSimpleExpression(processedExpr);
}

// Кэш для escapeRegExp результатов
const escapeCache = new Map<string, string>();
const MAX_ESCAPE_CACHE_SIZE = 1000;

const escapeRegExp = (s: string): string => {
  let escaped = escapeCache.get(s);
  if (!escaped) {
    escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (escapeCache.size >= MAX_ESCAPE_CACHE_SIZE) {
      const firstKey = escapeCache.keys().next().value;
      escapeCache.delete(firstKey);
    }
    escapeCache.set(s, escaped);
  }
  return escaped;
};

export function substituteVariables(
  formula: string,
  variables: Record<string, number | string>,
): string {
  // Оптимизация: предварительно создаем регулярные выражения для всех ключей
  // Чтобы не заменить часть более длинного ключа (Ucur vs Ucur_tp),
  // сортируем по убыванию длины ключей.
  const keys = Object.keys(variables).sort((a, b) => b.length - a.length);

  // Оптимизация: создаем массив регулярных выражений один раз
  const regexes: Array<{ regex: RegExp; value: string }> = [];

  for (const key of keys) {
    const value = String(variables[key]);

    // Проверяем кэш регулярных выражений
    let regex = regexCache.get(key);
    if (!regex) {
      // Матчим ровно целый токен (не вокруг букв/цифр/подчёркиваний)
      regex = new RegExp(
        `(?<![A-Za-z0-9_])${escapeRegExp(key)}(?![A-Za-z0-9_])`,
        'g',
      );

      // Сохраняем в кэш
      if (regexCache.size >= MAX_REGEX_CACHE_SIZE) {
        const firstKey = regexCache.keys().next().value;
        regexCache.delete(firstKey);
      }
      regexCache.set(key, regex);
    }

    regexes.push({ regex, value });
  }

  // Применяем все замены за один проход
  let result = formula;
  for (const { regex, value } of regexes) {
    // Используем клонированное регулярное выражение для каждого вызова
    // (так как RegExp имеет состояние lastIndex)
    const clonedRegex = new RegExp(regex.source, regex.flags);
    result = result.replace(clonedRegex, value);
  }

  return result;
}
// function substituteAndEvaluate(
//   formula: string,
//   variables: Record<string, number | string>,
// ): number {
//   const substituted = substituteVariables(formula, variables);
//   return evaluateMathExpression(substituted);
// }
