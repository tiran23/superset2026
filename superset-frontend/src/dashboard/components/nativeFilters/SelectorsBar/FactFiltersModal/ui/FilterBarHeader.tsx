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
    font-weight: ${theme.typography.weights.bold};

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

const Wrapper = styled.div`
  ${({ theme }) => `
    padding: ${theme.gridUnit * 3}px ${theme.gridUnit * 2}px 0;
    .ant-dropdown-trigger span {
      padding-right: ${theme.gridUnit * 2}px;
    }
  `}
`;

type HeaderProps = {
  toggleFiltersBar: () => void;
};

const FilterBarHeader = React.forwardRef<HTMLDivElement, HeaderProps>(
  ({ toggleFiltersBar }, ref) => {
    const theme = useTheme();
    const { selectors }: InitialState = useSelector(
      (state: RootState) => state.selectors,
    );
    const activeSelectors = Object.entries(selectors)
      .filter(([key, selector]) => selector.isActive)
      .map(([key, selector]) => key);

    return (
      <Wrapper ref={ref}>
        <TitleArea>
          {/* <div style={{ display: 'flex', alignItems: 'center' }}> */}
          {t('Filters')}
          {/* </div> */}

          <NavButton
            buttonStyle="link"
            buttonSize="xsmall"
            onClick={() => toggleFiltersBar()}
          >
            <Icons.Expand iconColor={theme.colors.grayscale.base} />
          </NavButton>
        </TitleArea>
      </Wrapper>
    );
  },
);

export default React.memo(FilterBarHeader);
