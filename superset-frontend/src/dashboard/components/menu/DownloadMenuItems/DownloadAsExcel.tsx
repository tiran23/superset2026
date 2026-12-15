import React, { useState } from 'react';
import { logging, SupersetClient, t } from '@superset-ui/core';
import { useStore } from 'react-redux';
import { Menu } from 'src/components/Menu';
import { buildDashboardExcelPayload } from 'src/dashboard/util/excelExport';
import { useBusinessEventLogger } from 'src/dashboard/util/businessLogging';

export default function DownloadAsExcel({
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

  const onSaveToExcel = async (e: React.MouseEvent) => {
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

      // Логи для отладки
      console.log('[Save to Excel] Full payload:', result);
      console.log(
        '[Save to Excel] dashboard_name:',
        result.korus_export_info.dashboard.title,
      );
      console.log('[Save to Excel] charts count:', result.payload.length);
      result.payload.forEach((item, i) => {
        console.log(
          `[Save to Excel] Chart ${i + 1}:`,
          item.korus_export_info?.chart?.title,
          '| viz_type:',
          item.form_data.viz_type,
          '| useFacts:',
          item.form_data.useFacts,
          '| json rows:',
          Array.isArray(item.json?.result)
            ? item.json.result.length
            : item.json?.length ?? 0,
        );
      });

      const res = await SupersetClient.post({
        url: '/api/v1/dashboard/client_data',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result),
        parseMethod: 'raw',
      });

      const response =
        res instanceof Response ? res : (res as any).response || res;
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${result.korus_export_info.dashboard.title}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);

      logBusinessEvent('export', { export_format: 'xlsx' });
      logEvent?.('dashboard_save_to_excel');
    } catch (error) {
      logging.error(error);
      addDangerToast(t('Sorry, something went wrong. Try again later.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Menu.Item key="download-excel" disabled={isLoading} {...rest}>
      <div onClick={onSaveToExcel} role="button" tabIndex={0}>
        {isLoading ? t('Loading...') : text}
      </div>
    </Menu.Item>
  );
}
