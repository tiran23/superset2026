import React, { useState } from 'react';
import { logging, SupersetClient, t } from '@superset-ui/core';
import { useStore } from 'react-redux';
import { Menu } from 'src/components/Menu';
import Modal from 'src/components/Modal';
import { buildDashboardExcelPayload } from 'src/dashboard/util/excelExport';
import { LOG_ACTIONS_DASHBOARD_AI_ANALYSIS } from 'src/logger/LogUtils';

export default function RunAiAnalysis({
  text,
  logEvent,
  ...rest
}: {
  text: string;
  logEvent?: Function;
}) {
  const store = useStore();
  const [isLoading, setIsLoading] = useState(false);

  const onRun = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);

    try {
      const state = store.getState();
      const result = await buildDashboardExcelPayload(state);

      if (!result) {
        Modal.error({
          title: t('Failed to start AI analysis'),
          content: t('Failed to build export payload'),
          okText: t('Close'),
          centered: true,
        });
        return;
      }

      // без download=1 — бэк отправляет данные в AI-гейтвей, готовый отчёт
      // приходит пользователю на почту, ответа с файлом тут не будет
      await SupersetClient.post({
        url: '/api/v1/dashboard/ai_analysis',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result),
      });

      Modal.info({
        title: t('AI analysis started'),
        content: t(
          'The AI report is being generated and will be sent by email within 3–7 minutes.',
        ),
        okText: t('Got it'),
        centered: true,
      });
      logEvent?.(LOG_ACTIONS_DASHBOARD_AI_ANALYSIS);
    } catch (error) {
      logging.error(error);
      Modal.error({
        title: t('Failed to start AI analysis'),
        content: t('Sorry, something went wrong. Try again later.'),
        okText: t('Close'),
        centered: true,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Menu.Item key="run-ai-analysis" disabled={isLoading} {...rest}>
      <div onClick={onRun} role="button" tabIndex={0}>
        {isLoading ? t('Loading...') : text}
      </div>
    </Menu.Item>
  );
}
