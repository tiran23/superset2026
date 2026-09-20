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
import { styled, t, useTheme } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import { Tooltip } from 'src/components/Tooltip';

export interface FixedPeriodAlertProps {
  height?: number;
}

const MIN_ICON_SIZE = 24;
const MAX_ICON_SIZE = 96;

const Container = styled.div<{ height?: number }>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: ${p => p.height}px;
`;

/**
 * Отображается вместо данных графика, когда бэк вернул
 * fixed_period_available: false — фиксированный период графика недоступен.
 */
export default function FixedPeriodAlert({ height }: FixedPeriodAlertProps) {
  const theme = useTheme();
  // иконка масштабируется по высоте графика, чтобы не переполнять мелкие плитки
  const iconSize = Math.min(
    MAX_ICON_SIZE,
    Math.max(MIN_ICON_SIZE, Math.floor((height ?? 0) / 3)),
  );

  return (
    <Container height={height} data-test="fixed-period-alert">
      <Tooltip title={t('Data is not available for the selected period')}>
        <Icons.AlertSolid
          iconColor={theme.colors.grayscale.light1}
          css={{ fontSize: iconSize }}
        />
      </Tooltip>
    </Container>
  );
}
