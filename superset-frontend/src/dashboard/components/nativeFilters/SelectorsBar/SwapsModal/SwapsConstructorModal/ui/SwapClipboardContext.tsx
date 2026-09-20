import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { t } from '@superset-ui/core';
import { message } from 'antd';
import copyTextToClipboard from 'src/utils/copy';
import {
  cloneClipboardPayload,
  clipboardUnavailableMessage,
  parseSwapClipboard,
  readSystemClipboardText,
  serializeSwapClipboard,
  SwapClipboardPayload,
  SwapClipboardReadResult,
} from '../utils/swapClipboard';

interface SwapClipboardContextValue {
  payload: SwapClipboardPayload | null;
  copy: (payload: SwapClipboardPayload) => Promise<void>;
  read: () => Promise<SwapClipboardReadResult>;
}

const SwapClipboardContext = createContext<SwapClipboardContextValue | null>(
  null,
);

const getCopySuccessMessage = (payload: SwapClipboardPayload) => {
  if (payload.kind === 'group-item') {
    return t('Fact group copied to clipboard as JSON');
  }
  return payload.group
    ? t('Group swap option copied to clipboard as JSON')
    : t('Swap option copied to clipboard as JSON');
};

export const SwapClipboardProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const [payload, setPayload] = useState<SwapClipboardPayload | null>(null);
  const lastPayloadRef = useRef<SwapClipboardPayload | null>(null);

  const copy = useCallback(async (next: SwapClipboardPayload) => {
    const cloned = cloneClipboardPayload(next);
    lastPayloadRef.current = cloned;
    setPayload(cloned);
    try {
      await copyTextToClipboard(async () => serializeSwapClipboard(cloned));
      message.success(getCopySuccessMessage(cloned));
    } catch {
      message.error(clipboardUnavailableMessage());
    }
  }, []);

  const read = useCallback(async (): Promise<SwapClipboardReadResult> => {
    const clipboard = await readSystemClipboardText();
    if (!clipboard.ok) {
      return { status: 'unavailable' };
    }
    const parsed = parseSwapClipboard(clipboard.text || '');
    if (!parsed) {
      return { status: 'invalid' };
    }
    lastPayloadRef.current = parsed;
    setPayload(parsed);
    return { status: 'ok', payload: parsed };
  }, []);

  const value = useMemo(() => ({ payload, copy, read }), [payload, copy, read]);

  return (
    <SwapClipboardContext.Provider value={value}>
      {children}
    </SwapClipboardContext.Provider>
  );
};

export const useSwapClipboard = () => {
  const context = useContext(SwapClipboardContext);
  if (!context) {
    throw new Error(
      'useSwapClipboard must be used within SwapClipboardProvider',
    );
  }
  return context;
};
