import React from 'react';
import { styled, t } from '@superset-ui/core';
import Table, { TableSize } from 'src/components/Table';

const BiFactsTableWrapper = styled.div`
  .ant-table-tbody > tr > td {
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
    vertical-align: top;
  }
`;

interface IDashboardBiFactsTableComponentProps {
  data: any;
  columns: any;
}

const DashboardBiFactsTableComponent = ({
  data,
  columns,
}: IDashboardBiFactsTableComponentProps) => (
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

export const DashboardBiFactsTable = DashboardBiFactsTableComponent;
