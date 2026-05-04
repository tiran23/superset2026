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
import React, { useMemo, useState } from 'react';
import {
  ChartDataResponseResult,
  useTheme,
  t,
  GenericDataType,
  getMetricLabel,
} from '@superset-ui/core';

import {
  COLUMN_NAME_ALIASES,
  ControlComponentProps,
} from '@superset-ui/chart-controls';
import ColumnConfigItem from './ColumnConfigItem';
import {
  ColumnConfigInfo,
  ColumnConfig,
  ColumnConfigFormLayout,
} from './types';
import { DEFAULT_CONFIG_FORM_LAYOUT } from './constants';
import ControlHeader from '../../ControlHeader';

export type NumberFormatConfigControlProps<T extends ColumnConfig> =
  ControlComponentProps<Record<string, T>> & {
    queryResponse?: ChartDataResponseResult;
    configFormLayout?: ColumnConfigFormLayout;
    appliedColumnNames?: string[];
    width?: number | string;
    height?: number | string;
  };

/**
 * Max number of columns to show by default.
 */
const MAX_NUM_COLS = 10;

/**
 * Add per-column config to queried results.
 */
export default function NumberFormatConfigControl<T extends ColumnConfig>({
  queryResponse = [],
  metrics = [],
  appliedColumnNames = [],
  x_axis,
  value,
  onChange,
  configFormLayout = DEFAULT_CONFIG_FORM_LAYOUT,
  width,
  height,
  groupby,
  ...props
}: NumberFormatConfigControlProps<T>) {
  const queryResponseList = queryResponse || [];
  const metricsCollection = metrics || [];

  const colnames_all = [];
  const coltypes_all = [];

  queryResponseList.forEach((query, index) => {
    const queryColnames = [];
    const queryColtypes = [];

    const { colnames = [], coltypes = [] } = query || {};
    const currentCollection = metricsCollection[index]?.metrics || [];
    const collectionLabels = currentCollection.map(getMetricLabel);
    const isMultiMetrics = !groupby || groupby.length === 0;

    if (!Array.isArray(colnames) || !Array.isArray(coltypes)) {
      colnames_all.push([]);
      coltypes_all.push([]);
      return;
    }

    if (isMultiMetrics) {
      colnames.forEach((colname, i) => {
        const includesMetric = collectionLabels.some(
          label => colname && colname.includes(label),
        );
        if (includesMetric && coltypes[i] !== undefined) {
          queryColnames.push(colname);
          queryColtypes.push(coltypes[i]);
        }
      });
    } else {
      const metricLabel = collectionLabels[0];
      if (metricLabel) {
        colnames.forEach((colname, i) => {
          if (colname && colname !== x_axis && coltypes[i] !== undefined) {
            const newColName = `${metricLabel}, ${colname}`;
            queryColnames.push(newColName);
            queryColtypes.push(coltypes[i]);
          }
        });
      }
    }

    colnames_all.push(queryColnames);
    coltypes_all.push(queryColtypes);
  });

  const colnamesFlat = colnames_all.flat();
  const coltypesFlat = coltypes_all.flat();

  const colnamesUnique = [];
  const coltypesUnique = [];

  colnamesFlat.forEach((colname, index) => {
    if (colname && !colnamesUnique.includes(colname)) {
      colnamesUnique.push(colname);
      coltypesUnique.push(coltypesFlat[index]);
    }
  });

  let colnames: string[] = [];
  let coltypes: GenericDataType[] = [];

  if (appliedColumnNames.length === 0) {
    colnames = colnamesUnique || [];
    coltypes = coltypesUnique || [];
  } else {
    const appliedCol = new Set(appliedColumnNames);
    colnamesUnique?.forEach((col, idx) => {
      if (col && appliedCol.has(col)) {
        colnames.push(col);
        coltypes.push(coltypesUnique?.[idx] as GenericDataType);
      }
    });
  }
  const theme = useTheme();
  const columnConfigs = useMemo(() => {
    const configs: Record<string, ColumnConfigInfo> = {};
    colnames?.forEach((col, idx) => {
      configs[col] = {
        name: COLUMN_NAME_ALIASES[col] || col,
        type: coltypes?.[idx],
        config: value?.[col] || {},
      };
    });
    return configs;
  }, [value, colnames, coltypes]);
  const [showAllColumns, setShowAllColumns] = useState(false);

  const getColumnInfo = (col: string) => columnConfigs[col] || {};
  const setColumnConfig = (col: string, config: T) => {
    if (onChange) {
      // Only keep configs for known columns
      const validConfigs: Record<string, T> =
        colnames && value
          ? Object.fromEntries(
              Object.entries(value).filter(([key]) => colnames.includes(key)),
            )
          : { ...value };
      onChange({
        ...validConfigs,
        [col]: config,
      });
    }
  };

  if (!colnames || colnames.length === 0) return null;

  const needShowMoreButton = colnames.length > MAX_NUM_COLS + 2;
  const cols =
    needShowMoreButton && !showAllColumns
      ? colnames.slice(0, MAX_NUM_COLS)
      : colnames;

  return (
    <>
      <ControlHeader {...props} />
      <div
        css={{
          border: `1px solid ${theme.colors.grayscale.light2}`,
          borderRadius: theme.gridUnit,
        }}
      >
        {cols.map(col => (
          <ColumnConfigItem
            key={col}
            column={getColumnInfo(col)}
            onChange={config => setColumnConfig(col, config as T)}
            configFormLayout={configFormLayout}
            width={width}
            height={height}
          />
        ))}
        {needShowMoreButton && (
          <div
            role="button"
            tabIndex={-1}
            css={{
              padding: theme.gridUnit * 2,
              textAlign: 'center',
              cursor: 'pointer',
              textTransform: 'uppercase',
              fontSize: theme.typography.sizes.xs,
              color: theme.colors.text.label,
              ':hover': {
                backgroundColor: theme.colors.grayscale.light4,
              },
            }}
            onClick={() => setShowAllColumns(!showAllColumns)}
          >
            {showAllColumns ? (
              <>
                <i className="fa fa-angle-up" /> &nbsp; {t('Show less columns')}
              </>
            ) : (
              <>
                <i className="fa fa-angle-down" /> &nbsp;
                {t('Show all columns')}
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}