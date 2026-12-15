import { t } from '@superset-ui/core';
import { NON_PRIORITY } from './types';
import type { NotificationGroup, UnreadCounts } from './types';

type PluralForm = 'one' | 'few' | 'many';

export const emptyUnread = (): UnreadCounts => ({
  priority: 0,
  [NON_PRIORITY]: 0,
});

export function toUnread(raw?: Partial<UnreadCounts> | null): UnreadCounts {
  return {
    priority: Number(raw?.priority ?? 0) || 0,
    [NON_PRIORITY]: Number(raw?.[NON_PRIORITY] ?? 0) || 0,
  };
}

export function unreadTotal(unread: UnreadCounts) {
  return unread.priority + unread[NON_PRIORITY];
}

// 1 база, 2 базы, 5 баз, 11 баз, 21 база
function ruPlural(count: number): PluralForm {
  const n10 = count % 10;
  const n100 = count % 100;
  if (n10 === 1 && n100 !== 11) return 'one';
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return 'few';
  return 'many';
}

export function updatedOrdersText(group: NotificationGroup, count: number) {
  const form = ruPlural(count);
  if (group === 'priority') {
    if (form === 'one') return t('Updated %s priority base', count);
    if (form === 'few') return t('Updated %s priority bases few', count);
    return t('Updated %s priority bases', count);
  }
  if (form === 'one') return t('Updated %s non-priority base', count);
  if (form === 'few') return t('Updated %s non-priority bases few', count);
  return t('Updated %s non-priority bases', count);
}

// 2026-09-20T14:30:00Z -> 20.09.2026 14.30
export function formatUpdateAt(value: string) {
  if (!value) return '';
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!iso) return value;
  const [, year, month, day, hours, minutes] = iso;
  return hours
    ? `${day}.${month}.${year} ${hours}.${minutes}`
    : `${day}.${month}.${year}`;
}

export function isGroupVisible(
  group: NotificationGroup,
  unread: UnreadCounts,
  dismissed: Record<NotificationGroup, number | null>,
) {
  const count = unread[group];
  return count > 0 && dismissed[group] !== count;
}
