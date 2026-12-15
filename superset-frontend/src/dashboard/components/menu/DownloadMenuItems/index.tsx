/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import React from 'react';
import { t } from '@superset-ui/core';
import { useSelector } from 'react-redux';
import { Menu } from 'src/components/Menu';
import { findPermission } from 'src/utils/findPermission';
import { RootState } from 'src/dashboard/types';
import DownloadAsImage from './DownloadAsImage';
import DownloadAsPdf from './DownloadAsPdf';
import DownloadAsExcel from './DownloadAsExcel';
import DownloadAsCsv from './DownloadAsCsv';
import DownloadAsAiAnalysis from './DownloadAsAiAnalysis';

export interface DownloadMenuItemProps {
  pdfMenuItemTitle: string;
  imageMenuItemTitle: string;
  addDangerToast: Function;
  dashboardTitle: string;
  logEvent?: Function;
}

const DownloadMenuItems = (props: DownloadMenuItemProps) => {
  const {
    pdfMenuItemTitle,
    imageMenuItemTitle,
    addDangerToast,
    dashboardTitle,
    logEvent,
    ...rest
  } = props;

  const roles = useSelector((state: RootState) => state.user?.roles);
  const canDownloadCSV = findPermission(
    'can_download_as_csv',
    'Dashboard',
    roles,
  );
  const canDownloadPDF = findPermission(
    'can_download_as_pdf',
    'Dashboard',
    roles,
  );
  const canDownloadImage = findPermission(
    'can_download_as_image',
    'Dashboard',
    roles,
  );
  const canDownloadExcel = findPermission(
    'can_download_as_excel',
    'Dashboard',
    roles,
  );
  const canAiAnalysis = findPermission('can_ai_analysis', 'Dashboard', roles);

  return (
    <Menu selectable={false}>
      {canDownloadCSV && (
        <DownloadAsCsv
          text={t('Export to CSV')}
          addDangerToast={addDangerToast}
          logEvent={logEvent}
          {...rest}
        />
      )}
      {canDownloadPDF && (
        <DownloadAsPdf
          text={pdfMenuItemTitle}
          addDangerToast={addDangerToast}
          dashboardTitle={dashboardTitle}
          logEvent={logEvent}
          {...rest}
        />
      )}
      {canDownloadImage && (
        <DownloadAsImage
          text={imageMenuItemTitle}
          addDangerToast={addDangerToast}
          dashboardTitle={dashboardTitle}
          logEvent={logEvent}
          {...rest}
        />
      )}
      {canDownloadExcel && (
        <DownloadAsExcel
          text={t('Export to Excel')}
          addDangerToast={addDangerToast}
          logEvent={logEvent}
          {...rest}
        />
      )}
      {canAiAnalysis && (
        <DownloadAsAiAnalysis
          text={t('Export to JSON')}
          addDangerToast={addDangerToast}
          logEvent={logEvent}
          {...rest}
        />
      )}
    </Menu>
  );
};

export default DownloadMenuItems;
