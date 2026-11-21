import React, { useEffect, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { AntdCheckbox, AntdDropdown } from 'src/components';
import { Input } from 'src/components/Input';
import { Menu } from 'src/components/Menu';
import { Tooltip } from 'src/components/Tooltip';
import Icons from 'src/components/Icons';
import { DEFAULT_SORT, SORT_LABELS } from '../constants';
import { QuickFilterGroup, SavesSortKey } from '../types';
import { IconButton } from './IconButton';
import { QuickFilterChip } from './QuickFilterChip';

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.gridUnit * 4}px;
  padding: ${({ theme }) => theme.gridUnit * 3}px
    ${({ theme }) => theme.gridUnit * 5}px
    ${({ theme }) => theme.gridUnit * 3}px
    ${({ theme }) => theme.gridUnit * 4}px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
`;

const Group = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  min-width: 0;
`;

// Блоки слева: поиск, чипы каждой группы, фильтр со сбросом, сортировка
const Blocks = styled(Group)`
  gap: ${({ theme }) => theme.gridUnit * 4}px;
`;

const Block = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const CheckboxCell = styled.div`
  display: flex;
  width: ${({ theme }) => theme.gridUnit * 5}px;
`;

const SearchInput = styled(Input)`
  width: ${({ theme }) => theme.gridUnit * 31}px;
  margin-left: ${({ theme }) => theme.gridUnit}px;
`;

// Чипы одной группы («Мои/Общие», тип) — отдельным блоком
const QuickFilters = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const Counter = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  white-space: nowrap;
`;

const FixedCounter = styled(Counter)`
  font-variant-numeric: tabular-nums;
`;

const LimitCounter = styled(FixedCounter)`
  cursor: default;
`;

// Перерасход лимита — оранжевым вместе с минусом
const LimitOverflow = styled.span`
  color: ${({ theme }) => theme.colors.warning.base};
`;

const LIMIT_DISPLAY_MAX = 99;

// Остаток лимита: «Лимит: 5», «Лимит > 99», «Лимит: -10», «Лимит < -99»
function LimitValue({ remaining }: { remaining: number }) {
  if (remaining > LIMIT_DISPLAY_MAX) {
    return <>{`${t('Limit')} > ${LIMIT_DISPLAY_MAX}`}</>;
  }
  if (remaining < -LIMIT_DISPLAY_MAX) {
    return (
      <>
        {`${t('Limit')} < `}
        <LimitOverflow>-{LIMIT_DISPLAY_MAX}</LimitOverflow>
      </>
    );
  }
  return (
    <>
      {`${t('Limit')}: `}
      {remaining < 0 ? <LimitOverflow>{remaining}</LimitOverflow> : remaining}
    </>
  );
}

// «Доступно для создания X из Y»: перевод берётся шаблоном и режется по %s,
// чтобы отрицательный X выделить так же, как в счётчике
function LimitHint({ remaining, limit }: { remaining: number; limit: number }) {
  const values = [
    remaining < 0 ? <LimitOverflow>{remaining}</LimitOverflow> : remaining,
    limit,
  ];
  return (
    <>
      {t('Available to create %s of %s')
        .split('%s')
        .map((part, i) => (
          <React.Fragment key={i}>
            {part}
            {values[i]}
          </React.Fragment>
        ))}
    </>
  );
}

const SelectedCounter = styled(FixedCounter)`
  text-align: right;
  margin: 0 ${({ theme }) => theme.gridUnit * 2}px;
