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
import React, { useEffect, useReducer, useRef, useState } from 'react';
import { css, styled, t } from '@superset-ui/core';
import ErrorBoundary from 'src/components/ErrorBoundary';
import { StyledModal } from 'src/components/Modal';
import { RootState } from 'src/dashboard/types';
import { InitialState } from 'src/dashboard/features/selectors/types';
import { useDispatch, useSelector } from 'react-redux';
import {
  setDefaultDashboardTab,
  setCsvRawExportEnabled,
  setGroupsEnabled,
  setRequiresChartUpdate,
  updateInitialSelectorsToGet,
  updateSelectorByKey,
  updateSelectorsToGet,
} from 'src/dashboard/features/selectors/selectorsSlice';
import { setShowTitleFlag } from 'src/dashboard/features/facts/factsSlice';
import { setSelectorsConfiguration } from 'src/dashboard/actions/nativeFilters';
import { Switch } from 'src/components/Switch';
import { InfoCircleOutlined } from '@ant-design/icons';
import Popover from 'src/components/Popover';
import { theme } from 'src/preamble';
import {
  setFactFilterEnabled,
  setByodEnabled,
  setByodFieldPolicy,
  setByodLayout,
  setColorBinding,
  COLOR_BINDING_SELECTOR_TYPE,
} from 'src/dashboard/reducers/customizeSlice';
import { useToasts } from 'src/components/MessageToasts/withToasts';
import {
  BYOD_SELECTOR_TYPE,
  buildEnabledByodLayout,
} from 'src/dashboard/features/byod';
import { formatByodWarning } from 'src/dashboard/features/byod/warningMessages';
import { AXIS_ALIGN_SELECTOR_TYPE } from 'src/dashboard/features/axisAlign';
import { CSV_RAW_EXPORT_SELECTOR_TYPE } from 'src/dashboard/util/csvExport/constants';
import { selectorLabel, selectorType } from '../constants';
import Footer from '../components/Footer/Footer';
import SelectorsConfigForm from './SelectorsConfigForm/SelectorsConfigForm';
import {
  ModalConfig,
  reducer,
  toModalConfig,
  validateConfig,
} from './selectorsConfigReducer';

const MODAL_MARGIN = 16;
const MIN_WIDTH = 560;

const StyledModalWrapper = styled(StyledModal)`
  min-width: ${MIN_WIDTH}px;
  width: ${MIN_WIDTH} !important;

  @media (max-width: ${MIN_WIDTH + MODAL_MARGIN * 2}px) {
    width: 100% !important;
    min-width: auto;
  }

  .ant-modal-body {
    padding: 0px;
  }
`;

export const StyledModalBody = styled.div`
  display: flex;
  height: ${({ theme }) => theme.gridUnit * 148}px;
  flex-direction: row;
  flex: 1;
  .filters-list {
    width: ${({ theme }) => theme.gridUnit * 50}px;
    overflow: auto;
  }
`;

export interface SelectorsConfigModalProps {
  isOpen: boolean;
  close: () => void;
}

