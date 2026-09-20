import { css, styled, t } from '@superset-ui/core';
import React, { memo, useState } from 'react';
import { StyledModal } from 'src/components/Modal';
import { isEqual } from 'lodash';
import ErrorBoundary from 'src/components/ErrorBoundary';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from 'src/dashboard/types';
import {
  updateAllChartSwaps,
  updateAllGroupSwaps,
  setUseGroupSwaps as setUseGroupSwapsAction,
} from 'src/dashboard/features/facts/factsSlice';
import { triggerQuery } from 'src/components/Chart/chartAction';
import { Switch } from 'antd';
import Footer from '../../../../components/Footer/Footer';
import {
  ChartSwap,
  GroupSwap,
  SwapData,
} from '../../../../../../features/facts/types';
import { Constructor } from './Constructor';

const SwitchContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  width: 200px;
  margin-right: auto;
`;
interface ModalProps {
  isOpen: boolean;
  onSave: () => void;
  onCancel: () => void;
}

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

export const Modal = memo(
  ({
    isOpen,
    onCancel,
    onSave, // className,
  }: ModalProps) => {
    const { slices } = useSelector((state: RootState) => state.sliceEntities);
    const charts = useSelector((state: RootState) => state.charts);
    const { groupSwaps: tempGroupSwaps, useGroupSwaps: tempUseGroupSwaps } =
      useSelector((state: RootState) => state.facts);
    const chartsIds = Object.keys(charts);
    // const { chartSwaps: data } = useSelector((state: RootState) => state.facts);
    const dispatch = useDispatch();

    const [facts, setFacts] = useState<ChartSwap[]>([]);
    const [groupSwaps, setGroupSwaps] = useState<GroupSwap[]>(
      tempGroupSwaps || [],
    );
    const [useGroupSwaps, setUseGroupSwaps] = useState<boolean>(
      tempUseGroupSwaps || false,
    );

    const [saveAlertVisible, setSaveAlertVisible] = useState<boolean>(false);

    const modalTitle = t('Choose facts for selector');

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

    const updateChartSwap = (
      sliceId: number | string,
      updatedSwaps: SwapData[],
    ) => {
      setFacts(prevFacts =>
        prevFacts.map(fact =>
          fact.sliceId === sliceId ? { ...fact, swaps: updatedSwaps } : fact,
        ),
      );
    };

    return (
      <StyledModalWrapper
        visible={isOpen}
        title={modalTitle}
        maskClosable={false}
        destroyOnClose
        onCancel={handleCancel}
        onOk={() => {
          onSave();
        }}
        centered
        footer={
          <div
            css={css`
              display: flex;
              justify-content: flex-end;
              align-items: center;
            `}
          >
            <SwitchContainer>
              <Switch
                onChange={value => setUseGroupSwaps(value)}
                checked={useGroupSwaps}
              />{' '}
              <span>{t('Use group swaps')}</span>
            </SwitchContainer>
            <Footer
              applyTitle={t('Save')}
              onDismiss={() => setSaveAlertVisible(false)}
              onCancel={handleCancel}
              handleSave={() => {
                dispatch(
                  updateAllGroupSwaps({
                    groupSwaps: groupSwaps.map(swap => ({
                      ...swap,
                      defaultOptionId: swap.options[0]?.optionId || null,
                      selectedOptionId: swap.options[0]?.optionId || null,
                    })),
                  }),
                );
                dispatch(setUseGroupSwapsAction(useGroupSwaps));
                dispatch(
                  updateAllChartSwaps({
                    swaps: facts.map(s => ({
                      ...s,
                      swaps: s.swaps.map(swap =>
                        swap.swapValues.length
                          ? { ...swap, selectedSwapIds: [swap.defaultValue.id] }
                          : swap,
                      ),
                    })),
                  }),
                );
                requestAnimationFrame(() =>
                  chartsIds.forEach(id => {
                    dispatch(triggerQuery(true, id));
                  }),
                );
                onSave();
              }}
              canSave
              saveAlertVisible={saveAlertVisible}
              onConfirmCancel={handleConfirmCancel}
            />
          </div>
        }
      >
        <ErrorBoundary>
          <StyledModalBody>
            <Constructor
              facts={facts}
              setFacts={setFacts}
              slices={slices}
              updateChartSwap={updateChartSwap}
              groupSwaps={groupSwaps}
              setGroupSwaps={setGroupSwaps}
              useGroupSwaps={useGroupSwaps}
              setUseGroupSwaps={setUseGroupSwaps}
            />
          </StyledModalBody>
        </ErrorBoundary>
      </StyledModalWrapper>
    );
  },
);
