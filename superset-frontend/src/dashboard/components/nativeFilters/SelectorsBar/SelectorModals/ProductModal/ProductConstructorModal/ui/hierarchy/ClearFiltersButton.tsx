import React from 'react';
import { StyledTrashIcon, StyledTrashIconDisabled } from '../../components';

interface ClearButtonProps {
  isActive: boolean;
  onClick: () => void;
}

export const ClearFiltersButton = ({ isActive, onClick }: ClearButtonProps) =>
  isActive ? (
    <StyledTrashIcon iconSize="xl" onClick={onClick} alt="ClearAll" />
  ) : (
    <StyledTrashIconDisabled iconSize="xl" alt="ClearAll" />
  );
