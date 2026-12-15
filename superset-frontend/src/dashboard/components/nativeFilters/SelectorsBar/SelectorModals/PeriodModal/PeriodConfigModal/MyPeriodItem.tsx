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
import Popover from 'src/components/Popover';
import { Tooltip } from 'src/components/Tooltip';
import { PeriodOption } from 'src/dashboard/features/selectors/types';
import { StyledButton } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/SelectorsSetBody/style';
import { formatCustomPeriodRange } from '../../utils';

const LABEL_TOOLTIP_THRESHOLD = 60;

const StyledContainer = styled.div<{ isSelected: boolean }>`
  ${({ theme, isSelected }) => `
    background: ${
      isSelected ? theme.colors.primary.light3 : theme.colors.grayscale.light4
    };
    transition: all 0.3s;
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    padding: ${theme.gridUnit * 0.5}px ${theme.gridUnit * 2}px;
    border-radius: ${theme.gridUnit}px;
    :hover {
      background: ${
        isSelected ? theme.colors.primary.light3 : theme.colors.grayscale.light3
      };
    }
  `}
`;

const PeriodLabel = styled.div`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ScopeLabel = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.base};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  white-space: nowrap;
`;

const ButtonsContainer = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: ${({ theme }) => theme.gridUnit}px;
  margin-left: ${({ theme }) => theme.gridUnit * 2}px;
`;

const PeriodDates = styled.span`
  white-space: nowrap;
`;

interface Props {
  option: PeriodOption;
  isSelected: boolean;
  isWeekMode: boolean;
  onApply: (option: PeriodOption) => void;
  onDelete: (option: PeriodOption) => void;
}

const MyPeriodItem = ({
  option,
  isSelected,
  isWeekMode,
  onApply,
  onDelete,
}: Props) => {
  const theme = useTheme();

  return (
    <StyledContainer isSelected={isSelected}>
      <Tooltip
        title={
          option.label.length > LABEL_TOOLTIP_THRESHOLD ? option.label : null
        }
        placement="topLeft"
        mouseEnterDelay={0.5}
        overlayInnerStyle={{ borderRadius: theme.gridUnit }}
      >
        <PeriodLabel>{option.label}</PeriodLabel>
        <ScopeLabel>
          {option.scope === 'base'
            ? t('All databases of this type')
            : t('This order')}
        </ScopeLabel>
      </Tooltip>
      <ButtonsContainer>
        <StyledButton buttonStyle="link" onClick={() => onApply(option)}>
          <Icons.SendOutlined iconSize="l" />
        </StyledButton>
        <Popover
          content={
            <PeriodDates>
              {formatCustomPeriodRange(String(option.value), isWeekMode)}
            </PeriodDates>
          }
          trigger={['click']}
          placement="bottomLeft"
          align={{ offset: [-theme.gridUnit * 1.5, -theme.gridUnit * 1.5] }}
          getPopupContainer={trigger => trigger.parentElement || document.body}
        >
          <div>
            <StyledButton buttonStyle="link">
              <Icons.EyeOutlined iconSize="l" />
            </StyledButton>
          </div>
        </Popover>
        <StyledButton buttonStyle="link" onClick={() => onDelete(option)}>
          <Icons.DeleteOutlined iconSize="l" />
        </StyledButton>
      </ButtonsContainer>
    </StyledContainer>
  );
};

export default React.memo(MyPeriodItem);
