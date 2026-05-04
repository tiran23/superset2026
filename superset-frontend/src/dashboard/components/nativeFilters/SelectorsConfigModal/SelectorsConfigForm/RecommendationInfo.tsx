import React, { useMemo, useState } from 'react';
import Popover from 'src/components/Popover';
import Button from 'src/components/Button';
import { Collapse, InputNumber } from 'antd';
import { theme } from 'src/preamble';
import { t } from '@superset-ui/core';
import { useSelector } from 'react-redux';
import { calculateRecomendataion } from './utils';

export const RecommendationInfo = () => {
  const state = useSelector(state => state);
  const [{ marketsCount, periodsCount }, setSettings] = useState({
    marketsCount: 1,
    periodsCount: 52,
  });

  const { minProductsCount, resultTableSize, charts } = useMemo(
    () => calculateRecomendataion(state, marketsCount, periodsCount),
    [state, marketsCount, periodsCount],
  );
  if (!state) return null;

  const chartInfoObject = Object.entries(
    state.dashboardInfo?.position_data || {},
  )
    ?.map(([id, data]) => ({
      id: (data as any).meta?.chartId,
      name: (data as any).meta?.sliceName,
    }))
    .filter(d => d.name);

  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 14, fontWeight: 'bold', marginBottom: 8 }}>
        {t('Better use less then')} {minProductsCount.toLocaleString()}{' '}
        {t('products')}
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 8,
        }}
      >
        <div>
          {t('Markets count')}:{' '}
          <InputNumber
            value={marketsCount}
            onChange={value =>
              setSettings(settings => ({ ...settings, marketsCount: value }))
            }
          />
        </div>
        <div>
          {t('Periods count (for ungrouped)')}:{' '}
          <InputNumber
            value={periodsCount}
            onChange={value =>
              setSettings(settings => ({ ...settings, periodsCount: value }))
            }
          />
        </div>
      </div>

      <Collapse>
        <Collapse.Panel key="Info" header={t('Chart info')}>
          {' '}
          <div style={{ maxHeight: '300px', overflowY: 'scroll' }}>
            {resultTableSize?.map((item: any) => (
              <div key={item.id} style={{ marginBottom: '10px' }}>
                <div style={{ fontWeight: 'bold', fontSize: '14px' }}>
                  {' '}
                  {chartInfoObject.find(c => c.id === +item.id)?.name} -{' '}
                  {Math.floor(item.maxProducts).toLocaleString()}{' '}
                  {t('products per chart')}
                </div>
                <div>
                  {t('Row key count')}: {item.rowKeyCount}
                </div>
                {/* <div>Base facts: {item.formulaBaseFacts.join(', ')}</div> */}
                {/* <div>Max rows count: {item.maxRows?.toLocaleString()}</div> */}
                <div>
                  {t('Rows coef count')}: {item.baseRowsCount}
                </div>
                <div>
                  {t('Period is grouped')}:{' '}
                  {item.isGrouped ? t('Yes') : t('No')}
                </div>
                <div>
                  {t('Queries count')}: {item.queriesCount}
                </div>
              </div>
            ))}
          </div>
        </Collapse.Panel>
      </Collapse>
    </div>
  );
};
