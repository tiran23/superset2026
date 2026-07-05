import React, { memo, useMemo } from 'react';
import { t } from '@superset-ui/core';
import { useSelector } from 'react-redux';
import Table, { ColumnsType, TableSize } from 'src/components/Table';
import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { RootState, Slice } from 'src/dashboard/types';
import { getDashboardBiFactCodes } from './utils';

interface IDashboardBiFactRow
  extends Pick<ExternalCode, 'ext_code' | 'sdesc_ru' | 'calc_rule'> {
  key: string;
}

const columns: ColumnsType<IDashboardBiFactRow> = [
  {
    title: t('Code'),
    dataIndex: 'ext_code',
    key: 'ext_code',
    width: 160,
  },
  {
    title: t('Description'),
    dataIndex: 'sdesc_ru',
    key: 'sdesc_ru',
    width: 300,
    render: value => {
      const text = value ? String(value) : '';
      return <span title={text}>{text}</span>;
    },
  },
  {
    title: t('Calculation rule'),
    dataIndex: 'calc_rule',
    key: 'calc_rule',
    render: value => {
      const text = value ? String(value) : '';
      return <span title={text}>{text}</span>;
    },
  },
];

const DashboardBiFactsTableComponent = () => {
  const { externalCodes } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const { slices } = useSelector(
    (state: RootState) =>
      state.sliceEntities as { slices: Record<string, Slice> },
  );

  const dashboardBiFactCodes = useMemo(
    () => getDashboardBiFactCodes(slices),
    [slices],
  );

  const data = useMemo<IDashboardBiFactRow[]>(
    () =>
      externalCodes
        .filter(fact => dashboardBiFactCodes.has(fact.ext_code))
        .map(fact => ({
          key: fact.ext_code,
          ext_code: fact.ext_code,
          sdesc_ru: fact.sdesc_ru,
          calc_rule: fact.calc_rule,
        })),
    [dashboardBiFactCodes, externalCodes],
  );

  return (
    <Table
      data={data}
      columns={columns}
      size={TableSize.Small}
      usePagination={data.length > 15}
      locale={{ emptyText: t('No BI facts found for this dashboard') }}
    />
  );
};

export const DashboardBiFactsTable = memo(DashboardBiFactsTableComponent);
