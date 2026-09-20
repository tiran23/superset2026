import React, { useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { StyledModal } from '../../../../../../../../../../components/Modal';
import Button from '../../../../../../../../../../components/Button';
import { Input } from '../../../../../../../../../../components/Input';

const StyledModalWrapper = styled(StyledModal)`
  width: ${({ theme }) => theme.gridUnit * 90}px !important;
  .ant-modal-body {
    padding: 0;
  }
`;

const StyledModalBody = styled.div`
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  display: flex;
  flex-direction: column;
`;

interface SetActionModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onSave: (name: string) => boolean | Promise<boolean>;
  type: 'rating' | 'selection';
}

export const Modal = ({
  isOpen,
  onCancel,
  onSave,
  type,
}: SetActionModalProps) => {
  const [name, setName] = useState('');
  // Saving a dynamic selection re-fetches its products, so guard against a
  // second submit while the request is in flight.
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const success = await onSave(name.trim());
      if (success) setName('');
    } finally {
      setIsSaving(false);
    }
  };

  const title =
    type === 'rating'
      ? t('Create dynamic rating')
      : t('Create dynamic selection');
  const inputTitle =
    type === 'rating'
      ? t('Enter the name of the dynamic rating:')
      : t('Enter the name of the dynamic selection:');

  return (
    <StyledModalWrapper
      closable
      onCancel={onCancel}
      visible={isOpen}
      title={title}
      destroyOnClose
      centered
      zIndex={1000}
      footer={[
        <Button onClick={onCancel}>{t('Cancel')}</Button>,
        <Button onClick={handleSave} buttonStyle="primary" loading={isSaving}>
          {t('Apply')}
        </Button>,
      ]}
    >
      <StyledModalBody>
        <label htmlFor="name">{inputTitle}</label>
        <Input id="name" value={name} onChange={e => setName(e.target.value)} />
      </StyledModalBody>
    </StyledModalWrapper>
  );
};