function SelectorsConfigModal({ isOpen, close }: SelectorsConfigModalProps) {
  const {
    selectors,
    initialSelectorsToGet,
    defaultDashboardTab,
    groupsEnabled,
    csvRawExportEnabled,
  }: InitialState = useSelector((state: RootState) => state.selectors);
  const { chartSwaps, showSliceTitle, groupSwaps, useGroupSwaps } = useSelector(
    (state: RootState) => state.facts,
  );
  const charts = useSelector((state: RootState) => state.charts);
  const axisAlignGroups = useSelector(
    (state: RootState) => state.customizeOptions.axisAlignGroups || [],
  );
  const { selectedDict } = selectors.facts;
  const {
    useFilters: factsFiltersEnabled,
    filtersSettings,
    filterDatasource,
  } = useSelector((state: RootState) => state.customizeOptions.factFilters);
  const { byodLayout, colorBinding } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const dashboardInfo = useSelector((state: RootState) => state.dashboardInfo);
  const [showRecommendations, setShowRecommendations] = useState(false);
  const { addWarningToast } = useToasts();

  const reduxDispatch = useDispatch();

  const buildInitialConfig = (): ModalConfig =>
    toModalConfig(
      selectors,
      defaultDashboardTab,
      groupsEnabled,
      showSliceTitle,
      factsFiltersEnabled,
      byodLayout.enabled,
      colorBinding,
      csvRawExportEnabled,
      byodLayout.fieldPolicy,
    );

  const [config, localDispatch] = useReducer(
    reducer,
    undefined,
    buildInitialConfig,
  );
  const initialConfigRef = useRef<ModalConfig>(config);

  useEffect(() => {
    if (isOpen) {
      const fresh = toModalConfig(
        selectors,
        defaultDashboardTab,
        groupsEnabled,
        showSliceTitle,
        factsFiltersEnabled,
        byodLayout.enabled,
        colorBinding,
        csvRawExportEnabled,
        byodLayout.fieldPolicy,
      );
      localDispatch({ type: 'RESET', config: fresh });
      initialConfigRef.current = fresh;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const errors = validateConfig(config);
  const hasError = Object.keys(errors).length > 0;
  const isDirty =
    JSON.stringify(config) !== JSON.stringify(initialConfigRef.current);

  const [saveAlertVisible, setSaveAlertVisible] = useState<boolean>(false);

  // TODO REMOVE ['product', 'market'] constructorQuantity set
  const handleSave = async () => {
    let requiresChartUpdate = false;
    const selectorsConfig: any[] = [];
    const selectorsToGet: string[] = [];

    // add customize options in selectors data (temporal solution)
    selectorsConfig.push({
      type_selector: 'customize_options',
      defaultTab: config.defaultDashboardTab,
    });

    selectorsConfig.push({
      type_selector: 'facts_filters',
      selected: config.factsFiltersEnabled,
      filter_settings: filtersSettings,
      datasource: filterDatasource,
    });

    selectorsConfig.push({
      type_selector: 'groups',
      selected: config.groupsEnabled,
    });

    selectorsConfig.push({
      type_selector: CSV_RAW_EXPORT_SELECTOR_TYPE,
      selected: config.csvRawExportEnabled,
    });

    selectorsConfig.push({
      type_selector: BYOD_SELECTOR_TYPE,
      selected: config.byodEnabled,
      field_policy: config.byodFieldPolicy,
    });

    selectorsConfig.push({
      type_selector: AXIS_ALIGN_SELECTOR_TYPE,
      groups: axisAlignGroups.map(group => ({
        ...group,
        chartUuids: group.chartIds.map(id => charts[id]?.uuid).filter(Boolean),
      })),
    });

    selectorsConfig.push({
      type_selector: COLOR_BINDING_SELECTOR_TYPE,
      selected: config.colorBindingEnabled,
      source: config.colorBindingSource,
    });

    const SELECTOR_KEYS = [
      'market',
      'marketAll',
      'product',
      'productAll',
      'period',
      'comparisonPeriod',
      'facts',
    ] as const;

    SELECTOR_KEYS.forEach(key => {
      const selector = config[key] as any;
      const selectorState = (selectors as any)[key];
      const selectorOptions = selectorState.options;

      const updateOptions = ['product', 'market'].includes(key)
        ? Array.isArray(selectorOptions)
          ? selectorOptions?.slice(0, selector.constructorQuantity)
          : [selectorOptions?.slice(0, selector.constructorQuantity)]
        : selectorOptions;
      const { selectedOptions } = selectorState;
      const updateSelectedOptions = ['product', 'market'].includes(key)
        ? Array.isArray(selectedOptions)
          ? selectedOptions?.slice(0, selector.dashboardQuantity)
          : [selectedOptions].slice(0, selector.dashboardQuantity)
        : selectedOptions;

      const configObject: any = {
        type_selector: selectorType[key],
        label_selector: selectorLabel[key],
        selected: selector.isActive,
        max_selection: selector.dashboardQuantity,
        max_constructor_selection: selector.constructorQuantity,
        only_advanced: selector.onlyAdvancedMode,
      };
      // Add showInDashboardLegend if it exists on selector
      if ('showInDashboardLegend' in selector) {
        configObject.showInDashboardLegend = selector.showInDashboardLegend;
      }
      if (key === 'facts') {
        configObject.selected_facts =
          selectors.facts.options?.map(f => String(f.value)) ?? [];
        configObject.datasource_name = selectedDict.datasource_name;
        configObject.datasource_type = selectedDict.datasource_type;
        configObject.datasource_id = selectedDict.datasource_id;
        configObject.column_name = selectedDict.column;
        configObject.chartSwaps = chartSwaps.map(chartSwap => ({
          ...chartSwap,
          uuid: charts[chartSwap.sliceId]?.uuid,
        }));
        configObject.groupSwaps = groupSwaps.map(groupSwap => ({
          ...groupSwap,
          options: groupSwap.options.map(option => ({
            ...option,
            groupSwaps: option.groupSwaps.map(swap => ({
              ...swap,
              swapUuid: charts[swap.swapSliceId]?.uuid,
            })),
          })),
        }));
        configObject.useGroupSwaps = useGroupSwaps;
        configObject.showSliceTitle = config.showSliceTitle;
      }

      if (selector.isActive !== selectorState.isActive) {
        requiresChartUpdate = true;
      }

      selectorsConfig.push(configObject);

      if (
        selector.isActive &&
        key !== 'facts' &&
        !initialSelectorsToGet.includes(selectorType[key])
      ) {
        selectorsToGet.push(selectorType[key]);
      }

      reduxDispatch(
        updateSelectorByKey({
          key: key as keyof InitialState['selectors'],
          updates: {
            ...selector,
            selectedOptions: updateSelectedOptions,
            initialSelectedOptions: updateSelectedOptions,
            options: updateOptions,
            ...(['product', 'productAll'].includes(key) && {
              onlyAdvancedMode:
                config.product.onlyAdvancedMode ||
                config.productAll.onlyAdvancedMode,
            }),
            hasSelectionWarning: false,
          },
        }),
      );
    });
    reduxDispatch(setFactFilterEnabled(config.factsFiltersEnabled || false));
    reduxDispatch(setGroupsEnabled(config.groupsEnabled));
    reduxDispatch(setCsvRawExportEnabled(config.csvRawExportEnabled));
    if (config.byodEnabled && !byodLayout.enabled) {
      const { layout, warnings } = buildEnabledByodLayout(charts);
      reduxDispatch(
        setByodLayout({
          ...layout,
          fieldPolicy: config.byodFieldPolicy,
        }),
      );
      warnings.forEach(warning => addWarningToast(formatByodWarning(warning)));
    } else {
      reduxDispatch(setByodEnabled(config.byodEnabled));
      reduxDispatch(setByodFieldPolicy(config.byodFieldPolicy));
    }
    reduxDispatch(
      setColorBinding({
        enabled: config.colorBindingEnabled,
        source: config.colorBindingSource,
      }),
    );
    reduxDispatch(setDefaultDashboardTab(config.defaultDashboardTab));
    reduxDispatch(updateSelectorsToGet(selectorsToGet));
    reduxDispatch(setRequiresChartUpdate(requiresChartUpdate));
    reduxDispatch(setShowTitleFlag(config.showSliceTitle));
    reduxDispatch(
      updateInitialSelectorsToGet([
        ...initialSelectorsToGet,
        ...selectorsToGet,
      ]),
    );

    await setSelectorsConfiguration(
      selectorsConfig as any,
      dashboardInfo,
      reduxDispatch,
    );

    close();
  };

  const handleConfirmCancel = () => {
    localDispatch({ type: 'RESET', config: initialConfigRef.current });
    setSaveAlertVisible(false);
    close();
  };

  const handleCancel = () => {
    if (isDirty) {
      setSaveAlertVisible(true);
    } else {
      handleConfirmCancel();
    }
  };

  return (
    <StyledModalWrapper
      visible={isOpen}
      maskClosable={false}
      title={
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {t('Add and edit selectors')}{' '}
          <Switch
            size="small"
            checked={showRecommendations}
            onChange={setShowRecommendations}
          />
          <Popover
            placement="rightBottom"
            title={t('Recomendations')}
            content={t('Show recomendations for the selectors configuration.')}
          >
            <InfoCircleOutlined
              style={{
                fontSize: theme.gridUnit * 3,
                color: theme.colors.grayscale.base,
              }}
            />
          </Popover>
        </span>
      }
      destroyOnClose
      onCancel={handleCancel}
      onOk={handleSave}
      centered
      data-test="filter-modal"
      footer={
        <div
          css={css`
            display: flex;
            justify-content: flex-end;
            align-items: flex-end;
          `}
        >
          <Footer
            onDismiss={() => setSaveAlertVisible(false)}
            onCancel={handleCancel}
            handleSave={handleSave}
            canSave={!hasError}
            saveAlertVisible={saveAlertVisible}
            onConfirmCancel={handleConfirmCancel}
          />
        </div>
      }
    >
      <ErrorBoundary>
        <StyledModalBody>
          <div style={{ width: '100%', height: '100%', overflowY: 'auto' }}>
            <SelectorsConfigForm
              config={config}
              dispatch={localDispatch}
              errors={errors}
              showRecommendations={showRecommendations}
            />
          </div>
        </StyledModalBody>
      </ErrorBoundary>
    </StyledModalWrapper>
  );
}

export default React.memo(SelectorsConfigModal);
