import React, { useEffect, useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { ProductOption } from 'src/dashboard/features/selectors/types';
import { StyledModal } from 'src/components/Modal';
import { Radio } from 'src/components/Radio';
import Button from '../../../../../../../../components/Button';
import { CustomProductItem } from './CustomProductsList';
import { ShareType } from '../../../../SelectorsSet/constants';
import { ShareTypeValue } from '../../../../SelectorsSet/types';

const StyledModalWrapper = styled(StyledModal)`
  width: ${({ theme }) => theme.gridUnit * 120}px !important;
  .ant-modal-body {
    padding: 0;
  }
`;

const StyledModalBody = styled.div`
  display: flex;
  flex-direction: column;
  max-height: 60vh;
  overflow-y: auto;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
`;

const EmptyMessage = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  text-align: center;
`;

const StyledShareTypeFooter = styled.div`
  display: flex;
  flex-direction: column;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  border-top: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
`;

interface Props {
  isOpen: boolean;
  onClose: () => void;
  products: ProductOption[];
  formatTitle: (value: any, options?: any) => any;
  onEnsureLoaded: (product: ProductOption) => Promise<ProductOption>;
  onApply: (ids: number[], type: ShareTypeValue) => void;
  isExternalUser?: boolean;
}

export const ShareCustomProductsModal = ({
  isOpen,
  onClose,
  products,
  formatTitle,
  onEnsureLoaded,
  onApply,
  isExternalUser = false,
}: Props) => {
  const theme = useTheme();
  const defaultShareType = isExternalUser ? ShareType.ALL : ShareType.INTERNAL;
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [shareType, setShareType] = useState<ShareTypeValue>(defaultShareType);

  // Сбрасываем выбор при открытии диалога.
  useEffect(() => {
    if (isOpen) {
      setSelectedIds([]);
      setShareType(defaultShareType);
    }
  }, [isOpen, defaultShareType]);

  const handleToggle = (checked: boolean, product: ProductOption) => {
    const id = product.customData?.id;
    if (id == null) return;
    setSelectedIds(prev =>
      checked ? [...prev, id] : prev.filter(item => item !== id),
    );
  };

  const handleApply = () => {
    onApply(selectedIds, shareType);
    onClose();
  };

  return (
    <StyledModalWrapper
      visible={isOpen}
      title={t('Share')}
      destroyOnClose
      centered
      onCancel={onClose}
      footer={[
        <Button key="cancel" onClick={onClose}>
          {t('Cancel')}
        </Button>,
        <Button
          key="apply"
          buttonStyle="primary"
          disabled={selectedIds.length === 0}
          onClick={handleApply}
        >
          {t('Apply')}
        </Button>,
      ]}
    >
      <StyledModalBody>
        {products.length === 0 ? (
          <EmptyMessage>{t('No custom products to share')}</EmptyMessage>
        ) : (
          products.map(product => (
            <CustomProductItem
              key={product.key || product.value}
              product={product}
              isChecked={
                product.customData?.id != null &&
                selectedIds.includes(product.customData.id)
              }
              onToggle={handleToggle}
              formatTitle={formatTitle}
              showMenu={false}
              searchQuery=""
              onEnsureLoaded={onEnsureLoaded}
            />
          ))
        )}
      </StyledModalBody>
      {products.length > 0 && (
        <StyledShareTypeFooter>
          {isExternalUser
            ? t(
                'Are you sure you want to share the selected elements with everyone?',
              )
            : t('Choose who to share with:')}
          {!isExternalUser && (
            <Radio.Group
              value={shareType}
              onChange={e => setShareType(e.target.value)}
              style={{ display: 'flex', flexDirection: 'column' }}
            >
              <Radio
                value={ShareType.ALL}
                style={{ margin: `${theme.gridUnit * 2}px 0px` }}
              >
                {t('Share with everyone')}
              </Radio>
              <Radio value={ShareType.INTERNAL}>
                {t('Share internally only')}
              </Radio>
            </Radio.Group>
          )}
        </StyledShareTypeFooter>
      )}
    </StyledModalWrapper>
  );
};

export default ShareCustomProductsModal;
