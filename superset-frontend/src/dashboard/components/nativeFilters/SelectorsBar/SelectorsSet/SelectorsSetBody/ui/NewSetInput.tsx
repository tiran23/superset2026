import React, { useEffect, useMemo, useRef, useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { Input } from '../../../../../../../components/Input';
import Icons from '../../../../../../../components/Icons';
import { StyledButton } from '../style';
import { UserSelectorsSet } from '../../types';

const Container = styled.div`
  ${({ theme }) => `
    gap: ${theme.gridUnit}px;
    transition: all 0.3s;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
  `}
`;

const Wrapper = styled.div`
  ${({ theme }) => `
    gap: ${theme.gridUnit}px;
    background: ${theme.colors.grayscale.light3};
    transition: all 0.3s;
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    padding: 0 ${theme.gridUnit}px 0 ${theme.gridUnit * 2}px;
    border-radius: ${theme.gridUnit}px;
  `}
`;

const StyledAlert = styled.p`
  color: ${({ theme }) => theme.colors.error.base};
  margin: 0 !important;
`;

const NotUniqueAlert = ({ message }: { message: string }) => (
  <StyledAlert>{message}</StyledAlert>
);

interface Props {
  isSelectionMode: boolean;
  onSave: (name: string) => void;
  onDelete: () => void;
  mySets: UserSelectorsSet[];
  initialName?: string;
}

const NewSetInput = ({
  isSelectionMode,
  onSave,
  onDelete,
  mySets,
  initialName = '',
}: Props) => {
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const theme = useTheme();

  const isUnique = useMemo(
    () =>
      mySets
        .filter(set => set.name !== initialName)
        .findIndex(set => set.name === name?.trim()) < 0,
    [name, mySets],
  );

  const alertMessage = isSelectionMode
    ? 'Each selection must have unique name'
    : 'Each set must have unique name';

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleDocumentMouseDown = (event: MouseEvent) => {
      const targetNode = event.target as Node | null;
      if (!targetNode) return;
      const container = wrapperRef.current;
      if (container && !container.contains(targetNode)) {
        onDelete();
      }
    };

    document.addEventListener('mousedown', handleDocumentMouseDown, true);
    return () => {
      document.removeEventListener('mousedown', handleDocumentMouseDown, true);
    };
  }, [onDelete]);

  return (
    <Container>
      <Wrapper ref={wrapperRef}>
        <Input
          // @ts-ignore
          ref={inputRef}
          value={name}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setName(e.target.value.trimStart())
          }
          bordered={false}
          onPressEnter={() => {
            if (isUnique) onSave(name.trim());
          }}
          style={{
            border: 'unset',
            color: isUnique
              ? theme.colors.grayscale.dark1
              : theme.colors.error.base,
          }}
          placeholder={t('Name')}
        />
        <StyledButton
          disabled={!isUnique}
          buttonStyle="link"
          onClick={() => {
            onSave(name.trim());
          }}
        >
          <Icons.Save iconSize="l" />
        </StyledButton>
        <StyledButton buttonStyle="link" onClick={onDelete}>
          {initialName ? (
            <Icons.Minus iconSize="l" />
          ) : (
            <Icons.Trash iconSize="l" />
          )}
        </StyledButton>
      </Wrapper>
      {!isUnique && <NotUniqueAlert message={t(alertMessage)} />}
    </Container>
  );
};
export default NewSetInput;
