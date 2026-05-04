import React from 'react';
import { StyledClearIcon, StyledClearIconDisabled } from '../../components';

interface ClearButtonProps {
  isActive: boolean;
  onClick: () => void;
}

export const ClearItemsButton = ({ isActive, onClick }: ClearButtonProps) =>
  isActive ? (
    <StyledClearIcon iconSize="xl" onClick={onClick} alt="ClearAll" />
  ) : (
    <StyledClearIconDisabled iconSize="xl" alt="ClearAll" />
  );
