import { styled, t } from '@superset-ui/core';
import React, { memo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Select } from 'src/components';
import Checkbox from 'src/components/Checkbox';
import { InputNumber } from 'src/components/Input';
import {
  CustomChartSetting,
  setChartSetting,
  setShowLastNLevel,
  toggleOnltChartFlag,
} from 'src/dashboard/reducers/customizeSlice';
import { RootState } from 'src/dashboard/types';
import { PanelWithTooltip } from '../../components/PanelWithTooltip';

interface CustomizeControlsBodyProps {
  className?: string;
}

const SelectorHeader = styled.div`
  display: flex;
  gap: 5px;
  align-items: center;
  font-weight: 600;
`;
const CheckboxDiv = styled.div`
  display: flex;
  gap: 5px;
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
`;

const SelectorTip = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-weight: 500;
  margin-bottom: 3px;
`;
const StyledDiv = styled.div`
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
`;

const StyledDivBlock = styled.div`
  margin-top: ${({ theme }) => theme.gridUnit * 6}px;
`;
const StyledDivBlockSmall = styled.div`
  margin-top: ${({ theme }) => theme.gridUnit}px;
`;

const StyledTitleBoldSpan = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  font-weight: bold;
  color: ${({ theme }) => theme.colors.primary.dark2};
`;

export const CustomizeControlsBody = memo(
  ({ className }: CustomizeControlsBodyProps) => {
    const dispatch = useDispatch();

    const customizeOptions = useSelector(
      (state: RootState) => state.customizeOptions.tempLastNOptions,
    );

    const bubbleCharts = useSelector((state: RootState) =>
      state.customizeOptions.tempCustomChartSettings.filter(
        (s: CustomChartSetting) => s.vizType?.includes('bubble-custom'),
      ),
    );

    const { slices } = useSelector((state: RootState) => state.sliceEntities);

    const typeOptions: Array<{
      value: typeof customizeOptions.constructorLevel.type;
      label: string;
    }> = [
        { value: 'custom', label: t('Last N') },
        { value: 'full', label: t('Full name') },
        { value: 'short', label: t('Short name') },
      ];

    const formBlock = (
      key: Exclude<keyof typeof customizeOptions, 'isChartsLevelOnly'>,
      opt: typeof customizeOptions.constructorLevel,
      name: string,
    ) => (
      <StyledDiv>
        <Select
          value={opt.type}
          header={
            <>
              <SelectorHeader>{t(name)}</SelectorHeader>
              <SelectorTip>{t('Choose view type')}</SelectorTip>
            </>
          }
          onChange={v =>
            dispatch(
              setShowLastNLevel({
                key,
                type: v as any,
                customLevel: v === 'custom' ? 3 : undefined,
              }),
            )
          }
          options={typeOptions}
          placeholder={t('Select a field')}
          allowClear
        />
        {opt.type === 'custom' && (
          <>
            <SelectorTip>{t('N levels')}</SelectorTip>
            <InputNumber
              min={1}
              max={10}
              value={opt.customLevel}
              onChange={v => {
                dispatch(
                  setShowLastNLevel({
                    key,
                    type: opt.type,
                    customLevel: v ? +v : undefined,
                  }),
                );
                // setTimeout(() => {
                //   chartsIds.forEach(id =>
                //     dispatch(renderTriggered(new Date().getTime(), id)),
                //   );

                //   chartsIds.forEach(id => dispatch(triggerQuery(true, id)));
                //   chartsIds.forEach(id =>
                //     dispatch(refreshChart(id, false, dashboardId)),
                //   );
                // }, 1000);
              }}
              placeholder={t('Select level')}
            />
          </>
        )}
      </StyledDiv>
    );

    return (
      <div>
        <StyledDiv>
          <PanelWithTooltip
            tooltip={{
              title: t(
                'Customize product title by selecting custom product level, full or short title on charts, constructor and selector',
              ),
            }}
          >
            <StyledTitleBoldSpan>
              {t('Product title settings')}
            </StyledTitleBoldSpan>
          </PanelWithTooltip>
        </StyledDiv>

        {formBlock('chartLevel', customizeOptions.chartLevel, 'Charts')}
        <CheckboxDiv>
          <Checkbox
            checked={customizeOptions.isChartsLevelOnly}
            onChange={() => dispatch(toggleOnltChartFlag())}
          />
          {t('Use for all zones')}
        </CheckboxDiv>
        {!customizeOptions.isChartsLevelOnly && (
          <>
            {formBlock(
              'selectorLevel',
              customizeOptions.selectorLevel,
              'Selectors',
            )}
            {formBlock(
              'constructorLevel',
              customizeOptions.constructorLevel,
              'Constructor',
            )}
          </>
        )}

        <StyledDivBlock>
          {bubbleCharts.map((chart: CustomChartSetting) => (
            <div key={chart.sliceId}>
              <StyledDivBlockSmall>
                <StyledTitleBoldSpan>
                  {slices?.[chart.sliceId]?.slice_name ||
                    t('Bubble chart settings')}
                </StyledTitleBoldSpan>
              </StyledDivBlockSmall>

              <StyledDivBlockSmall>
                <SelectorTip>{t('Max bubble size')}</SelectorTip>
                <Select
                  allowNewOptions
                  value={chart.maxBubbleSize ?? 25}
                  onChange={(v: number) =>
                    dispatch(
                      setChartSetting({
                        sliceId: chart.sliceId,
                        vizType: chart.vizType,
                        settings: { maxBubbleSize: Number(v) },
                      }),
                    )
                  }
                  options={[5, 10, 15, 25, 50, 75, 100].map(v => ({
                    value: v,
                    label: String(v),
                  }))}
                />
              </StyledDivBlockSmall>

              <StyledDivBlockSmall>
                <SelectorTip>{t('Total bubble limit')}</SelectorTip>
                <Select
                  allowNewOptions
                  value={chart.rowLimit ?? 50}
                  onChange={(v: number) =>
                    dispatch(
                      setChartSetting({
                        sliceId: chart.sliceId,
                        vizType: chart.vizType,
                        settings: { rowLimit: Number(v) },
                      }),
                    )
                  }
                  options={[5, 10, 25, 50, 100, 250, 500].map(v => ({
                    value: v,
                    label: String(v),
                  }))}
                />
              </StyledDivBlockSmall>
            </div>
          ))}
        </StyledDivBlock>
      </div>
    );
  },
);
