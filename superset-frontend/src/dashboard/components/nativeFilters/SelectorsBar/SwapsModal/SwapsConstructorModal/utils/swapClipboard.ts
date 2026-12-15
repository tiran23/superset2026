import { t } from '@superset-ui/core';
import { message } from 'antd';
import {
  FactColumn,
  FactGroup,
  SwapData,
} from 'src/dashboard/features/facts/types';

export type DatasourceColumnOption = {
  label: string;
  value: string;
};

export type SingleOptionPayload = {
  kind: 'option';
  group: false;
  name: string;
  swapValues: FactColumn[];
};

export type GroupOptionPayload = {
  kind: 'option';
  group: true;
  name: string;
  defaultGroup: FactGroup;
  swapValues: FactGroup[];
};

export type GroupItemPayload = {
  kind: 'group-item';
  group: FactGroup;
};

export type SwapClipboardPayload =
  | SingleOptionPayload
  | GroupOptionPayload
  | GroupItemPayload;

export type PasteSuccess<T> = {
  ok: true;
  value: T;
  skipped: string[];
};

export type PasteFailure = {
  ok: false;
  error: string;
};

export type PasteResult<T> = PasteSuccess<T> | PasteFailure;

export const isFactGroup = (
  value: FactColumn | FactGroup | undefined,
): value is FactGroup =>
  Boolean(value && typeof value === 'object' && 'swapCols' in value);

export const cloneClipboardPayload = (
  payload: SwapClipboardPayload,
): SwapClipboardPayload => JSON.parse(JSON.stringify(payload));

export const SWAP_CLIPBOARD_TYPE = 'superset-fact-swap';
export const SWAP_CLIPBOARD_VERSION = 1;

type SwapClipboardEnvelope = {
  type: typeof SWAP_CLIPBOARD_TYPE;
  version: number;
  payload: SwapClipboardPayload;
};

export const serializeSwapClipboard = (payload: SwapClipboardPayload): string =>
  JSON.stringify({
    type: SWAP_CLIPBOARD_TYPE,
    version: SWAP_CLIPBOARD_VERSION,
    payload,
  } as SwapClipboardEnvelope);

// Cross-tab fallback via localStorage — temporarily disabled.
// Browser clipboard permissions should be used instead.
// export const SWAP_CLIPBOARD_STORAGE_KEY = 'superset-fact-swap-clipboard';
//
// export const writeSharedSwapClipboard = (
//   payload: SwapClipboardPayload,
// ): string => {
//   const text = serializeSwapClipboard(payload);
//   try {
//     window.localStorage.setItem(SWAP_CLIPBOARD_STORAGE_KEY, text);
//   } catch {
//     // private mode / quota
//   }
//   return text;
// };

const isFactGroupShape = (value: unknown): value is FactGroup =>
  Boolean(
    value &&
      typeof value === 'object' &&
      Array.isArray((value as FactGroup).swapCols),
  );

const isGroupFlag = (value: unknown): boolean | undefined => {
  if (value === true || value === 1 || value === 'true') {
    return true;
  }
  if (value === false || value === 0 || value === 'false') {
    return false;
  }
  return undefined;
};

type LooseClipboardJson = {
  kind?: string;
  group?: unknown;
  name?: string;
  swapValues?: unknown;
  defaultGroup?: unknown;
};

export const isSwapClipboardPayload = (
  value: unknown,
): value is SwapClipboardPayload => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const item = value as LooseClipboardJson;
  const kind =
    typeof item.kind === 'string' ? item.kind.toLowerCase() : item.kind;
  if (kind === 'group-item') {
    return isFactGroupShape(item.group);
  }
  if (
    kind === 'option' ||
    (typeof item.name === 'string' && Array.isArray(item.swapValues))
  ) {
    return Array.isArray(item.swapValues);
  }
  return false;
};

const coerceClipboardPayload = (
  value: unknown,
): SwapClipboardPayload | null => {
  if (!isSwapClipboardPayload(value)) {
    return null;
  }
  const item = value as LooseClipboardJson;
  const kind =
    typeof item.kind === 'string' ? item.kind.toLowerCase() : item.kind;
  if (kind === 'group-item') {
    return {
      kind: 'group-item',
      group: item.group as FactGroup,
    };
  }
  if (isGroupFlag(item.group) === true) {
    return {
      kind: 'option',
      group: true,
      name: item.name || '',
      defaultGroup: isFactGroupShape(item.defaultGroup)
        ? item.defaultGroup
        : { id: '', groupName: '', swapCols: [] },
      swapValues: (item.swapValues as FactGroup[]) || [],
    };
  }
  return {
    kind: 'option',
    group: false,
    name: item.name || '',
    swapValues: (item.swapValues as FactColumn[]) || [],
  };
};