`;

interface Props {
  canEdit: boolean;
  selectableCount: number;
  selectedCount: number;
  onToggleAll: (checked: boolean) => void;
  search: string;
  onSearch: (value: string) => void;
  activeFiltersCount: number;
  onOpenFilter: () => void;
  onResetFilter: () => void;
  sort: SavesSortKey;
  sortKeys: SavesSortKey[];
  onSort: (sort: SavesSortKey) => void;
  quickFilters: QuickFilterGroup[];
  // Нажатые чипы по полю группы
  activeQuickFilters: Record<string, string[]>;
  onToggleQuickFilter: (group: QuickFilterGroup, key: string) => void;
  createdCount: number;
  limit: number;
  onBulkShare: () => void;
  onBulkDelete: () => void;
}

export function SavesToolbar({
  canEdit,
  selectableCount,
  selectedCount,
  onToggleAll,
  search,
  onSearch,
  activeFiltersCount,
  onOpenFilter,
  onResetFilter,
  sort,
  sortKeys,
  onSort,
  quickFilters,
  activeQuickFilters,
  onToggleQuickFilter,
  createdCount,
  limit,
  onBulkShare,
  onBulkDelete,
}: Props) {
  // Набранный текст уходит в поиск только по Enter
  const [searchDraft, setSearchDraft] = useState(search);
  useEffect(() => setSearchDraft(search), [search]);

  const isAllSelected =
    selectableCount > 0 && selectedCount === selectableCount;
  const hasSelection = selectedCount > 0;

  const sortMenu = (
    <Menu
      selectedKeys={[sort]}
      onClick={({ key }) => onSort(key as SavesSortKey)}
    >
      {sortKeys.map(key => (
        <Menu.Item key={key} data-test={`sort-${key}`}>
          {t(SORT_LABELS[key])}
        </Menu.Item>
      ))}
    </Menu>
  );

  return (
    <Wrapper data-test="saves-toolbar">
      <Blocks>
        <Block>
          <CheckboxCell>
            {canEdit && (
              <AntdCheckbox
                checked={isAllSelected}
                indeterminate={hasSelection && !isAllSelected}
                disabled={selectableCount === 0}
                onChange={e => onToggleAll(e.target.checked)}
                data-test="select-all"
              />
            )}
          </CheckboxCell>
          <SearchInput
            value={searchDraft}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              setSearchDraft(e.target.value);
              // Крестик очистки сбрасывает поиск сразу, без Enter
              if (e.type === 'click' && !e.target.value) onSearch('');
            }}
            onPressEnter={() => onSearch(searchDraft)}
            // Ушли из поля без Enter — возвращаем применённый текст
            onBlur={() => setSearchDraft(search)}
            placeholder={t('Search')}
            allowClear
            data-test="saves-search"
          />
        </Block>
        {quickFilters.map(group => (
          <QuickFilters
            key={group.field}
            data-test={`saves-quick-filters-${group.field}`}
          >
            {group.chips.map(filter => {
              const isActive = activeQuickFilters[group.field]?.includes(
                filter.key,
              );
              return (
                <QuickFilterChip
                  key={filter.key}
                  type="button"
                  aria-pressed={isActive}
                  tagColor={filter.color}
                  onClick={() => onToggleQuickFilter(group, filter.key)}
                  data-test={`quick-filter-${filter.key}`}
                >
                  {t(filter.label)}
                </QuickFilterChip>
              );
            })}
          </QuickFilters>
        ))}
        <Block>
          <IconButton
            variant="outlined"
            className={activeFiltersCount > 0 ? 'active' : undefined}
            tooltip={t('Filter')}
            onClick={onOpenFilter}
            data-test="open-filter"
          >
            <Icons.FilterIcon iconSize="xl" viewBox="0 0 14 14" />
          </IconButton>
          <IconButton
            variant="outlined"
            tooltip={t('Reset filter')}
            disabled={activeFiltersCount === 0}
            onClick={onResetFilter}
            data-test="reset-filter"
          >
            <Icons.FilterResetIcon iconSize="xl" viewBox="0 0 14 14" />
          </IconButton>
        </Block>
        <AntdDropdown overlay={sortMenu} trigger={['click']}>
          <IconButton
            variant="outlined"
            style={{ paddingTop: 3 }}
            className={sort !== DEFAULT_SORT ? 'active' : undefined}
            tooltip={t('Sort')}
            aria-label={t('Sort')}
            data-test="open-sort"
          >
            <Icons.SortAscendingOutlined iconSize="xl" />
          </IconButton>
        </AntdDropdown>
      </Blocks>
      {canEdit && (
        <Group>
          {limit > 0 && (
            <Tooltip
              title={
                <LimitHint remaining={limit - createdCount} limit={limit} />
              }
              placement="top"
            >
              <LimitCounter data-test="saves-limit">
                <LimitValue remaining={limit - createdCount} />
              </LimitCounter>
            </Tooltip>
          )}
          <SelectedCounter data-test="saves-selected">
            {t('Selected %s of %s', selectedCount, selectableCount)}
          </SelectedCounter>
          <IconButton
            tooltip={t('Share')}
            disabled={!hasSelection}
            onClick={onBulkShare}
            data-test="bulk-share"
          >
            <Icons.Full iconSize="l" />
          </IconButton>
          <IconButton
            tooltip={t('Delete')}
            variant="danger"
            disabled={!hasSelection}
            onClick={onBulkDelete}
            data-test="bulk-delete"
          >
            <Icons.Trash iconSize="l" />
          </IconButton>
        </Group>
      )}
    </Wrapper>
  );
}
