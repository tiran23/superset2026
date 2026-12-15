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
import { styled, t, useTheme } from '@superset-ui/core';
import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { InputNumber } from 'src/components/Input';
import { AntdCheckbox, AntdSelect } from 'src/components';
import Button from 'src/components/Button';
import { setAxisAlignGroups } from 'src/dashboard/reducers/customizeSlice';
import { collectByodChartSources } from 'src/dashboard/features/byod';
import { RootState } from 'src/dashboard/types';
import {
  Action,
  ModalConfig,
  ValidationErrors,
} from '../selectorsConfigReducer';
import { CollapsibleControl } from './CollapsibleControl';
import { selectorName } from '../../constants';
import SwapsConfigurationLink from '../../SelectorsBar/SwapsModal/SwapsConfigurationLink';
import { RecommendationInfo } from './RecommendationInfo';
import { theme } from '../../../../../preamble';
import { FactFilterConfigurationLink } from '../../SelectorsBar/FactFiltersModal';
import { AxisAlignConfigurationLink } from '../../SelectorsBar/AxisAlignModal';
import ByodFieldPolicyModal from './ByodFieldPolicyModal';

const StyledLabel = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.base};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  text-transform: uppercase;
`;

const Container = styled.div`
  margin-bottom: 0;
  margin-left: 5px;
`;

const StyledTitle = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  font-weight: 700;
`;

const StyledContainer = styled.div`
  padding: 20px;
  .ant-tabs-nav {
    position: sticky;
    top: 0;
    background: ${({ theme }) => theme.colors.grayscale.light5};
    z-index: 1;
  }

  .ant-tabs-nav-list {
    padding: 0;
  }

  .ant-form-item-label {
    padding-bottom: 0;
  }
`;

const StyledCheckbox = styled.div`
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-height: ${({ theme }) => theme.gridUnit * 10}px;
  padding-top: ${({ theme }) => theme.gridUnit * 2 + 2}px;
`;

const StyledInputContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  max-width: ${({ theme }) => theme.gridUnit * 50}px;
`;

const StyledInputGroup = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 52%;
`;

const StyledInputLabel = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.base};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  text-transform: uppercase;
  padding-bottom: 0;
`;

const StyledErrorText = styled.div`
  color: ${({ theme }) => theme.colors.error.base};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