const unquoteExcelValue = (text: string): string => {
  const trimmed = text.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  return trimmed;
};

const getParseCandidates = (text: string): string[] => {
  const normalized = text.replace(/^\uFEFF/, '').trim();
  const candidates = [normalized];
  const unquoted = unquoteExcelValue(normalized);
  if (unquoted !== normalized) {
    candidates.push(unquoted);
  }
  [normalized, unquoted].forEach(value => {
    const start = value.indexOf('{');
    const end = value.lastIndexOf('}');
    if (start >= 0 && end > start) {
      candidates.push(value.slice(start, end + 1));
    }
  });
  return [...new Set(candidates.filter(Boolean))];
};

const parseJsonCandidate = (candidate: string): unknown => {
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
};

const payloadFromParsedJson = (
  parsed: unknown,
): SwapClipboardPayload | null => {
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }
  const envelope = parsed as { type?: string; payload?: unknown };
  if (envelope.type === SWAP_CLIPBOARD_TYPE) {
    const fromEnvelope = coerceClipboardPayload(envelope.payload);
    if (fromEnvelope) {
      return fromEnvelope;
    }
  }
  return coerceClipboardPayload(parsed);
};

export const parseSwapClipboard = (
  text: string,
): SwapClipboardPayload | null => {
  if (!text || typeof text !== 'string') {
    return null;
  }

  return (
    getParseCandidates(text)
      .map(parseJsonCandidate)
      .map(payloadFromParsedJson)
      .find(Boolean) || null
  );
};

// export const readSharedSwapClipboard = (): SwapClipboardPayload | null => {
//   try {
//     return parseSwapClipboard(
//       window.localStorage.getItem(SWAP_CLIPBOARD_STORAGE_KEY) || '',
//     );
//   } catch {
//     return null;
//   }
// };

export type SwapClipboardReadResult =
  | { status: 'ok'; payload: SwapClipboardPayload }
  | { status: 'unavailable' }
  | { status: 'invalid' };

export const clipboardUnavailableMessage = () =>
  t(
    'Clipboard is unavailable. Allow clipboard access in the browser site settings or change clipboard policies, then try again.',
  );

export const readSystemClipboardText = async (): Promise<{
  ok: boolean;
  text: string | null;
}> => {
  try {
    if (navigator.clipboard?.readText) {
      return { ok: true, text: await navigator.clipboard.readText() };
    }
  } catch {
    return { ok: false, text: null };
  }
  return { ok: false, text: null };
};

const uniqueSkipped = (skipped: string[]) => [
  ...new Set(skipped.filter(Boolean)),
];

export const getAllowedColumns = (
  datasourceColumns: DatasourceColumnOption[],
): Set<string> => new Set(datasourceColumns.map(column => column.value));

const remapColumn = (column: FactColumn, sliceId: number): FactColumn => ({
  id: `${column.columnName}-${sliceId}`,
  columnName: column.columnName,
  columnType: column.columnType || 'column',
});

export const filterFactColumns = (
  columns: FactColumn[],
  allowed: Set<string>,
  sliceId: number,
  exclude?: string,
): { kept: FactColumn[]; skipped: string[] } => {
  const skipped: string[] = [];
  const kept: FactColumn[] = [];
  const seen = new Set<string>();

  columns.forEach(column => {
    if (!column?.columnName) {
      return;
    }
    if (exclude && column.columnName === exclude) {
      skipped.push(column.columnName);
      return;
    }
    if (!allowed.has(column.columnName)) {
      skipped.push(column.columnName);
      return;
    }
    if (seen.has(column.columnName)) {
      return;
    }
    seen.add(column.columnName);
    kept.push(remapColumn(column, sliceId));
  });

  return { kept, skipped: uniqueSkipped(skipped) };
};

const remapGroup = (
  group: FactGroup,
  swapCols: FactColumn[],
  sliceId: number,
  key: string,
): FactGroup => ({
  id: `${Date.now()}-${sliceId}-${key}`,
  groupName: group.groupName || '',
  swapCols,
});

