import React from 'react';
import { styled, t } from '@superset-ui/core';
import { AntdCheckbox } from '../../../../../../../components';
import { Input } from '../../../../../../../components/Input';
import { UserSelectorsSet } from '../../types';

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

interface Props {
  canEdit?: boolean;
  onChange?: (checked: boolean) => void;
  query: string;
  setQuery: (query: string) => void;
  selectedSets?: number[];
  filteredSets?: UserSelectorsSet[];
}

const SearchBar = ({
  canEdit,
  onChange,
  query,
  setQuery,
  selectedSets = [],
  filteredSets = [],
}: Props) => {
  const checked =
    selectedSets.length === filteredSets.length && selectedSets.length > 0;
  const indeterminate =
    selectedSets.length < filteredSets.length && selectedSets.length > 0;
  return (
    <Wrapper>
      {canEdit && (
        <AntdCheckbox
          indeterminate={indeterminate}
          checked={checked}
          onChange={e => onChange(e.target.checked)}
          disabled={filteredSets.length === 0}
        />
      )}
      {canEdit && `${selectedSets.length}/${filteredSets.length}`}
      <Input
        placeholder={t('Search')}
        value={query}
        onChange={e => setQuery(e.target.value.trimStart())}
      />
    </Wrapper>
  );
};
export default SearchBar;
