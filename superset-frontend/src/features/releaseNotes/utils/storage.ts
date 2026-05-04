import {
  getItem,
  LocalStorageKeys,
  setItem,
} from 'src/utils/localStorageHelpers';

export type SeenReleaseNode = {
  version: string;
  id: string;
};

export type ShowLaterState = {
  version: string;
  timeStamp: number;
};

export type ReleaseNotesStorageItem = {
  user_id: number;
  lastSeenRelease?: string;
  showLater?: ShowLaterState;
  seenNodes: SeenReleaseNode[];
};

export const sanitizeSeenNodes = (value: unknown): SeenReleaseNode[] =>
  Array.isArray(value)
    ? value.filter(
        item =>
          item &&
          typeof item.version === 'string' &&
          typeof item.id === 'string',
      )
    : [];

export const sanitizeShowLater = (
  value: unknown,
): ShowLaterState | undefined =>
  value &&
  typeof value === 'object' &&
  typeof (value as ShowLaterState).version === 'string' &&
  typeof (value as ShowLaterState).timeStamp === 'number'
    ? (value as ShowLaterState)
    : undefined;

export const getReleaseNotesStorage = (): ReleaseNotesStorageItem[] => {
  const storage = getItem(LocalStorageKeys.ReleaseNotes, []) as
    | ReleaseNotesStorageItem[]
    | unknown;
  return Array.isArray(storage) ? storage : [];
};

export const setReleaseNotesStorage = (storage: ReleaseNotesStorageItem[]) => {
  setItem(LocalStorageKeys.ReleaseNotes, storage);
};

export const getUserReleaseNotesState = (
  userId: number,
): ReleaseNotesStorageItem | null => {
  const storage = getReleaseNotesStorage();
  const userData = storage.find(item => item?.user_id === userId);
  if (!userData) {
    return null;
  }
  return {
    user_id: userId,
    lastSeenRelease:
      typeof userData.lastSeenRelease === 'string'
        ? userData.lastSeenRelease
        : undefined,
    showLater: sanitizeShowLater(userData.showLater),
    seenNodes: sanitizeSeenNodes(userData.seenNodes),
  };
};

export const upsertUserReleaseNotesState = (
  userId: number,
  updater: (current: ReleaseNotesStorageItem | null) => ReleaseNotesStorageItem,
): ReleaseNotesStorageItem => {
  const storage = getReleaseNotesStorage();
  const userIndex = storage.findIndex(item => item?.user_id === userId);
  const current = userIndex < 0 ? null : getUserReleaseNotesState(userId);
  const next = updater(current);

  if (userIndex < 0) {
    storage.push(next);
  } else {
    storage[userIndex] = next;
  }

  setReleaseNotesStorage(storage);
  return next;
};
