import React, { useState } from 'react';
import { logging, SupersetClient, t } from '@superset-ui/core';
import { useStore } from 'react-redux';
import { Menu } from 'src/components/Menu';
import { buildDashboardExcelPayload } from 'src/dashboard/util/excelExport';
import { LOG_ACTIONS_DASHBOARD_AI_ANALYSIS } from 'src/logger/LogUtils';

export default function DownloadAsAiAnalysis({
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

      // ?download=1 — скачать JSON; без параметра бэк будет слать в AI-гейтвей
      const res = await SupersetClient.post({
        url: '/api/v1/dashboard/ai_analysis?download=1',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result),
      });

      const blob = new Blob([JSON.stringify(res.json.result, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${result.korus_export_info.dashboard.title}_ai_analysis.json`;
      a.click();
      URL.revokeObjectURL(url);

      logEvent?.(LOG_ACTIONS_DASHBOARD_AI_ANALYSIS);
    } catch (error) {
      logging.error(error);
      addDangerToast(t('Sorry, something went wrong. Try again later.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Menu.Item key="download-ai-analysis" disabled={isLoading} {...rest}>
      <div onClick={onSave} role="button" tabIndex={0}>
        {isLoading ? t('Loading...') : text}
      </div>
    </Menu.Item>
  );
}
