import React, { memo, useContext, useMemo } from 'react';
import { styled, t } from '@superset-ui/core';
import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { useSelector } from 'react-redux';
import { RootState, Slice } from 'src/dashboard/types';
import { resolveAllBiFacts } from 'src/biFacts/resolveFactDependencies';
import { factsApplier } from 'src/dashboard/features/facts/applyFactSwaps';
import { DashboardBiFactsReadinessContext } from 'src/dashboard/containers/DashboardPage';
import Table, { ColumnsType, TableSize } from '../Table';
import { DashboardBiFactRow } from './types';
import { getDashboardBiFactCodes } from './utils';

const BiFactsTableWrapper = styled.div`
  .ant-table-tbody > tr > td {
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
    vertical-align: top;
    user-select: text;
    -webkit-user-select: text;
  }
`;

const WrappedCellText = styled.span`
  display: block;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  user-select: text;
  -webkit-user-select: text;
`;

const renderWrappedText = (value?: React.ReactNode) => {
  const text = value ? String(value) : '';
  return <WrappedCellText title={text}>{text}</WrappedCellText>;
};

const columns: ColumnsType<DashboardBiFactRow> = [
  {
    title: t('Description'),
    dataIndex: 'sdesc_ru',
    key: 'sdesc_ru',
    width: 120,
    render: renderWrappedText,
  },
  {
    title: t('Long desc RU'),
    dataIndex: 'ldesc_ru',
    key: 'ldesc_ru',
    width: 260,
    render: renderWrappedText,
  },
  {
    title: t('Calculation rule RU'),
    dataIndex: 'calc_rule_ru',
    key: 'calc_rule_ru',
    render: renderWrappedText,
  },
  {
    title: t('Definition'),
    dataIndex: 'definition',
    key: 'definition',
    render: renderWrappedText,
  },
];

const DashboardBiFactsTableComponent = () => {
  const isBiFactsReady = useContext(DashboardBiFactsReadinessContext);

  const { externalCodes } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const { slices } = useSelector(
    (state: RootState) =>
      state.sliceEntities as { slices: Record<string, Slice> },
  );

  // явно используем уже имеющуюся логику от factsApplier
  const facts = useSelector((state: RootState) => state.facts);
  const dashboardBiFactCodes = useMemo(() => {
    const effectiveSlices = Object.fromEntries(
      Object.entries(slices).map(([id, slice]) => [
        id,
        {
          ...slice,
          form_data: factsApplier(
            { ...slice.form_data, slice_id: slice.slice_id },
            facts,
          ),
        },
      ]),
    );
    return getDashboardBiFactCodes(effectiveSlices);
  }, [slices, facts]);

  const allRequiresCodes = useMemo(
    () => resolveAllBiFacts(dashboardBiFactCodes, externalCodes),
    [dashboardBiFactCodes, externalCodes],
  );

  const data = useMemo<DashboardBiFactRow[]>(() => {
    const factsByCode = new Map(
      externalCodes.map(fact => [fact.ext_code, fact] as const),
    );

    return Array.from(allRequiresCodes)
      .map(code => factsByCode.get(code))
      .filter((fact): fact is ExternalCode => Boolean(fact))
      .map(fact => ({
        sdesc_ru: fact.sdesc_ru,
        ldesc_ru: fact.ldesc_ru,
        calc_rule_ru: fact.calc_rule_ru,
        definition: fact.definition,
      }));
  }, [allRequiresCodes, externalCodes]);

  if (!isBiFactsReady)
    return (
      <BiFactsTableWrapper>
        <Table
          data={[]}
          columns={columns}
          size={TableSize.Small}
          usePagination={false}
          loading
          locale={{ emptyText: t('Loading BI facts…') }}
        />
      </BiFactsTableWrapper>
    );

  return (
    <BiFactsTableWrapper>
      <Table
        data={data}
        columns={columns}
        size={TableSize.Small}
        usePagination={data.length > 15}
        locale={{ emptyText: t('No BI facts found for this dashboard') }}
      />
    </BiFactsTableWrapper>
  );
};

export const DashboardBiFactsTable = memo(DashboardBiFactsTableComponent);