export const filterGroup = (
  group: FactGroup,
  allowed: Set<string>,
  sliceId: number,
  key = 'group',
): { group: FactGroup | null; skipped: string[] } => {
  const { kept, skipped } = filterFactColumns(
    group.swapCols || [],
    allowed,
    sliceId,
  );
  if (!kept.length) {
    return { group: null, skipped };
  }
  return { group: remapGroup(group, kept, sliceId, key), skipped };
};

export const buildOptionPayload = (swap: SwapData): SwapClipboardPayload => {
  if (swap.group) {
    return {
      kind: 'option',
      group: true,
      name: swap.name,
      defaultGroup: isFactGroup(swap.defaultValue)
        ? swap.defaultValue
        : {
            id: swap.defaultValue.id,
            groupName: '',
            swapCols: [],
          },
      swapValues: (swap.swapValues as FactGroup[]) || [],
    };
  }
  return {
    kind: 'option',
    group: false,
    name: swap.name,
    swapValues: (swap.swapValues as FactColumn[]) || [],
  };
};

export const pasteSingleOption = (
  payload: SwapClipboardPayload,
  allowed: Set<string>,
  sliceId: number,
  defaultColumnName?: string,
): PasteResult<{ name: string; swapValues: FactColumn[] }> => {
  if (payload.kind === 'group-item' || payload.group) {
    return {
      ok: false,
      error: t('Cannot paste a group option into a single option'),
    };
  }

  const { kept, skipped } = filterFactColumns(
    payload.swapValues,
    allowed,
    sliceId,
    defaultColumnName,
  );
  if (!kept.length && payload.swapValues.length) {
    return {
      ok: false,
      error: t('No matching facts in this chart dataset'),
    };
  }

  return {
    ok: true,
    value: { name: payload.name, swapValues: kept },
    skipped,
  };
};

export const pasteGroupOption = (
  payload: SwapClipboardPayload,
  allowed: Set<string>,
  sliceId: number,
): PasteResult<{
  name: string;
  defaultGroup: FactGroup | null;
  swapValues: FactGroup[];
}> => {
  if (payload.kind === 'group-item') {
    return {
      ok: false,
      error: t('Cannot paste a group item as a full option'),
    };
  }
  if (!payload.group) {
    return {
      ok: false,
      error: t('Cannot paste a single option into a group option'),
    };
  }

  const defaultResult = filterGroup(
    payload.defaultGroup,
    allowed,
    sliceId,
    'default',
  );
  const skipped = [...defaultResult.skipped];
  const swapValues: FactGroup[] = [];

  payload.swapValues.forEach((group, index) => {
    const result = filterGroup(group, allowed, sliceId, `value-${index}`);
    skipped.push(...result.skipped);
    if (result.group) {
      swapValues.push(result.group);
    }
  });

  if (!defaultResult.group && !swapValues.length) {
    return {
      ok: false,
      error: t('No matching facts in this chart dataset'),
    };
  }

  return {
    ok: true,
    value: {
      name: payload.name,
      defaultGroup: defaultResult.group,
      swapValues,
    },
    skipped: uniqueSkipped(skipped),
  };
};

export const pasteGroupItem = (
  payload: SwapClipboardPayload,
  allowed: Set<string>,
  sliceId: number,
  existingId?: string,
): PasteResult<FactGroup> => {
  if (payload.kind !== 'group-item') {
    if (payload.kind === 'option' && !payload.group) {
      return {
        ok: false,
        error: t('Cannot paste a single option into a group option'),
      };
    }
    return {
      ok: false,
      error: t('Cannot paste a full option into a group item'),
    };
  }

  const { group, skipped } = filterGroup(
    payload.group,
    allowed,
    sliceId,
    'item',
  );
  if (!group) {
    return {
      ok: false,
      error: t('No matching facts in this chart dataset'),
    };
  }

  return {
    ok: true,
    value: existingId ? { ...group, id: existingId } : group,
    skipped,
  };
};

export const resolveClipboardRead = (
  result: SwapClipboardReadResult,
): SwapClipboardPayload | null => {
  if (result.status === 'ok') {
    return result.payload;
  }
  if (result.status === 'unavailable') {
    message.error(clipboardUnavailableMessage());
    return null;
  }
  message.warning(
    t(
      'Clipboard does not contain a swap option JSON. Copy an option first or paste valid JSON.',
    ),
  );
  return null;
};

export const notifyPasteResult = (skipped: string[]) => {
  if (skipped.length) {
    message.warning(
      `${t(
        'Some facts are missing in this chart dataset and were skipped',
      )}: ${skipped.join(', ')}`,
    );
    return;
  }
  message.success(t('Pasted successfully'));
};
