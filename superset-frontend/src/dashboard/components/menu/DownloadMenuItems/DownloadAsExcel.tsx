import React, { useState } from 'react';
import { logging, SupersetClient, t } from '@superset-ui/core';
import { useStore } from 'react-redux';
import { Menu } from 'src/components/Menu';
import { buildDashboardExcelPayload } from 'src/dashboard/util/excelExport';
import {
  LOG_ACTIONS_DASHBOARD_SAVE_TO_EXCEL,
  LOG_ACTIONS_DASHBOARD_DOWNLOAD_AS_CSV,
} from 'src/logger/LogUtils';

const FORMAT_CONFIG = {
  xlsx: { fileExt: 'xlsx', menuKey: 'download-excel', logAction: LOG_ACTIONS_DASHBOARD_SAVE_TO_EXCEL },
  csv:  { fileExt: 'zip',  menuKey: 'download-csv',   logAction: LOG_ACTIONS_DASHBOARD_DOWNLOAD_AS_CSV },
} as const;

export default function DownloadAsExcel({
  text,
  logEvent,
  addDangerToast,
  resultFormat = 'xlsx',
  ...rest
}: {
  text: string;
  addDangerToast: Function;
  logEvent?: Function;
  resultFormat?: 'xlsx' | 'csv';
}) {
  const store = useStore();
  const [isLoading, setIsLoading] = useState(false);
  const { fileExt, menuKey, logAction } = FORMAT_CONFIG[resultFormat];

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
        body: JSON.stringify({ ...result, result_format: resultFormat }),
        parseMethod: 'raw',
      });

      const response = res instanceof Response ? res : (res as any).response || res;
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${result.korus_export_info.dashboard.title}.${fileExt}`;
      a.click();
      URL.revokeObjectURL(url);

      logEvent?.(logAction);
    } catch (error) {
      logging.error(error);
      addDangerToast(t('Sorry, something went wrong. Try again later.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Menu.Item key={menuKey} disabled={isLoading} {...rest}>
      <div onClick={onSave} role="button" tabIndex={0}>
        {isLoading ? t('Loading...') : text}
      </div>
    </Menu.Item>
  );
}
