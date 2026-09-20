import React, { useState } from 'react';
import { styled } from '@superset-ui/core';
import Button from '../../../../../../../../../../components/Button';
import { DynamicSelectionModal } from '../index';

const StyledButton = styled(Button)`
  margin-left: ${({ theme }) => theme.gridUnit}px;
  padding-top: ${({ theme }) => theme.gridUnit * 0.5}px;
`;

const Container = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
  line-height: inherit;
`;

interface Props {
  children: React.ReactNode;
  onSave: (name: string) => boolean | Promise<boolean>;
  disabled: boolean;
  type: 'rating' | 'selection';
}

const DynamicSelectionLink = ({ children, onSave, disabled, type }: Props) => {
  const [isOpen, setIsOpen] = useState(false);

  const cancel = () => {
    setIsOpen(false);
  };

  const save = async (name: string) => {
    const success = await onSave(name);
    if (success) {
      setIsOpen(false);
      return true;
    }
    return false;
  };

  return (
    <>
      <StyledButton onClick={() => setIsOpen(true)} disabled={disabled}>
        <Container>{children}</Container>
      </StyledButton>
      <DynamicSelectionModal
        isOpen={isOpen}
        onCancel={cancel}
        onSave={save}
        type={type}
      />
    </>
  );
};

export default DynamicSelectionLink;
