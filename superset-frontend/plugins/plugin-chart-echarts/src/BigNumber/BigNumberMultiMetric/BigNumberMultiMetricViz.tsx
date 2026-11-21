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
import React, { MouseEvent } from 'react';
import { computeMaxFontSize, styled, t, useTheme } from '@superset-ui/core';
import { BigNumberMultiMetricVizProps, MetricCell } from './types';

// narrower cards stack the secondary numbers instead of placing them side by side
const MIN_SECONDARY_WIDTH = 120;
// horizontal padding of the card, px; keeps numbers off the tile border
const PADDING_X = 12;
// gap between the two secondary columns, in theme grid units
const COLUMN_GAP_UNITS = 4;
const LABEL_LINE_HEIGHT = 1.3;

// a tile too short for the layout clips instead of shrinking numbers below minSize;
// a number too long for its width still shrinks to fit rather than being cut mid-digits
const fitFontSize = (
  text: string,
  maxWidth: number,
  maxHeight: number,
  fontFamily: string,
  minSize: number,
) =>
  computeMaxFontSize({
    text,
    maxWidth: Math.max(maxWidth, 1),
    maxHeight: Math.max(maxHeight, minSize),
    style: { fontFamily },
  });

const hasArrow = (
  cell: MetricCell,
): cell is MetricCell & { change: 'up' | 'down' } =>
  cell.change === 'up' || cell.change === 'down';

// two extra digits reserve room for the arrow and its gap (0.8em) when fitting the font
const measuredText = (cell: MetricCell) =>
  hasArrow(cell) ? `${cell.text}00` : cell.text;

const ChangeArrow = ({ direction }: { direction: 'up' | 'down' }) => (
  <svg
    className="arrow"
    role="img"
    aria-label={direction === 'up' ? t('Increase') : t('Decrease')}
    viewBox="0 0 10 10"
    width="0.6em"
    height="0.6em"
  >
    <path
      d={direction === 'up' ? 'M5 1 9 9H1z' : 'M5 9 1 1h8z'}
      fill="currentColor"
    />
  </svg>
);

const MetricBlock = ({
  cell,
  fontSize,
}: {
  cell: MetricCell;
  fontSize: number;
}) => (
  <div className="cell">
    <div className="metric-label" title={cell.label}>
      {cell.label}
    </div>
    <div
      className={['number', cell.change].filter(Boolean).join(' ')}
      style={{ fontSize }}
    >
      {cell.text}
      {hasArrow(cell) && <ChangeArrow direction={cell.change} />}
    </div>
  </div>
);

const Card = styled.div`
  ${({ theme }) => `
    font-family: ${theme.typography.families.sansSerif};
    display: flex;
    flex-direction: column;
    /* safe: content taller than the card is clipped at the bottom, keeping the main label */
    justify-content: safe center;
    gap: ${theme.gridUnit * 3}px;
    padding: 0 ${PADDING_X}px;
    box-sizing: border-box;
    overflow: hidden;

    .cell {
      display: flex;
      flex-direction: column;
      gap: ${theme.gridUnit}px;
      min-width: 0;
    }

    /* not .label: the global bootstrap rule of that name centers and pads it */
    .metric-label {
      font-size: ${theme.typography.sizes.m}px;
      line-height: ${LABEL_LINE_HEIGHT};
      color: ${theme.colors.grayscale.base};
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .number {
      line-height: 1;
      white-space: nowrap;
      color: ${theme.colors.grayscale.dark1};
      display: flex;
      align-items: center;
      gap: 0.2em;
    }

    .number.up {
      color: ${theme.colors.success.dark1};
    }

    .number.down {
      color: ${theme.colors.error.base};
    }

    .secondary {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: ${theme.gridUnit * 3}px ${theme.gridUnit * COLUMN_GAP_UNITS}px;
    }

    .secondary.stacked {
      grid-template-columns: 1fr;
    }
  `}
`;

function BigNumberMultiMetricViz({
  width,
  height,
  cells,
  headerFontSize,
  secondaryFontSize,
  onContextMenu,
  refs,
}: BigNumberMultiMetricVizProps) {
  const theme = useTheme();
  const fontFamily = theme.typography.families.sansSerif;
  const [main, ...secondary] = cells;
  const innerWidth = width - 2 * PADDING_X;
  const columnWidth = (innerWidth - theme.gridUnit * COLUMN_GAP_UNITS) / 2;
  const stacked = columnWidth < MIN_SECONDARY_WIDTH;
  const secondaryWidth = stacked ? innerWidth : columnWidth;

  // labels take fixed room; number sizes are shares of the card height and shrink together to fit
  const secondaryRows = stacked
    ? secondary.length
    : Math.min(secondary.length, 1);
  const rows = 1 + secondaryRows;
  const labelRow =
    theme.typography.sizes.m * LABEL_LINE_HEIGHT + theme.gridUnit;
  const freeHeight = height - rows * labelRow - (rows - 1) * theme.gridUnit * 3;
  const numbersHeight =
    height * (headerFontSize + secondaryRows * secondaryFontSize);
  // a zero-height tile (hidden tab, first layout pass) would give 0 / 0, and the font fitting loops on NaN
  const scale =
    numbersHeight > 0
      ? Math.min(1, Math.max(freeHeight, 0) / numbersHeight)
      : 0;

  const mainSize = main
    ? fitFontSize(
        measuredText(main),
        innerWidth,
        height * headerFontSize * scale,
        fontFamily,
        theme.typography.sizes.s,
      )
    : 0;
  // secondary numbers share one size so they read as equals
  const secondarySize = secondary.length
    ? Math.min(
        ...secondary.map(cell =>
          fitFontSize(
            measuredText(cell),
            secondaryWidth,
            height * secondaryFontSize * scale,
            fontFamily,
            theme.typography.sizes.s,
          ),
        ),
      )
    : 0;

  const handleContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    if (onContextMenu) {
      e.preventDefault();
      onContextMenu(e.nativeEvent.clientX, e.nativeEvent.clientY);
    }
  };

  return (
    <Card
      ref={refs.divRef}
      style={{ width, height }}
      onContextMenu={handleContextMenu}
    >
      {main && <MetricBlock cell={main} fontSize={mainSize} />}
      {secondary.length > 0 && (
        <div className={stacked ? 'secondary stacked' : 'secondary'}>
          {secondary.map(cell => (
            <MetricBlock key={cell.id} cell={cell} fontSize={secondarySize} />
          ))}
        </div>
      )}
    </Card>
  );
}

export default BigNumberMultiMetricViz;
