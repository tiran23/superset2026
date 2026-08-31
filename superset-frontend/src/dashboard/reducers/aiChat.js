import {
  TOGGLE_AI_CHAT,
  SET_AI_CHAT_WIDTH,
  ADD_AI_CHAT_MESSAGE,
  SET_AI_CHAT_LOADING,
  CLEAR_AI_CHAT,
  START_AI_CHAT_STREAM,
  ADD_AI_CHAT_STAGE,
  ADD_AI_CHAT_TOOL,
  APPEND_AI_CHAT_TOKEN,
  FINISH_AI_CHAT_STREAM,
  ABORT_AI_CHAT_STREAM,
  FAIL_AI_CHAT,
  RESTORE_AI_CHAT,
} from '../actions/aiChat';

export const DEFAULT_AI_CHAT_WIDTH = 400;

const initialState = {
  open: false,
  loading: false,
  messages: [],
  width: DEFAULT_AI_CHAT_WIDTH,
};

// иммутабельно обновляет последнее сообщение
function updateLast(messages, updater) {
  if (messages.length === 0) {
    return messages;
  }
  const last = messages[messages.length - 1];
  return [...messages.slice(0, -1), updater(last)];
}

export default function aiChatReducer(state = initialState, action) {
  switch (action.type) {
    case TOGGLE_AI_CHAT:
      return {
        ...state,
        open: action.open === undefined ? !state.open : action.open,
      };
    case SET_AI_CHAT_WIDTH:
      return { ...state, width: action.width };
    case ADD_AI_CHAT_MESSAGE:
      return { ...state, messages: [...state.messages, action.message] };
    case SET_AI_CHAT_LOADING:
      return { ...state, loading: action.loading };

    case START_AI_CHAT_STREAM:
      return {
        ...state,
        loading: true,
        messages: [
          ...state.messages,
          {
            role: 'assistant',
            content: '',
            references: [],
            thinking: [],
            streaming: true,
            ts: Date.now(),
          },
        ],
      };
    case ADD_AI_CHAT_STAGE:
      return {
        ...state,
        messages: updateLast(state.messages, m => ({
          ...m,
          thinking: [
            ...(m.thinking || []),
            { kind: 'stage', stage: action.stage.stage, label: action.stage.label },
          ],
        })),
      };
    case ADD_AI_CHAT_TOOL:
      return {
        ...state,
        messages: updateLast(state.messages, m => ({
          ...m,
          thinking: [...(m.thinking || []), { kind: 'tool', name: action.name }],
        })),
      };
    case APPEND_AI_CHAT_TOKEN:
      return {
        ...state,
        messages: updateLast(state.messages, m => ({
          ...m,
          content: (m.content || '') + action.text,
        })),
      };
    case FINISH_AI_CHAT_STREAM:
      return {
        ...state,
        loading: false,
        messages: updateLast(state.messages, m => ({
          ...m,
          streaming: false,
          content: action.payload?.reply || m.content,
          references: action.payload?.references || m.references || [],
          suggestions: action.payload?.suggestions || m.suggestions || [],
        })),
      };
    case ABORT_AI_CHAT_STREAM:
      // убираем пустую стрим-заглушку (например, перед REST-фолбэком)
      if (
        state.messages.length &&
        state.messages[state.messages.length - 1].streaming
      ) {
        return { ...state, messages: state.messages.slice(0, -1) };
      }
      return state;

    case FAIL_AI_CHAT: {
      // ошибка живёт в пузыре ассистента: там же кнопка повтора с исходным
      // вопросом, поэтому её не приходится перенабирать
      const failed = {
        error: true,
        retryText: action.question,
        streaming: false,
      };
      const last = state.messages[state.messages.length - 1];
      if (last && last.streaming) {
        return {
          ...state,
          loading: false,
          messages: updateLast(state.messages, m => ({ ...m, ...failed })),
        };
      }
      return {
        ...state,
        loading: false,
        messages: [
          ...state.messages,
          {
            role: 'assistant',
            content: '',
            references: [],
            thinking: [],
            ts: Date.now(),
            ...failed,
          },
        ],
      };
    }

    case CLEAR_AI_CHAT:
      // сохраняем открытость панели и выбранную ширину
      return { ...initialState, open: state.open, width: state.width };

    case RESTORE_AI_CHAT:
      // восстановление сохранённого диалога дашборда (после перезагрузки)
      return {
        ...state,
        open: action.payload?.open ?? state.open,
        messages: action.payload?.messages || [],
      };
    default:
      return state;
  }
}
