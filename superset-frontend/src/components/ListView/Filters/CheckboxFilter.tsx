import React, { forwardRef, useImperativeHandle, useState } from 'react';
import { styled } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import { BaseFilter, FilterHandler } from './Base';

interface CheckboxFilterProps extends BaseFilter {
  isFavorite?: boolean;
  onToggle: (
    value: { label: string; value: string | number } | undefined,
  ) => void;
}

const Container = styled.div`
  display: inline-flex;
  align-items: center;
  align-self: flex-end;
  margin-left: ${({ theme }) => -theme.gridUnit * 2}px;
  margin-bottom: ${({ theme }) => theme.gridUnit * 0.25}px;
  cursor: pointer;

  .star-icon svg {
    width: 28px;
    height: 28px;
  }

  .star-icon.active svg {
    color: ${({ theme }) => theme.colors.warning.base};
  }

  .star-icon.inactive svg {
    color: ${({ theme }) => theme.colors.grayscale.light1};
  }

  &:hover .star-icon.inactive svg {
    color: ${({ theme }) => theme.colors.warning.light1};
  }
`;

function CheckboxFilter(
  { initialValue, isFavorite, onToggle }: CheckboxFilterProps,
  ref: React.RefObject<FilterHandler>,
) {
  const [isActive, setIsActive] = useState(initialValue?.value === true);

  useImperativeHandle(ref, () => ({
    clearFilter: () => {
      setIsActive(false);
      onToggle(undefined);
    },
  }));

  const toggle = () => {
    const newActive = !isActive;
    setIsActive(newActive);
    onToggle(newActive ? { label: 'Yes', value: true as any } : undefined);
  };

  return (
    <Container
      className={isFavorite ? 'favorite-filter' : undefined}
      role="button"
      tabIndex={0}
      onClick={toggle}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      }}
    >
      <span className={`star-icon ${isActive ? 'active' : 'inactive'}`}>
        {isActive ? <Icons.FavoriteSelected /> : <Icons.FavoriteUnselected />}
      </span>
    </Container>
  );
}

export default forwardRef(CheckboxFilter);
