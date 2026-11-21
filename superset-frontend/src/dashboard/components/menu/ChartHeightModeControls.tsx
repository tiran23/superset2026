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
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { css, styled, t } from '@superset-ui/core';
import { Input } from 'src/components/Input';
import Icons from 'src/components/Icons';
import PopoverDropdown, {
  OnChangeHandler,
} from 'src/components/PopoverDropdown';
import {
  CHART_HEIGHT_MODE_GRID,
  CHART_HEIGHT_MODE_PERCENT,
  CHART_HEIGHT_PERCENT_DEFAULT,
  GRID_BASE_UNIT,
} from 'src/dashboard/util/constants';

type HeightMode =
  | typeof CHART_HEIGHT_MODE_GRID
  | typeof CHART_HEIGHT_MODE_PERCENT;

export type ChartHeightMetaUpdate = {
  heightMode: HeightMode;
  heightPercent?: number;
};

interface ChartHeightModeControlsProps {
  id: string;
  heightMode?: HeightMode;
  heightPercent?: number;
  /** Current grid-unit height — used to seed % when switching modes */
  gridHeight: number;
  viewportHeight: number;
  /** Resolved container height in px (edit/view preview) */
  previewHeightPx?: number;
  onChange: (update: ChartHeightMetaUpdate) => void;
}

const Panel = styled.div<{ $isPercent: boolean }>`
  ${({ theme, $isPercent }) => css`
    position: absolute;
    z-index: 100;
    /* Keep clear of slice title (top-left) and delete hover menu (top-right) */
    bottom: ${theme.gridUnit}px;
    left: ${theme.gridUnit}px;
    right: auto;
    max-width: calc(100% - ${theme.gridUnit * 2}px);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${theme.gridUnit}px;
    padding: ${theme.gridUnit}px ${theme.gridUnit * 2}px;
    border-radius: ${theme.borderRadius}px;
    background: ${theme.colors.grayscale.light5};
    border: 1px solid
      ${$isPercent ? theme.colors.success.base : theme.colors.grayscale.light2};
    box-shadow: 0 1px 4px ${theme.colors.grayscale.light2};
    pointer-events: auto;
  `}
`;

const ModeBadge = styled.span<{ $isPercent: boolean }>`
  ${({ theme, $isPercent }) => css`
    display: inline-flex;
    align-items: center;
    gap: ${theme.gridUnit}px;
    padding: ${theme.gridUnit / 2}px ${theme.gridUnit * 2}px;
    border-radius: ${theme.borderRadius}px;
    font-size: ${theme.typography.sizes.s}px;
    font-weight: ${theme.typography.weights.bold};
    line-height: 1.2;
    white-space: nowrap;
    color: ${theme.colors.grayscale.light5};
    background: ${$isPercent
      ? theme.colors.success.base
      : theme.colors.grayscale.base};
  `}
`;

const ControlsRow = styled.div`
  ${({ theme }) => css`
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: ${theme.gridUnit * 2}px;
    margin-left: auto;
  `}
`;

const PercentField = styled.div`
  ${({ theme }) => css`
    display: inline-flex;
    align-items: center;
    gap: ${theme.gridUnit}px;
  `}
`;

const PercentInput = styled(Input)`
  ${({ theme }) => css`
    width: ${theme.gridUnit * 24}px;
    height: ${theme.gridUnit * 6}px;
  `}
`;

const ApplyButton = styled.button`
  ${({ theme }) => css`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: ${theme.gridUnit * 6}px;
    height: ${theme.gridUnit * 6}px;
    padding: 0;
    border: 1px solid ${theme.colors.grayscale.light2};
    border-radius: ${theme.borderRadius}px;
    background: ${theme.colors.grayscale.light5};
    color: ${theme.colors.success.base};
    cursor: pointer;

    &:hover:not(:disabled) {
      border-color: ${theme.colors.success.base};
      background: ${theme.colors.success.light2};
    }

    &:disabled {
      color: ${theme.colors.grayscale.light1};
      cursor: not-allowed;
    }
  `}
`;

const modeOptions = [
  { value: CHART_HEIGHT_MODE_GRID, label: t('px (grid)') },
  { value: CHART_HEIGHT_MODE_PERCENT, label: t('%') },
];

function seedHeightPercent(gridHeight: number, viewportHeight: number): number {
  if (viewportHeight <= 0) {
    return CHART_HEIGHT_PERCENT_DEFAULT;
  }
  const px = gridHeight * GRID_BASE_UNIT;
  const pct = Math.round((px / viewportHeight) * 100);
  return Math.min(Math.max(pct, 1), 100);
}