`;

const ShowInDashboardLegendCheckbox = ({
  isActive,
  checked,
  onChange,
  theme: themeProp,
}: {
  isActive: boolean;
  checked: boolean;
  onChange: (value: boolean) => void;
  theme: ReturnType<typeof useTheme>;
}) => {
  if (!isActive) return null;
  return (
    <StyledCheckbox style={{ paddingTop: 0, minHeight: 0 }}>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        role="presentation"
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
      >
        <AntdCheckbox
          className="checkbox"
          style={{ marginTop: themeProp.gridUnit * 3 }}
          checked={checked}
          onChange={(e: { target: { checked: boolean } }) =>
            onChange(e.target.checked)
          }
        >
          <StyledLabel>{t('Показывать в легенде дашборда')}</StyledLabel>
        </AntdCheckbox>
      </div>
    </StyledCheckbox>
  );
};

interface SelectorWithQuantityProps {
  selectorKey: 'market' | 'product';
  title: string;
  isActive: boolean;
  dashboardQuantity: number;
  constructorQuantity: number;
  showInDashboardLegend: boolean;
  dashboardQtyError?: string;
  constructorQtyError?: string;
  onActiveChange: (value: boolean) => void;
  onDashboardQtyChange: (value: number | null) => void;
  onConstructorQtyChange: (value: number | null) => void;
  onLegendChange: (value: boolean) => void;
  theme: ReturnType<typeof useTheme>;
  children?: React.ReactNode;
}

const SelectorWithQuantity = ({
  title,
  isActive,
  dashboardQuantity,
  constructorQuantity,
  showInDashboardLegend,
  dashboardQtyError,
  constructorQtyError,
  onActiveChange,
  onDashboardQtyChange,
  onConstructorQtyChange,
  onLegendChange,
  theme: themeProp,
  children,
}: SelectorWithQuantityProps) => (
  <CollapsibleControl
    checked={isActive}
    title={title}
    onChange={onActiveChange}
  >
    <StyledLabel>{t('Maximum quantity to select')}</StyledLabel>
    <StyledInputContainer>
      <StyledInputGroup>
        <StyledInputLabel>
          {t('Dashboard')}
          <span
            style={{
              color: theme.colors.error.base,
              marginLeft: theme.gridUnit,
            }}
          >
            *
          </span>
        </StyledInputLabel>
        <InputNumber
          style={{ width: '100%' }}
          placeholder={t('Specify quantity')}
          value={dashboardQuantity}
          onChange={onDashboardQtyChange}
        />
        {dashboardQtyError && (
          <StyledErrorText>{dashboardQtyError}</StyledErrorText>
        )}
      </StyledInputGroup>
      <StyledInputGroup>
        <StyledInputLabel>
          {t('Constructor')}
          <span
            style={{
              color: theme.colors.error.base,
              marginLeft: theme.gridUnit,
            }}
          >
            *
          </span>
        </StyledInputLabel>
        <InputNumber
          style={{ width: '100%' }}
          placeholder={t('Specify quantity')}
          value={constructorQuantity}
          onChange={onConstructorQtyChange}
        />
        {constructorQtyError && (
          <StyledErrorText>{constructorQtyError}</StyledErrorText>
        )}
      </StyledInputGroup>
    </StyledInputContainer>
    <ShowInDashboardLegendCheckbox
      isActive={isActive}
      checked={showInDashboardLegend}
      onChange={onLegendChange}
      theme={themeProp}
    />
    {children}
  </CollapsibleControl>
);

export interface SelectorsConfigFormProps {
  config: ModalConfig;
  dispatch: React.Dispatch<Action>;
  errors: ValidationErrors;
  showRecommendations: boolean;
}

const SelectorsConfigForm = ({
  config,
  dispatch,
  errors,
  showRecommendations,
}: SelectorsConfigFormProps) => {
  const theme = useTheme();
  const reduxDispatch = useDispatch();
  const axisAlignGroups = useSelector(
    (state: RootState) => state.customizeOptions.axisAlignGroups || [],
  );
  const [axisAlignChecked, setAxisAlignChecked] = useState(
    () => axisAlignGroups.length > 0,
  );
  const byodVizType = useSelector(
    (state: RootState) => state.customizeOptions.byodLayout.vizType,
  );
  const charts = useSelector((state: RootState) => state.charts);
  const byodChartVizType =
    byodVizType || collectByodChartSources(charts)[0]?.formData.viz_type || '';

  useEffect(() => {
    if (axisAlignGroups.length > 0) {
      setAxisAlignChecked(true);
    }
  }, [axisAlignGroups.length]);

  return (
    <StyledContainer>
      {showRecommendations && <RecommendationInfo />}
      <StyledTitle>{t('Choose selectors for dashboard')}</StyledTitle>
      <Container>
        <SelectorWithQuantity
          selectorKey="market"
          title={t(selectorName.market)}
          isActive={config.market.isActive}
          dashboardQuantity={config.market.dashboardQuantity}
          constructorQuantity={config.market.constructorQuantity}
          showInDashboardLegend={config.market.showInDashboardLegend}
          dashboardQtyError={errors['market.dashboardQuantity']}
          constructorQtyError={errors['market.constructorQuantity']}
          onActiveChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'market', value })
          }
          onDashboardQtyChange={value =>
            dispatch({
              type: 'SET_QUANTITY',
              key: 'market',
              field: 'dashboard',
              value,
            })
          }
          onConstructorQtyChange={value =>
            dispatch({
              type: 'SET_QUANTITY',
              key: 'market',
              field: 'constructor',
              value,
            })
          }
          onLegendChange={value =>
            dispatch({ type: 'SET_LEGEND', key: 'market', value })
          }
          theme={theme}
        />

        <CollapsibleControl
          checked={config.marketAll.isActive}
          title={t(selectorName.marketAll)}
          onChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'marketAll', value })
          }
        >
          <ShowInDashboardLegendCheckbox
            isActive={config.marketAll.isActive}
            checked={config.marketAll.showInDashboardLegend}
            onChange={value =>
              dispatch({ type: 'SET_LEGEND', key: 'marketAll', value })
            }
            theme={theme}
          />
        </CollapsibleControl>

        <SelectorWithQuantity
          selectorKey="product"
          title={t(selectorName.product)}
          isActive={config.product.isActive}
          dashboardQuantity={config.product.dashboardQuantity}
          constructorQuantity={config.product.constructorQuantity}
          showInDashboardLegend={config.product.showInDashboardLegend}
          dashboardQtyError={errors['product.dashboardQuantity']}
          constructorQtyError={errors['product.constructorQuantity']}
          onActiveChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'product', value })
          }
          onDashboardQtyChange={value =>
            dispatch({
              type: 'SET_QUANTITY',
              key: 'product',
              field: 'dashboard',
              value,
            })
          }
          onConstructorQtyChange={value =>
            dispatch({
              type: 'SET_QUANTITY',
              key: 'product',
              field: 'constructor',
              value,
            })
          }
          onLegendChange={value =>
            dispatch({ type: 'SET_LEGEND', key: 'product', value })
          }
          theme={theme}
        >
          <StyledCheckbox>
            <AntdCheckbox
              className="checkbox"
              checked={config.product.onlyAdvancedMode}
              onChange={(e: { target: { checked: boolean } }) =>
                dispatch({
                  type: 'SET_ONLY_ADVANCED',
                  value: e.target.checked,
                })
              }
            >
              {t('Only advanced constructor is available')}
            </AntdCheckbox>
          </StyledCheckbox>
        </SelectorWithQuantity>

        <CollapsibleControl
          checked={config.productAll.isActive}
          title={t(selectorName.productAll)}
          onChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'productAll', value })
          }
        >
          <ShowInDashboardLegendCheckbox
            isActive={config.productAll.isActive}
            checked={config.productAll.showInDashboardLegend}
            onChange={value =>
              dispatch({ type: 'SET_LEGEND', key: 'productAll', value })
            }
            theme={theme}
          />
          <StyledCheckbox>
            <AntdCheckbox
              className="checkbox"
              checked={config.productAll.onlyAdvancedMode}
              onChange={(e: { target: { checked: boolean } }) =>
                dispatch({
                  type: 'SET_ONLY_ADVANCED',
                  value: e.target.checked,
                })
              }
            >
              {t('Only advanced constructor is available')}
            </AntdCheckbox>
          </StyledCheckbox>
        </CollapsibleControl>

        <CollapsibleControl
          checked={config.period.isActive}
          title={t(selectorName.period)}
          onChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'period', value })
          }
        >
          <ShowInDashboardLegendCheckbox
            isActive={config.period.isActive}
            checked={config.period.showInDashboardLegend}
            onChange={value =>
              dispatch({ type: 'SET_LEGEND', key: 'period', value })
            }
            theme={theme}
          />
        </CollapsibleControl>

        <CollapsibleControl
          checked={config.comparisonPeriod.isActive && config.period.isActive}
          title={t(selectorName.comparisonPeriod)}
          tooltip={
            config.period.isActive ? '' : t('Not available without Period')
          }
          disabled={!config.period.isActive}
          onChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'comparisonPeriod', value })
          }
        >
          <ShowInDashboardLegendCheckbox
            isActive={
              config.comparisonPeriod.isActive && config.period.isActive
            }
            checked={config.comparisonPeriod.showInDashboardLegend}
            onChange={value =>
              dispatch({ type: 'SET_LEGEND', key: 'comparisonPeriod', value })
            }
            theme={theme}
          />
        </CollapsibleControl>

        <CollapsibleControl
          checked={config.factsFiltersEnabled}
          title={t('Filters')}
          onChange={value =>
            dispatch({
              type: 'SET_FACTS_FILTERS_ENABLED',
              value,
            })
          }
        >
          <FactFilterConfigurationLink>
            <Button style={{ paddingLeft: 0 }} buttonStyle="link">
              {t('facts filters edit')}
            </Button>
          </FactFilterConfigurationLink>
        </CollapsibleControl>
        <CollapsibleControl
          checked={config.byodEnabled}
          title={t('Build Your Own Dashboard')}
          onChange={value =>
            dispatch({
              type: 'SET_BYOD_ENABLED',
              value,
            })
          }
        >
          <ByodFieldPolicyModal
            vizType={byodChartVizType}
            policy={config.byodFieldPolicy}
            onSave={value => dispatch({ type: 'SET_BYOD_FIELD_POLICY', value })}
          />
        </CollapsibleControl>
        <CollapsibleControl
          checked={config.facts.isActive}
          title={t('Facts')}
          onChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'facts', value })
          }
        >
          <ShowInDashboardLegendCheckbox
            isActive={config.facts.isActive}
            checked={config.facts.showInDashboardLegend}
            onChange={value =>
              dispatch({ type: 'SET_LEGEND', key: 'facts', value })
            }
            theme={theme}
          />
          <SwapsConfigurationLink>
            <Button style={{ paddingLeft: 0 }} buttonStyle="link">
              {t('Facts swaps edit')}
            </Button>
          </SwapsConfigurationLink>
          <StyledCheckbox style={{ paddingTop: 0, minHeight: 0 }}>
            <AntdCheckbox
              checked={config.showSliceTitle}
              onChange={(e: { target: { checked: boolean } }) =>
                dispatch({
                  type: 'SET_SHOW_SLICE_TITLE',
                  value: e.target.checked,
                })
              }
            >
              {t('Show chart title')}
            </AntdCheckbox>
          </StyledCheckbox>
        </CollapsibleControl>

        <CollapsibleControl
          checked={config.defaultDashboardTab === 'filters'}
          title={t('Default Filters')}
          onChange={value =>
            dispatch({
              type: 'SET_ACTIVE',
              key: 'defaultDashboardTab',
              value,
            })
          }
        />

        <CollapsibleControl
          checked={config.groupsEnabled}
          title={t('Groups enabled')}
          onChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'groupsEnabled', value })
          }
        />

        <CollapsibleControl
          checked={config.csvRawExportEnabled}
          disabled={config.groupsEnabled}
          title={t('Chart raw data CSV export')}
          tooltip={
            config.groupsEnabled
              ? t('Not available when groups are enabled')
              : undefined
          }
          onChange={value =>
            dispatch({ type: 'SET_ACTIVE', key: 'csvRawExportEnabled', value })
          }
        />

        <CollapsibleControl
          checked={axisAlignChecked}
          title={t('Axis align')}
          onChange={value => {
            setAxisAlignChecked(value);
            if (!value) {
              reduxDispatch(setAxisAlignGroups([]));
            }
          }}
        >
          <AxisAlignConfigurationLink>
            <Button style={{ paddingLeft: 0 }} buttonStyle="link">
              {t('Axis align groups edit')}
            </Button>
          </AxisAlignConfigurationLink>
        </CollapsibleControl>

        <CollapsibleControl
          checked={config.colorBindingEnabled}
          title={t('Enable color binding')}
          onChange={value =>
            dispatch({ type: 'SET_COLOR_BINDING_ENABLED', value })
          }
        >
          <AntdSelect
            aria-label={t('Color binding source')}
            value={config.colorBindingSource}
            onChange={(value: 'market' | 'product') =>
              dispatch({ type: 'SET_COLOR_BINDING_SOURCE', value })
            }
            style={{ width: 220 }}
          >
            <AntdSelect.Option value="market">
              {t('Market selector')}
            </AntdSelect.Option>
            <AntdSelect.Option value="product">
              {t('Product selector')}
            </AntdSelect.Option>
          </AntdSelect>
        </CollapsibleControl>
      </Container>
    </StyledContainer>
  );
};

export default React.memo(SelectorsConfigForm);
