import React, { useState } from 'react';
import { logging, SupersetClient, t } from '@superset-ui/core';
import { useStore } from 'react-redux';
import { Menu } from 'src/components/Menu';
import { buildDashboardExcelPayload } from 'src/dashboard/util/excelExport';
import { LOG_ACTIONS_DASHBOARD_DOWNLOAD_AS_CSV } from 'src/logger/LogUtils';
import { useBusinessEventLogger } from 'src/dashboard/util/businessLogging';

export default function DownloadAsCsv({
  text,
  logEvent,
  addDangerToast,
  ...rest
}: {
  text: string;
  addDangerToast: Function;
  logEvent?: Function;
}) {
  const store = useStore();
  const logBusinessEvent = useBusinessEventLogger();
  const [isLoading, setIsLoading] = useState(false);

  const onSave = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);

    try {
      const state = store.getState();
      const result = await buildDashboardExcelPayload(state);

      if (!result) {
        addDangerToast(t('Failed to build export payload'));
        return;
      }

      const res = await SupersetClient.post({
        url: '/api/v1/dashboard/client_data',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...result, result_format: 'csv' }),
        parseMethod: 'raw',
      });

      const response =
        res instanceof Response ? res : (res as any).response || res;
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${result.korus_export_info.dashboard.title}.zip`;
      a.click();
      URL.revokeObjectURL(url);

      logBusinessEvent('export', { export_format: 'csv' });
      logEvent?.(LOG_ACTIONS_DASHBOARD_DOWNLOAD_AS_CSV);
    } catch (error) {
      logging.error(error);
      addDangerToast(t('Sorry, something went wrong. Try again later.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Menu.Item key="download-csv" disabled={isLoading} {...rest}>
      <div onClick={onSave} role="button" tabIndex={0}>
        {isLoading ? t('Loading...') : text}
      </div>
    </Menu.Item>
  );
}
