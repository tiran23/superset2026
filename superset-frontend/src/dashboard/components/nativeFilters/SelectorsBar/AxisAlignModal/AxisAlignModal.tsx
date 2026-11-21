import { css, styled, t } from '@superset-ui/core';
import React, { memo, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Input } from 'src/components/Input';
import { Select } from 'src/components';
import Button from 'src/components/Button';
import Checkbox from 'src/components/Checkbox';
import { StyledModal } from 'src/components/Modal';
import ErrorBoundary from 'src/components/ErrorBoundary';
import Icons from 'src/components/Icons';
import { RootState } from 'src/dashboard/types';
import { setAxisAlignGroups } from 'src/dashboard/reducers/customizeSlice';
import {
  AxisAlignGroup,
  createAxisAlignGroupId,
  isAxisAlignSupportedViz,
} from 'src/dashboard/features/axisAlign';
import { CHART_TYPE } from 'src/dashboard/util/componentTypes';
import { DASHBOARD_ROOT_ID } from 'src/dashboard/util/constants';
import Footer from '../../components/Footer/Footer';

const MODAL_MARGIN = 16;
const MIN_WIDTH = 720;

const StyledModalWrapper = styled(StyledModal)`
  min-width: ${MIN_WIDTH}px !important;

  @media (max-width: ${MIN_WIDTH + MODAL_MARGIN * 2}px) {
    width: 100% !important;
    min-width: auto;
  }
`;

const Body = styled.div`
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 4}px;
  max-height: ${({ theme }) => theme.gridUnit * 120}px;
  overflow: auto;
`;

const GroupCard = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  border-radius: ${({ theme }) => theme.gridUnit}px;
  padding: ${({ theme }) => theme.gridUnit * 3}px;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const GroupHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const Hint = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.base};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
`;

const SyncRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const SyncLabel = styled.span`
  cursor: pointer;
  user-select: none;
