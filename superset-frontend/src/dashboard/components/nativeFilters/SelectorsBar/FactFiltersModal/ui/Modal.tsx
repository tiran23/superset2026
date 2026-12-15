import { css, styled, t } from '@superset-ui/core';
import React, { memo, useEffect, useState } from 'react';
import { StyledModal } from 'src/components/Modal';
import ErrorBoundary from 'src/components/ErrorBoundary';
import { useDispatch, useSelector } from 'react-redux';
import {
  setFactFilterDatasource,
  setFactFilterSettings,
} from 'src/dashboard/reducers/customizeSlice';
import { RootState } from 'src/dashboard/types';
import Footer from '../../../components/Footer/Footer';
import {
  FactFilterSettings,
  FactFilterSettingsDraft,
} from './FactFilterSettings';

const MODAL_MARGIN = 16;
const MIN_WIDTH = 1200;

const StyledModalWrapper = styled(StyledModal)`
  width: ${MIN_WIDTH}px !important;

  @media (max-width: ${MIN_WIDTH + MODAL_MARGIN * 2}px) {
    width: 100% !important;
    min-width: auto;
  }

  .ant-modal-body {
    padding: 0;
  }
`;

const StyledModalBody = styled.div`
  display: flex;
  height: ${({ theme }) => theme.gridUnit * 148}px;
  flex-direction: column;
  flex: 1;
  .filters-list {
    width: ${({ theme }) => theme.gridUnit * 50}px;
    overflow: auto;
  }
`;

interface ModalProps {
  isOpen: boolean;
  onSave: () => void;
  onCancel: () => void;
}

export const Modal = memo(
  ({
    isOpen,
    onCancel,
    onSave, // className,
  }: ModalProps) => {
    const dispatch = useDispatch();
    const { filterDatasource, filtersSettings } = useSelector(
      (state: RootState) => state.customizeOptions.factFilters,
    );
    const [draft, setDraft] = useState<FactFilterSettingsDraft>({
      filterDatasource,
      filtersSettings,
    });

    const [saveAlertVisible, setSaveAlertVisible] = useState<boolean>(false);

    const modalTitle = t('Fact filter settings');
    const canSave =
      Boolean(draft.filterDatasource) &&
      draft.filtersSettings.length > 0 &&
      draft.filtersSettings.every(
        ({ filtedFact, periodSelection }) =>
          filtedFact.length > 0 && periodSelection.length > 0,
      );

    useEffect(() => {
      if (!isOpen) {
        setDraft({ filterDatasource, filtersSettings });
      }
    }, [isOpen, filterDatasource, filtersSettings]);

    const handleSave = () => {
      if (!canSave) {
        return;
      }
      if (
        draft.filterDatasource &&
        draft.filterDatasource !== filterDatasource
      ) {
        dispatch(setFactFilterDatasource(draft.filterDatasource));
      }
      if (draft.filtersSettings !== filtersSettings) {
        dispatch(setFactFilterSettings(draft.filtersSettings));
      }
      onSave();
    };

    const resetForm = () => {
      setSaveAlertVisible(false);
    };

    const handleConfirmCancel = () => {
      resetForm();
      onCancel();
    };

    const handleCancel = () => {
      handleConfirmCancel();
    };

    return (
      <StyledModalWrapper
        visible={isOpen}
        title={modalTitle}
        maskClosable={false}
        destroyOnClose
        onCancel={handleCancel}
        onOk={handleSave}
        centered
        footer={
          <div
            css={css`
              display: flex;
              justify-content: flex-end;
              align-items: center;
            `}
          >
            <Footer
              applyTitle={t('Save')}
              onDismiss={() => setSaveAlertVisible(false)}
              onCancel={handleCancel}
              handleSave={handleSave}
              canSave={canSave}
              saveAlertVisible={saveAlertVisible}
              onConfirmCancel={handleConfirmCancel}
            />
          </div>
        }
      >
        <ErrorBoundary>
          <StyledModalBody>
            <FactFilterSettings draft={draft} setDraft={setDraft} />
          </StyledModalBody>
        </ErrorBoundary>
      </StyledModalWrapper>
    );
  },
);