function formatBadgeLabel(
  heightMode: HeightMode,
  heightPercent: number | undefined,
  gridHeight: number,
  previewHeightPx?: number,
): string {
  if (heightMode === CHART_HEIGHT_MODE_PERCENT) {
    const pct = heightPercent ?? CHART_HEIGHT_PERCENT_DEFAULT;
    if (previewHeightPx != null && Number.isFinite(previewHeightPx)) {
      return t('%s%% · %spx', pct, previewHeightPx);
    }
    return t('%s%% of viewport', pct);
  }
  if (previewHeightPx != null && Number.isFinite(previewHeightPx)) {
    return t('%spx (grid %s)', previewHeightPx, gridHeight);
  }
  const safeGrid =
    typeof gridHeight === 'number' && Number.isFinite(gridHeight)
      ? gridHeight
      : 0;
  const px = safeGrid * GRID_BASE_UNIT;
  return t('%spx (grid %s)', px, safeGrid);
}

function resolveAppliedPercent(heightPercent?: number): number {
  return heightPercent ?? CHART_HEIGHT_PERCENT_DEFAULT;
}

const ChartHeightModeControls: React.FC<ChartHeightModeControlsProps> = ({
  id,
  heightMode = CHART_HEIGHT_MODE_GRID,
  heightPercent,
  gridHeight,
  viewportHeight,
  previewHeightPx,
  onChange,
}) => {
  const isPercent = heightMode === CHART_HEIGHT_MODE_PERCENT;
  const appliedPercent = resolveAppliedPercent(heightPercent);
  const [draftPercent, setDraftPercent] = useState(String(appliedPercent));

  useEffect(() => {
    setDraftPercent(String(resolveAppliedPercent(heightPercent)));
  }, [heightPercent, heightMode]);

  const parsedDraft = useMemo(() => {
    const raw = Number(draftPercent);
    if (!Number.isFinite(raw)) return null;
    return Math.max(raw, 1);
  }, [draftPercent]);

  const canApply = parsedDraft != null && parsedDraft !== appliedPercent;

  const handleModeChange: OnChangeHandler = useCallback(
    value => {
      const nextMode = value as HeightMode;
      if (nextMode === CHART_HEIGHT_MODE_PERCENT) {
        const nextPercent =
          heightPercent ?? seedHeightPercent(gridHeight, viewportHeight);
        setDraftPercent(String(nextPercent));
        onChange({
          heightMode: nextMode,
          heightPercent: nextPercent,
        });
      } else {
        onChange({ heightMode: nextMode });
      }
    },
    [gridHeight, heightPercent, onChange, viewportHeight],
  );

  const handleDraftChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      setDraftPercent(event.target.value);
    },
    [],
  );

  const handleApply = useCallback(() => {
    if (parsedDraft == null || parsedDraft === appliedPercent) return;
    onChange({
      heightMode: CHART_HEIGHT_MODE_PERCENT,
      heightPercent: parsedDraft,
    });
  }, [appliedPercent, onChange, parsedDraft]);

  const handleDraftKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleApply();
      }
    },
    [handleApply],
  );

  const stopDrag = useCallback(
    (event: React.MouseEvent | React.PointerEvent) => {
      event.stopPropagation();
    },
    [],
  );

  return (
    <Panel
      $isPercent={isPercent}
      data-test="chart-height-mode-controls"
      onMouseDown={stopDrag}
      onPointerDown={stopDrag}
      onClick={stopDrag}
    >
      <ModeBadge $isPercent={isPercent} data-test="chart-height-mode-badge">
        {isPercent ? t('HEIGHT %') : t('HEIGHT px')}
        <span>·</span>
        <span>
          {formatBadgeLabel(
            heightMode,
            heightPercent,
            gridHeight,
            previewHeightPx,
          )}
        </span>
      </ModeBadge>
      <ControlsRow>
        <PopoverDropdown
          id={`${id}-height-mode`}
          options={modeOptions}
          value={heightMode}
          onChange={handleModeChange}
        />
        {isPercent && (
          <PercentField>
            <PercentInput
              type="number"
              min={1}
              value={draftPercent}
              onChange={handleDraftChange}
              onKeyDown={handleDraftKeyDown}
              aria-label={t('Chart height percent')}
            />
            <span>%</span>
            <ApplyButton
              type="button"
              disabled={!canApply}
              onClick={handleApply}
              aria-label={t('Apply chart height percent')}
              data-test="chart-height-percent-apply"
              title={t('Apply')}
            >
              <Icons.Check iconSize="xxl" />
            </ApplyButton>
          </PercentField>
        )}
      </ControlsRow>
    </Panel>
  );
};

export default ChartHeightModeControls;
