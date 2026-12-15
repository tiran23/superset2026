import {
  FeatureFlag,
  isFeatureEnabled,
  SupersetClient,
} from '@superset-ui/core';
import { getChartDataRequest } from 'src/components/Chart/chartAction';
import { factsDataApplier } from 'src/components/Chart/factsUtils/factsDataApplier';
import { buildV1ChartDataPayload } from 'src/explore/exploreUtils';
import { waitForAsyncData } from 'src/middleware/asyncEvent';
import buildCsvRawPayload from './buildCsvRawPayload';
import { addCsvRawColumns } from './constants';

const download = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.csv`;
  link.click();
  URL.revokeObjectURL(url);
};

export default async function exportCsvRaw({
  formData,
  ownState = {},
  stateForExcel,
  dashboardId,
  fileName,
}: {
  formData: any;
  ownState?: any;
  stateForExcel: any;
  dashboardId: number;
  fileName: string;
}) {
  const colsToDrop = Array.isArray(formData.column_index_config)
    ? formData.column_index_config
        .filter((column: any) => column.hideColumn)
        .map((column: any) => column.columnIndex)
    : formData.colsToDrop;
  const csvFormData = {
    ...formData,
    colsToDrop,
    csvRawExport: true,
    is_export: true,
    export_format: 'csv',
  };

  const response = await getChartDataRequest({
    formData: csvFormData,
    resultFormat: 'json',
    resultType: 'full',
    force: false,
    method: 'POST',
    requestParams: {},
    ownState,
  });
  let json: any = response?.json;
  if (
    isFeatureEnabled(FeatureFlag.GlobalAsyncQueries) &&
    response?.response?.status === 202
  ) {
    json = { result: await waitForAsyncData(json?.result ?? json) };
  }

  // тот же запрос, что ушёл на бэк: factsDataApplier читает из него метрики и колонки
  const query = addCsvRawColumns(
    buildV1ChartDataPayload({
      formData: csvFormData,
      resultFormat: 'json',
      resultType: 'full',
      force: false,
      setDataMask: () => {},
      ownState,
    }),
    csvFormData,
  );
  const applied = await factsDataApplier(
    csvFormData,
    json,
    stateForExcel,
    query,
    { collectRawRows: true },
  );

  const payload = buildCsvRawPayload({
    formData: csvFormData,
    results: applied?.result || [],
    queries: query.queries,
    stateForExcel,
    dashboardId,
    fileName,
  });

  const res: any = await SupersetClient.post({
    url: '/api/v1/chart/raw_csv',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    parseMethod: 'raw',
  });
  const raw = res instanceof Response ? res : res?.response || res;
  download(await raw.blob(), fileName);
}
