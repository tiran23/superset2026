import React, { memo, useEffect, useState } from 'react';
import Collapse from 'src/components/Collapse';
import { styled, SupersetClient, t, useTheme } from '@superset-ui/core';
import { useSelector } from 'react-redux';
import { RootState } from 'src/dashboard/types';
import Icons from 'src/components/Icons';
import Loading from 'src/components/Loading';
import Button from 'src/components/Button';
import { CHART_TYPE } from 'src/dashboard/util/componentTypes';
import { DASHBOARD_ROOT_ID } from 'src/dashboard/util/constants';
import Tabs from 'src/components/Tabs';
import { Switch } from 'src/components/Switch';
import { StyledCollapse } from '../components';
import { PlaceholderList } from './PlaceholderList';
import {
  ChartSwap,
  GroupSwap,
  SwapData,
} from '../../../../../../features/facts/types';
import { GroupSwaps } from './GroupSwaps';
import { SwapClipboardProvider } from './SwapClipboardContext';

const ErrorMessage = styled.div`
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  color: ${({ theme }) => theme.colors.error.base};
  font-weight: bold;
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  text-align: center;
`;

const StyledEmptyListTitle = styled.span`
  margin-left: ${({ theme }) => theme.gridUnit * 4}px;
  color: ${({ theme }) => theme.colors.error.base};
`;
const SwitchContainer = styled.div`
  display: flex;
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;
interface ConstructorProps {
  facts: ChartSwap[];
  slices: any;
  updateChartSwap: (sliceId: number | string, updatedSwaps: SwapData[]) => void;
  setFacts: React.Dispatch<React.SetStateAction<ChartSwap[]>>;
  groupSwaps: GroupSwap[];
  setGroupSwaps: React.Dispatch<React.SetStateAction<GroupSwap[]>>;
  useGroupSwaps: boolean;
  setUseGroupSwaps: React.Dispatch<React.SetStateAction<boolean>>;
}

export const Constructor = memo(
  ({
    facts,
    slices,
    updateChartSwap,
    setFacts,
    groupSwaps,
    setGroupSwaps,
    useGroupSwaps,
    setUseGroupSwaps,
  }: ConstructorProps) => {
    const { id: dashboardId } = useSelector(
      (state: RootState) => state.dashboardInfo,
    );
    const charts = useSelector((state: RootState) => state.charts);
    const datasources = useSelector((state: RootState) => state.datasources);
    const dashboardLayout = useSelector(
      (state: RootState) => state.dashboardLayout.present,
    );
    const { chartSwaps = [], hasMissingBaseFacts } = useSelector(
      (state: RootState) => state.facts,
    );

    const [dsData, setDsData] = useState([]);
    const [loading, setLoading] = useState(false);
    const theme = useTheme();

    const defaultActiveKey = facts[0]?.sliceId;

    const getDatasourceInfo = async () => {
      const datasets = [
        ...new Set(Object.values(charts).map(c => c.form_data?.datasource)),
      ];

      const info = await Promise.all(
        datasets
          .map(ds => datasources[ds]?.id)
          .filter(Boolean)
          .map(datasetId =>
            SupersetClient.get({
              endpoint: `api/v1/dataset/${datasetId}`,
            }),
          ),
      );
      if (Array.isArray(info))
        setDsData(info.map(i => i.json || undefined).filter(Boolean));
    };

    // Функция для получения порядка графиков на дашборде
    const getChartsInOrder = () => {
      const orderedChartIds: string[] = [];

      const traverseLayout = (componentId: string) => {
        const component = dashboardLayout[componentId];
        if (!component) return;

        // Если это график, добавляем его ID
        if (component.type === CHART_TYPE && component.meta?.chartId) {
          orderedChartIds.push(component.meta.chartId.toString());
        }

        // Рекурсивно обходим дочерние компоненты
        if (component.children && Array.isArray(component.children)) {
          component.children.forEach(traverseLayout);
        }
      };

      // Начинаем обход с корневого элемента
      const rootComponent = dashboardLayout[DASHBOARD_ROOT_ID];
      if (rootComponent) {
        traverseLayout(DASHBOARD_ROOT_ID);
      }

      return orderedChartIds;
    };

    const getInitData = (refresh = false) => {
      const orderedChartIds = getChartsInOrder();
      // Фильтруем только те графики, которые имеют mockCols
      const chartsWithMockCols = orderedChartIds.filter(chartId =>
        Boolean(charts[chartId]?.form_data?.mockCols),
      );

      return chartsWithMockCols
        .map(chartId => {
          if (!Array.isArray(charts[chartId].form_data?.mockCols))
            return undefined;

          const initSwaps: SwapData[] = charts[chartId].form_data?.mockCols.map(
            (mockCol, index) => ({
              canGroup: mockCol.isMultiple,
              formDataName: mockCol.formDataName,
              parentCol: {
                id: `${mockCol.column_name}-${chartId}`,
                columnName: mockCol.column_name,
                columnType: mockCol.type,
              },
              defaultValue: {
                id: `${mockCol.column_name}-${chartId}`,
                columnName: mockCol.column_name,
                columnType: mockCol.type,
              },
              name: '',
              swapValues: [],
              canCustomize: false,
              constructorCount: 1,
              dashboardCount: 1,
            }),
          );

          return {
            datasouceId: datasources[charts[chartId].form_data?.datasource]?.id,
            sliceId: chartId,
            swaps: refresh
              ? facts.find(f => f.sliceId === chartId)?.swaps || initSwaps
              : initSwaps,
            initFormData: charts[chartId].form_data,
          };
        })
        .filter(Boolean) as ChartSwap[];
    };

    useEffect(() => {
      setLoading(true);

      setFacts(
        chartSwaps?.length
          ? // &&
            //   chartSwaps.every(s =>
            //     Object.keys(charts).includes(s.sliceId.toString()),
            //   )
            [
              ...chartSwaps.filter(swap =>
                Object.keys(charts).includes(swap.sliceId.toString()),
              ),
              ...getInitData().filter(
                el => !chartSwaps.map(c => c.sliceId).includes(el.sliceId),
              ),
            ]
          : getInitData(),
      );
      getDatasourceInfo().finally(() => setLoading(false));
    }, [dashboardId]);

    const Expand = ({ isActive }: { isActive: boolean }) => (
      <span style={{ width: 24, height: 24 }}>
        {isActive ? (
          <Icons.CaretDown
            style={{
              color: theme.colors.primary.base,
              width: 24,
              height: 24,
            }}
          />
        ) : (
          <Icons.CaretRight
            style={{
              color: theme.colors.primary.base,
              width: 24,
              height: 24,
            }}
          />
        )}
      </span>
    );

    return (
      <SwapClipboardProvider>
        {loading ? (
          <Loading />
        ) : (
          <>
            {/* <SwitchContainer>
              <Switch
                onChange={value => setUseGroupSwaps(value)}
                checked={useGroupSwaps}
              />{' '}
              <span>Use Group Swaps</span>
            </SwitchContainer> */}

            {hasMissingBaseFacts ? (
              <ErrorMessage>
                {t(
                  'Some base facts are missing for this dashboard. Use other order for setup',
                )}
              </ErrorMessage>
            ) : null}
            <Tabs style={{ marginTop: theme.gridUnit * 2 }}>
              <Tabs.TabPane tab={t('Chart swaps')} key="chartSwaps">
                <>
                  {facts.length === 0 ? (
                    <div
                      style={{
                        color: theme.colors.primary.dark2,
                        fontWeight: 'bold',
                        fontSize: theme.typography.sizes.l,
                        paddingTop: theme.gridUnit * 4,
                        textAlign: 'center',
                      }}
                    >
                      {t('No fact swaps available')}
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          display: 'flex',
                          gap: theme.gridUnit * 2,
                          padding: `0 ${theme.gridUnit * 4}px`,
                        }}
                      >
                        {' '}
                        <Button
                          style={{ width: '100%' }}
                          onClick={() => {
                            setFacts([]);
                            requestAnimationFrame(() =>
                              setFacts(getInitData()),
                            );
                          }}
                        >
                          {t('Clear all')}
                        </Button>
                        <Button
                          buttonStyle="primary"
                          style={{ width: '100%' }}
                          onClick={() => {
                            requestAnimationFrame(() =>
                              setFacts(getInitData(true)),
                            );
                          }}
                        >
                          {t('Refresh')}
                        </Button>
                      </div>

                      <StyledCollapse
                        ghost
                        defaultActiveKey={defaultActiveKey}
                        collapsible="header"
                        expandIcon={Expand}
                      >
                        {facts.length > 0 ? (
                          facts
                            .filter(p => p.swaps.length)
                            .map(placeholder => (
                              <Collapse.Panel
                                key={placeholder.sliceId}
                                style={{
                                  paddingBottom: `${theme.gridUnit * 5}px`,
                                  borderBottom: `1px solid ${theme.colors.primary.light2}`,
                                }}
                                header={
                                  <div
                                    style={{
                                      color: theme.colors.primary.base,
                                      fontWeight: 'bold',
                                      fontSize: theme.typography.sizes.l,
                                      paddingTop: theme.gridUnit,
                                    }}
                                  >
                                    {slices[placeholder.sliceId]?.slice_name ||
                                      `${t('Diagram')} ${placeholder.sliceId}`}
                                    {!placeholder.initFormData &&
                                      ` (${t('No form data')})`}
                                  </div>
                                }
                              >
                                <PlaceholderList
                                  dsData={dsData?.find(
                                    d => d.id === placeholder?.datasouceId,
                                  )}
                                  key={`${placeholder.sliceId}list`}
                                  swaps={placeholder.swaps}
                                  sliceId={placeholder.sliceId}
                                  onSwapsChange={updatedSwaps =>
                                    updateChartSwap(
                                      placeholder.sliceId,
                                      updatedSwaps,
                                    )
                                  }
                                />
                              </Collapse.Panel>
                            ))
                        ) : (
                          <StyledEmptyListTitle>
                            {t('No placeholders found for this dashboard ')}
                          </StyledEmptyListTitle>
                        )}
                      </StyledCollapse>
                    </>
                  )}
                </>
              </Tabs.TabPane>
              <Tabs.TabPane
                tab={t('Group swaps')}
                key="groupSwaps"
                disabled={
                  !facts.filter(
                    f => f.swaps?.filter(s => s.swapValues?.length)?.length,
                  ).length
                }
              >
                <GroupSwaps
                  groupSwaps={groupSwaps}
                  setGroupSwaps={setGroupSwaps}
                  facts={facts}
                  charts={Object.entries(slices).map(([key, slice]) => ({
                    sliceId: key,
                    sliceName: slice.slice_name,
                  }))}
                />
              </Tabs.TabPane>
            </Tabs>
          </>
        )}
      </SwapClipboardProvider>
    );
  },
);