`;

interface ModalProps {
  isOpen: boolean;
  onSave: () => void;
  onCancel: () => void;
}

const getChartsInOrder = (dashboardLayout: RootState['dashboardLayout']['present']) => {
  const ordered: number[] = [];
  const traverse = (componentId: string) => {
    const component = dashboardLayout[componentId];
    if (!component) return;
    if (component.type === CHART_TYPE && component.meta?.chartId) {
      ordered.push(Number(component.meta.chartId));
    }
    (component.children || []).forEach(traverse);
  };
  if (dashboardLayout[DASHBOARD_ROOT_ID]) {
    traverse(DASHBOARD_ROOT_ID);
  }
  return ordered;
};

export const AxisAlignModal = memo(
  ({ isOpen, onCancel, onSave }: ModalProps) => {
    const dispatch = useDispatch();
    const savedGroups = useSelector(
      (state: RootState) => state.customizeOptions.axisAlignGroups || [],
    );
    const charts = useSelector((state: RootState) => state.charts);
    const slices = useSelector(
      (state: RootState) => state.sliceEntities.slices,
    );
    const dashboardLayout = useSelector(
      (state: RootState) => state.dashboardLayout.present,
    );

    const [groups, setGroups] = useState<AxisAlignGroup[]>([]);
    const [saveAlertVisible, setSaveAlertVisible] = useState(false);

    useEffect(() => {
      if (isOpen) {
        setGroups(
          savedGroups.length
            ? savedGroups.map(g => ({
                ...g,
                chartIds: [...g.chartIds],
              }))
            : [],
        );
        setSaveAlertVisible(false);
      }
    }, [isOpen, savedGroups]);

    const chartOptions = useMemo(() => {
      const orderedIds = getChartsInOrder(dashboardLayout);
      return orderedIds
        .map(id => {
          const slice = slices[id];
          const chart = charts[id];
          const vizType =
            slice?.viz_type || chart?.form_data?.viz_type || chart?.vizType;
          if (!isAxisAlignSupportedViz(vizType)) return null;
          return {
            value: id,
            label: slice?.slice_name || t('Chart %s', id),
          };
        })
        .filter(Boolean) as { value: number; label: string }[];
    }, [dashboardLayout, slices, charts]);

    const usedChartIds = useMemo(
      () => new Set(groups.flatMap(g => g.chartIds.map(Number))),
      [groups],
    );

    const handleAddGroup = () => {
      setGroups(prev => [
        ...prev,
        {
          id: createAxisAlignGroupId(),
          name: t('Group %s', prev.length + 1),
          chartIds: [],
        },
      ]);
    };

    const handleSave = () => {
      const cleaned = groups
        .map(g => ({
          ...g,
          name: g.name?.trim() || undefined,
          chartIds: g.chartIds.map(Number).filter(Boolean),
          chartUuids: g.chartIds
            .map(id => charts[id]?.uuid)
            .filter(Boolean) as string[],
        }))
        .filter(g => g.chartIds.length >= 2);

      dispatch(setAxisAlignGroups(cleaned));
      onSave();
    };

    const handleCancel = () => {
      if (JSON.stringify(groups) !== JSON.stringify(savedGroups)) {
        setSaveAlertVisible(true);
        return;
      }
      onCancel();
    };

    return (
      <StyledModalWrapper
        visible={isOpen}
        title={t('Axis align groups')}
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
              canSave
              saveAlertVisible={saveAlertVisible}
              onConfirmCancel={() => {
                setSaveAlertVisible(false);
                onCancel();
              }}
            />
          </div>
        }
      >
        <ErrorBoundary>
          <Body>
            <Hint>
              {t(
                'Group timeseries / mixed charts so their X axes share label style and zero-line alignment. A group needs at least 2 charts.',
              )}
            </Hint>

            {groups.map((group, index) => {
              const optionsForGroup = chartOptions.map(opt => ({
                ...opt,
                disabled:
                  usedChartIds.has(opt.value) &&
                  !group.chartIds.map(Number).includes(opt.value),
              }));

              return (
                <GroupCard key={group.id}>
                  <GroupHeader>
                    <Input
                      value={group.name || ''}
                      placeholder={t('Group name')}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                        const { value } = e.target;
                        setGroups(prev =>
                          prev.map((g, i) =>
                            i === index ? { ...g, name: value } : g,
                          ),
                        );
                      }}
                    />
                    <Button
                      buttonStyle="link"
                      onClick={() =>
                        setGroups(prev => prev.filter((_, i) => i !== index))
                      }
                    >
                      <Icons.Trash />
                    </Button>
                  </GroupHeader>
                  <SyncRow>
                    <Checkbox
                      checked={Boolean(group.syncYAxis)}
                      onChange={checked => {
                        setGroups(prev =>
                          prev.map((g, i) =>
                            i === index
                              ? { ...g, syncYAxis: Boolean(checked) }
                              : g,
                          ),
                        );
                      }}
                    />
                    <SyncLabel
                      onClick={() =>
                        setGroups(prev =>
                          prev.map((g, i) =>
                            i === index
                              ? { ...g, syncYAxis: !g.syncYAxis }
                              : g,
                          ),
                        )
                      }
                    >
                      {t('Синхронизировать ось Y')}
                    </SyncLabel>
                  </SyncRow>
                  <Select
                    ariaLabel={t('Select charts')}
                    mode="multiple"
                    allowClear
                    allowSelectAll={false}
                    value={group.chartIds.map(Number)}
                    options={optionsForGroup}
                    placeholder={t('Select charts')}
                    onChange={(values: number[]) => {
                      const takenByOthers = new Set(
                        groups.flatMap((g, i) =>
                          i === index ? [] : g.chartIds.map(Number),
                        ),
                      );
                      const nextIds = (values || [])
                        .map(Number)
                        .filter(id => Number.isFinite(id) && !takenByOthers.has(id));
                      setGroups(prev =>
                        prev.map((g, i) =>
                          i === index ? { ...g, chartIds: nextIds } : g,
                        ),
                      );
                    }}
                  />
                </GroupCard>
              );
            })}

            <div>
              <Button buttonStyle="secondary" onClick={handleAddGroup}>
                {t('Add group')}
              </Button>
            </div>
          </Body>
        </ErrorBoundary>
      </StyledModalWrapper>
    );
  },
);

export default AxisAlignModal;
