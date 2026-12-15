import React, { useCallback, useMemo, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { Collapse } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import Icons from 'src/components/Icons';
import Button from 'src/components/Button';
import { useSelector } from 'react-redux';
import {
  getSelectorQuantityForDimension,
  canBuildYourOwnDashboard,
} from 'src/dashboard/features/byod';
import { RootState } from 'src/dashboard/types';
import { formatFulldesc } from '../../FilterBar/utils';
import { ByodLayoutConstructor } from '../ByodLayoutBar';
import { SwapsSelector } from '../SwapsModal/SwapsSelector';
import { GroupsSelector } from '../SwapsModal/GroupsSelector';
import { SelectWithCustomDropdown } from '../../components/SelectWithCustomDropdown';
import { theme } from '../../../../../preamble';
import { Tooltip } from '../../../../../components/Tooltip';
import SpinLoader from '../../components/SpinLoader';
import { useScrollbarWidth } from '../hooks/useScrollBarWidth';

const Wrapper = styled.div`
  display: flex;
  flex-direction: column;
  justify-content: start;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
`;

const LayoutCollapse = styled(Collapse)`
  ${({ theme }) => `
    background: transparent;

    .ant-collapse-item,
    .ant-collapse-item > .ant-collapse-header {
      border: none;
      background: transparent;
    }

    .ant-collapse-header {
      padding: 0 !important;
      line-height: normal;
    }

    .layout-header-button.superset-button {
      width: 100%;
      position: relative;
      pointer-events: none;
    }

    .ant-collapse-content-box {
      padding: ${theme.gridUnit * 3}px 0 0 !important;
    }
  `}
`;

const HeaderArrow = styled.span`
  position: absolute;
  right: ${({ theme }) => theme.gridUnit * 3}px;
  display: inline-flex;
  color: inherit;
  transition: transform 0.2s;

  .layout-open & {
    transform: rotate(90deg);
  }
`;

const SelectorHeader = styled.div`
  display: flex;
  gap: 5px;
  align-items: center;
  font-weight: 600;
`;

const SelectorTip = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-weight: 500;
  margin-bottom: 3px;
`;

const StyledTitleBoldSpan = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  font-weight: bold;
  color: ${({ theme }) => theme.colors.primary.dark2};
`;

const StyledSelectorIcon = styled(Icons.Selector)`
  color: ${({ theme }) => theme.colors.grayscale.base};
  svg {
    fill: none;
  }
`;

const dynamicWarningMessages: Record<string, string> = {
  set: t(
    'Some dynamic elements in the applied set exceed the constructor limit',
  ),
  selection: t(
    'Some dynamic elements in the applied selection set exceed the constructor limit',
  ),
  filterSelection: t(
    'Some dynamic elements in the filter applied from the main page exceed the constructor limit',
  ),
  default: t(
    'Some dynamic elements contain more products than the constructor limit allows',
  ),
};

const selectionWarningMessages: Record<string, string> = {
  set: t('Cannot apply all saved set elements due to quantity limitations'),
  selection: t(
    'Cannot apply all saved selection elements due to quantity limitations',
  ),
  filterSelection: t(
    'Cannot apply all saved selection elements due to quantity limitations',
  ),
  default: t('Cannot apply all saved elements due to quantity limitations'),
};

const SelectorHeaderWithIcon = ({ label }) => (
  <SelectorHeader>
    <StyledSelectorIcon iconSize="l" />
    {label}
  </SelectorHeader>
);

const SelectorQuantityTip = ({ quantity }) => {
  if (quantity > 1) {
    return (
      <SelectorTip>{`${t('Choose up to')} ${quantity} ${t(
        'variants',
      )}`}</SelectorTip>
    );
  }
  return null;
};

const SelectorsControls = ({ selectors, updateSelected }) => {
  const scrollRef = useScrollbarWidth();
  const [layoutOpen, setLayoutOpen] = useState(false);
  const lastNOptions = useSelector(
    state => state.customizeOptions.lastNOptions,
  );
  const groupsEnabled = useSelector(state => state.selectors?.groupsEnabled);
  const { isActive: isFactsActive } = useSelector(
    state => state.selectors.selectors.facts ?? {},
  );
  const byodLayout = useSelector(
    (state: RootState) => state.customizeOptions?.byodLayout,
  );
  // Draft layout updates as fields are dragged. Selector limits follow it
  // immediately; the chart still uses the applied layout until Apply.
  const quantityLayout = useSelector(
    (state: RootState) =>
      state.customizeOptions?.tempByodLayout ??
      state.customizeOptions?.byodLayout,
  );
  const canByod = useSelector((state: RootState) =>
    canBuildYourOwnDashboard(state.user?.roles),
  );
  const byodEnabled = Boolean(byodLayout?.enabled) && canByod;

  const formatTitle = useCallback(
    (value: any) => {
      const { isChartsLevelOnly, chartLevel, selectorLevel } = lastNOptions;
      return formatFulldesc(
        value,
        isChartsLevelOnly ? chartLevel : selectorLevel,
      );
    },
    [lastNOptions],
  );

  const mappedSelectors = useMemo(
    () =>
      Object.entries(selectors)
        .filter(([k, s]) => k.trim() !== 'facts')
        .map(([key, selector]) => {
          const quantityKey =
            key === 'market' || key === 'marketAll'
              ? 'market'
              : key === 'product' || key === 'productAll'
                ? 'product'
                : null;
          const dashboardQuantity =
            quantityKey && byodEnabled
              ? getSelectorQuantityForDimension(
                  quantityLayout,
                  quantityKey,
                  selector.dashboardQuantity,
                )
              : selector.dashboardQuantity;
          const selectedOptionsArray = Array.isArray(selector.selectedOptions)
            ? selector.selectedOptions
            : selector.selectedOptions
              ? [selector.selectedOptions]
              : [];
          const selectedValues = new Set(
            selectedOptionsArray?.map(opt => opt.value),
          );
          const isOverLimit =
            dashboardQuantity > 1 &&
            selectedOptionsArray.length >= dashboardQuantity;
          const isProductKey = ['product', 'productAll'].includes(key);

          const hasDynamicWarning =
            isProductKey &&
            selector.options?.some(
              opt =>
                opt.productMode === 'dynamic' &&
                opt.dynamicData?.elementsNum !== undefined &&
                opt.dynamicData.elementsNum > opt.dynamicData.items.length,
            );

          const flattenOptions = selector?.options?.flatMap(opt => {
            if (opt.productMode === 'dynamic') {
              return opt.dynamicData?.items?.map(item => ({
                ...item,
                label: formatTitle(item.title),
                title: formatTitle(item.title),
              }));
            }
            return [opt];
          });

          const uniqueOptionsMap = new Map();
          flattenOptions.forEach(opt => {
            if (!uniqueOptionsMap.has(opt.value)) {
              uniqueOptionsMap.set(opt.value, opt);
            }
          });
          const uniqueFlattenOptions = Array.from(uniqueOptionsMap.values());

          const limitedOptions = uniqueFlattenOptions.map(opt => {
            const formattedLabel = formatTitle(
              isProductKey ? opt.title : opt.label,
            );
            const formattedTitle = formatTitle(opt.title);

            return {
              ...opt,
              label: formattedLabel,
              title: formattedTitle,
              disabled:
                (isOverLimit && !selectedValues.has(opt.value)) ||
                opt.isNotActive,
            };
          });

          const uniqueValue = Array.isArray(selector.selectedOptions)
            ? dashboardQuantity > 1
              ? Array.from(
                  new Set(selector.selectedOptions?.map(opt => opt.value)),
                )
              : selector.selectedOptions[0]?.value
            : selector.selectedOptions?.value;

          const ModalLink = selector.settingsModal;

          const dynamicWarningTitle =
            dynamicWarningMessages[selector.optionsSource ?? 'default'];
          const selectionWarningTitle =
            selectionWarningMessages[selector.optionsSource ?? 'default'];

          return selector.isActive ? (
            <SelectWithCustomDropdown
              key={key}
              mode={dashboardQuantity > 1 ? 'multiple' : undefined}
              value={uniqueValue}
              header={
                ModalLink ? (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: theme.gridUnit,
                      }}
                    >
                      <ModalLink modalType={selector.settingsModalType}>
                        <SelectorHeaderWithIcon label={t(selector.name)} />
                      </ModalLink>
                      {!hasDynamicWarning && selector.hasSelectionWarning && (
                        <Tooltip
                          placement="right"
                          title={selectionWarningTitle}
                        >
                          <Icons.AlertSolid
                            iconSize="l"
                            iconColor={theme.colors.warning.base}
                          />
                        </Tooltip>
                      )}
                      {dashboardQuantity > 1 && hasDynamicWarning && (
                        <Tooltip placement="right" title={dynamicWarningTitle}>
                          <Icons.AlertSolid
                            iconSize="l"
                            iconColor={theme.colors.warning.base}
                          />
                        </Tooltip>
                      )}
                      {isProductKey && selector.optionsTruncated && (
                        <Tooltip
                          placement="right"
                          title={t(
                            'Only the first 500 elements were saved in the selection; some products were truncated',
                          )}
                        >
                          <Icons.AlertSolid
                            iconSize="l"
                            iconColor={theme.colors.warning.base}
                          />
                        </Tooltip>
                      )}
                      {selector.isLoading && <SpinLoader size="s" />}
                    </div>
                    <SelectorQuantityTip quantity={dashboardQuantity} />
                  </>
                ) : (
                  <>
                    <SelectorHeader>{t(selector.name)}</SelectorHeader>
                    <SelectorQuantityTip quantity={dashboardQuantity} />
                  </>
                )
              }
              onChange={(_, option) => {
                updateSelected(key, option);
              }}
              options={limitedOptions}
              allowSelectAll
              showSelectionCounter
              selectLimit={dashboardQuantity || undefined}
              placeholder={t('Select a field')}
            />
          ) : null;
        }),
    [selectors, formatTitle, updateSelected, quantityLayout, byodEnabled],
  );

  return (
    <Wrapper ref={scrollRef}>
      {byodEnabled && (
        <LayoutCollapse
          ghost
          className={layoutOpen ? 'layout-open' : undefined}
          activeKey={layoutOpen ? ['byod-layout'] : []}
          onChange={keys => {
            const nextKeys = Array.isArray(keys) ? keys : [keys];
            setLayoutOpen(nextKeys.includes('byod-layout'));
          }}
        >
          <Collapse.Panel
            key="byod-layout"
            showArrow={false}
            header={
              <Button className="layout-header-button" showMarginRight={false}>
                {t('Dashboard layout')}
                <HeaderArrow>
                  <RightOutlined />
                </HeaderArrow>
              </Button>
            }
          >
            <ByodLayoutConstructor />
          </Collapse.Panel>
        </LayoutCollapse>
      )}
      {mappedSelectors}
      {isFactsActive && <SwapsSelector />}
      {groupsEnabled && (
        <GroupsSelector
          canEdit={Boolean(localStorage.getItem('groups_can_edit')) || false}
        />
      )}
    </Wrapper>
  );
};

export default React.memo(SelectorsControls);
