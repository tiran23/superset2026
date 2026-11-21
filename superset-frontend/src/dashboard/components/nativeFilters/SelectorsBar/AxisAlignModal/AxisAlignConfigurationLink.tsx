import React, { useCallback } from 'react';
import Button from 'src/components/Button';
import { styled } from '@superset-ui/core';
import { useModalState } from '../hooks/useModalState';
import { AxisAlignModal } from './AxisAlignModal';

interface Props {
  onClick?: () => void;
  children?: React.ReactNode;
}

const HeaderButton = styled(Button)`
  padding: 0;
  height: min-content;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  text-transform: capitalize;
  font-size: 14px;
  &:hover,
  :focus {
    color: ${({ theme }) => theme.colors.grayscale.dark1};
    border: none;
    box-shadow: none;
    outline: none;
  }
`;

const AxisAlignConfigurationLink = ({ onClick, children }: Props) => {
  const { isOpen, open, close } = useModalState(onClick);

  const handleSubmit = useCallback(() => {
    close();
  }, [close]);

  return (
    <>
      <HeaderButton buttonStyle="link" buttonSize="small" onClick={open}>
        {children}
      </HeaderButton>
      <AxisAlignModal isOpen={isOpen} onSave={handleSubmit} onCancel={close} />
    </>
  );
};

export default React.memo(AxisAlignConfigurationLink);
