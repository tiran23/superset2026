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
/* eslint-disable no-param-reassign */
import { css, styled, t, useTheme } from '@superset-ui/core';
import React, { FC } from 'react';
import { Divider as AntdDivider } from 'antd';
import { useSelector } from 'react-redux';
import { RootState } from '../../../../../types';
import Button from '../../../../../../components/Button';
import Icons from '../../../../../../components/Icons';
import { selectorName, setSelectionMode as modeType } from '../../../constants';
import { InitialState } from '../../../../../features/selectors/types';

const TitleArea = styled.div`
  ${({ theme }) => css`
    display: flex;
    align-items: center;
    flex-direction: row;
    justify-content: space-between;
    margin: 0;
    padding: 0 ${theme.gridUnit * 2}px;
    gap: ${theme.gridUnit * 2}px;

    & > div:first-of-type {
      line-height: 0;
    }

    & > button > span.anticon {
      line-height: 0;
    }
  `}
`;

const NavButton = styled(Button)<{ active?: boolean }>`
  color: ${({ theme, active }) =>
    active ? theme.colors.grayscale.base : theme.colors.grayscale.light1};
  padding: 0;
  text-transform: capitalize;
  font-size: ${({ theme }) => theme.typography.sizes.l}px;

  &&:disabled {
    color: ${({ theme }) => theme.colors.grayscale.light1};
  }
  &&:focus {
    color: ${({ theme, active }) =>
      active ? theme.colors.grayscale.base : theme.colors.grayscale.light1};
  }
`;

const Divider = styled(AntdDivider)`
  border-color: ${({ theme }) => theme.colors.grayscale.light2};
  margin: 0;
`;

const Wrapper = styled.div<{ minWidth: number }>`
  width: max-content;
  min-width: ${({ minWidth }) => minWidth}px;
  ${({ theme }) => `
    padding: ${theme.gridUnit * 3}px ${theme.gridUnit * 2}px 0;
    .ant-dropdown-trigger span {
      padding-right: ${theme.gridUnit * 2}px;
    }
  `}
`;

type HeaderProps = {
  minWidth: number;
  toggleSelectorsSetBar: () => void;
  mode: keyof typeof modeType;
  onModeChange: (mode: keyof typeof modeType) => void;
};

const SelectorsSetHeader = React.forwardRef<HTMLDivElement, HeaderProps>(
  ({ minWidth, toggleSelectorsSetBar, mode, onModeChange }, ref) => {
    const theme = useTheme();
    const { selectors }: InitialState = useSelector(
      (state: RootState) => state.selectors,
    );
    const activeSelectors = Object.entries(selectors)
      .filter(([key, selector]) => selector.isActive)
      .map(([key, selector]) => key);

    const renderNavButton = (
      selectorKey: keyof typeof modeType,
      labelKey: (typeof selectorName)[keyof typeof selectorName],
    ) => {
      if (!activeSelectors.includes(selectorKey)) {
        return null;
      }

      return (
        <>
          <Divider type="vertical" />
          <NavButton
            buttonStyle="link"
            buttonSize="xsmall"
            active={mode === selectorKey}
            onClick={() => onModeChange(selectorKey)}
          >
            {t(labelKey)}
          </NavButton>
        </>
      );
    };

    return (
      <Wrapper ref={ref} minWidth={minWidth}>
        <TitleArea>
          {/* <div style={{ display: 'flex', alignItems: 'center' }}> */}
          <Button
            disabled
            buttonStyle="link"
            buttonSize="xsmall"
            style={{ padding: 0, margin: 0 }}
          >
            <Icons.Bookmark iconColor={theme.colors.grayscale.base} />
          </Button>
          <NavButton
            buttonStyle="link"
            buttonSize="xsmall"
            active={mode === modeType.all}
            onClick={() => onModeChange(modeType.all)}
          >
            {t('Sets')}
          </NavButton>
          {/* </div> */}

          {renderNavButton(modeType.market, selectorName.market)}
          {renderNavButton(modeType.marketAll, selectorName.marketAll)}
          {renderNavButton(modeType.product, selectorName.product)}
          {renderNavButton(modeType.productAll, selectorName.productAll)}
          {renderNavButton(modeType.period, selectorName.period)}

          <NavButton
            buttonStyle="link"
            buttonSize="xsmall"
            onClick={() => toggleSelectorsSetBar()}
          >
            <Icons.Expand iconColor={theme.colors.grayscale.base} />
          </NavButton>
        </TitleArea>
      </Wrapper>
    );
  },
);

export default React.memo(SelectorsSetHeader);
