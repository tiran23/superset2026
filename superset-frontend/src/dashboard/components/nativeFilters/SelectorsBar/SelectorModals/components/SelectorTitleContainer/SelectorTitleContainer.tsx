import React, { forwardRef, useState } from 'react';
import type { DataNode } from 'antd/es/tree';
import { styled, t } from '@superset-ui/core';

import {
  Container,
  StyledAcceptButton,
  StyledBottomWarning,
  StyledCancelIcon,
  StyledEditIcon,
  StyledInfoIcon,
  StyledItemTitle,
  StyledShowMoreButton,
  StyledText,
  StyledTrashIcon,
  StyledWarning,
  StyledWrapper,
} from './StyledComponents';

import DraggableFilter from '../../../../FiltersConfigModal/DraggableFilter';
import Collapse from '../../../../../../../components/Collapse';
import { theme } from '../../../../../../../preamble';
import Icons from '../../../../../../../components/Icons';
import Popover from '../../../../../../../components/Popover';
import { ProductOption } from '../../../../../../features/selectors/types';
import DynamicProductInfo from '../../ProductModal/ProductConstructorModal/ui/DynamicProductInfo';
import { Input } from '../../../../../../../components/Input';

const VISIBLE_ITEMS_COUNT = 150;
const SHOW_MORE_ITEMS_COUNT = 100;

const REMOVE_ALT_BY_TYPE = {
  market: 'RemoveMarket',
  product: 'RemoveProduct',
  fact: 'RemoveFact',
};

interface Props {
  onChange: (id: string | number) => void;
  formatTitle: (value: string, options?: any) => string;
  currentSelectorId: string;
  onRemove: (id: string | number) => void;
  checkedData: Array<DataNode & { fullTitle?: string }>;
  onRearrange: (dragIndex: number, targetIndex: number) => void;
  type: 'market' | 'product' | 'fact';
  maxQuantity: number;
  // Элементы, которые нельзя удалить из выборки (например, факт по умолчанию)
  nonRemovableIds?: Array<string | number>;
  editingDynamicId?: string | null;
  editingDynamicName?: string;
  isDynamicEditApplyDisabled?: boolean;
  onStartEditDynamic?: (id: string) => void | Promise<void>;
  onCancelEditDynamic?: () => void;
  onAcceptEditDynamic?: () => void;
  onEditingNameChange?: (name: string) => void;
  onStartEditCustom?: (product: ProductOption) => void;
  onEnsureCustomLoaded?: (product: ProductOption) => Promise<ProductOption>;
  isCustomMode?: boolean;
  canEditCustom?: boolean;
}

const StyledCollapse = styled(Collapse)`
  .ant-collapse-item {
    .ant-collapse-header {
      font-weight: bold;
      margin: ${({ theme }) =>
        `-${theme.gridUnit * 2.5}px 0 -${theme.gridUnit * 2.5}px -${
          theme.gridUnit * 4.5
        }px`};
      text-transform: uppercase;
      padding-left: ${({ theme }) => theme.gridUnit * 8.25}px;
      padding-right: ${({ theme }) => theme.gridUnit * 12}px;
    }
    .ant-collapse-content-box {
      padding-left: ${({ theme }) => theme.gridUnit * 3.5}px;
      padding-right: 0;
      padding-top: ${({ theme }) => theme.gridUnit}px !important;
    }
  }
  min-width: 0;
  border-radius: ${({ theme }) => theme.gridUnit}px;
  margin-bottom: ${({ theme }) => -theme.gridUnit * 0.25}px;
`;

const SelectorTitleContainer = forwardRef<HTMLDivElement, Props>(
  (
    {
      onChange,
      onRemove,
      currentSelectorId,
      checkedData,
      onRearrange,
      type,
      maxQuantity,
      nonRemovableIds = [],
      formatTitle = v => v,
      editingDynamicId = null,
      editingDynamicName = '',
      isDynamicEditApplyDisabled = false,
      onStartEditDynamic,
      onCancelEditDynamic,
      onAcceptEditDynamic,
      onEditingNameChange,
      onStartEditCustom,
      onEnsureCustomLoaded,
      isCustomMode = false,
      canEditCustom = true,
    },
    ref,
  ) => {
    const warningText = `Choose at least one ${type} from hierarchy`;

    const [visibleItemsCount, setVisibleItemsCount] =
      useState(VISIBLE_ITEMS_COUNT);
    const [visibleDynamicItemsCountById, setVisibleDynamicItemsCountById] =
      useState<Record<string, number>>({});
    const [loadingCustomById, setLoadingCustomById] = useState<
      Record<string, boolean>
    >({});

    const displayData = checkedData.slice(0, visibleItemsCount);
    const hasMoreItems = checkedData.length > visibleItemsCount;
    const { Panel } = Collapse;

    const renderComponent = (item: DataNode & { fullTitle?: string }) => {
      const {
        key: id,
        title,
        productMode,
        dynamicData,
        customData,
      } = item as ProductOption;

      const idKey = String(id);
      const visibleDynamicItemsCount =
        visibleDynamicItemsCountById[idKey] ?? VISIBLE_ITEMS_COUNT;
      const groupItems =
        productMode === 'custom'
          ? customData?.items || []
          : dynamicData?.items || [];
      const visibleDynamicItems = groupItems.slice(0, visibleDynamicItemsCount);
      const hasMoreDynamicItems = groupItems.length > visibleDynamicItemsCount;

      const isActive = currentSelectorId === id;
      const isBeingEdited = editingDynamicId === idKey;
      const isDynamicEditActive = editingDynamicId !== null;
      const isAnyEditActive = isDynamicEditActive || isCustomMode;
      const isOwnCustom = customData?.isMine === true;
      const isRemovable = !nonRemovableIds.includes(id);

      const isLoadingCustom = !!loadingCustomById[idKey];

      // Custom products restored from a saved selection arrive without their
      // contained items (the list endpoint is lightweight), so fetch them lazily
      // when the preview panel is first expanded.
      const handleCustomExpand = async (key: string | string[]) => {
        const expanded = Array.isArray(key) ? key.length > 0 : !!key;
        if (
          !expanded ||
          groupItems.length > 0 ||
          isLoadingCustom ||
          !onEnsureCustomLoaded
        ) {
          return;
        }
        setLoadingCustomById(prev => ({ ...prev, [idKey]: true }));
        try {
          await onEnsureCustomLoaded(item as ProductOption);
        } finally {
          setLoadingCustomById(prev => ({ ...prev, [idKey]: false }));
        }
      };

      return (
        <StyledItemTitle
          role="tab"
          key={`selector-title-tab-${id}`}
          onClick={() => !isDynamicEditActive && onChange(id)}
          className={isActive ? 'active' : ''}
        >
          {productMode !== 'dynamic' && productMode !== 'custom' ? (
            <div
              css={{
                display: 'flex',
                width: '100%',
                paddingRight: theme.gridUnit * 7,
              }}
            >
              <StyledText>{formatTitle(title as string)}</StyledText>
            </div>
          ) : productMode === 'custom' ? (
            <StyledCollapse
              ghost
              style={{ width: '100%' }}
              onChange={handleCustomExpand}
            >
              <Panel
                key="custom"
                header={
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: theme.gridUnit * 0.5,
                      maxWidth: '100%',
                    }}
                  >
                    <span
                      style={{
                        lineHeight: 1,
                        marginBottom: theme.gridUnit / 2,
                        flexShrink: 0,
                      }}
                    >
                      (∑)
                    </span>
                    <span
                      title={title as string}
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {title}
                    </span>
                    {isOwnCustom &&
                      (customData?.isShared ? (
                        <Icons.ShareAltOutlined
                          iconSize="m"
                          style={{
                            color: theme.colors.grayscale.light1,
                            marginLeft: theme.gridUnit * 0.5,
                            flexShrink: 0,
                          }}
                        />
                      ) : customData?.isSharedInternal ? (
                        <Icons.TeamOutlined
                          iconSize="m"
                          style={{
                            color: theme.colors.grayscale.light1,
                            marginLeft: theme.gridUnit * 0.5,
                            flexShrink: 0,
                          }}
                        />
                      ) : null)}
                  </span>
                }
              >
                <div
                  style={{
                    maxHeight: theme.gridUnit * 30,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: theme.gridUnit * 1.5,
                  }}
                >
                  {isLoadingCustom ? (
                    <div>{t('Loading...')}</div>
                  ) : groupItems.length ? (
                    <>
                      {visibleDynamicItems.map((customItem, index) => (
                        <div key={index}>{formatTitle(customItem.title)}</div>
                      ))}
                      {hasMoreDynamicItems && (
                        <StyledShowMoreButton
                          onClick={e => {
                            e.stopPropagation();
                            setVisibleDynamicItemsCountById(prev => ({
                              ...prev,
                              [idKey]:
                                (prev[idKey] ?? VISIBLE_ITEMS_COUNT) +
                                SHOW_MORE_ITEMS_COUNT,
                            }));
                          }}
                        >
                          {t('Show more')}
                        </StyledShowMoreButton>
                      )}
                    </>
                  ) : (
                    <div>{t('No items')}</div>
                  )}
                </div>
              </Panel>
            </StyledCollapse>
          ) : isBeingEdited ? (
            <Input
              bordered={false}
              value={editingDynamicName.toUpperCase()}
              onChange={e => onEditingNameChange?.(e.target.value)}
              onClick={e => e.stopPropagation()}
              autoFocus
              style={{
                border: 'none',
                padding: `${theme.gridUnit * 0.375}px ${
                  theme.gridUnit * 19
                }px ${theme.gridUnit * 0.375}px ${theme.gridUnit * 1.5}px`,
              }}
            />
          ) : (
            <StyledCollapse ghost style={{ width: '100%' }}>
              <Panel
                key="dynamic"
                header={
                  <div
                    style={{
                      display: 'flex',
                      gap: theme.gridUnit,
                      alignItems: 'center',
                    }}
                  >
                    <span
                      title={title as string}
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {title}
                    </span>
                    <Popover
                      align={{
                        offset: [-theme.gridUnit * 3, -theme.gridUnit * 0.5],
                      }}
                      content={<DynamicProductInfo dynamicData={dynamicData} />}
                      trigger={['click']}
                      placement="bottomLeft"
                    >
                      <Icons.Eye
                        iconSize="l"
                        style={{ flexShrink: 0 }}
                        onClick={e => {
                          e.stopPropagation();
                        }}
                      />
                    </Popover>
                  </div>
                }
              >
                <div
                  style={{
                    maxHeight: theme.gridUnit * 30,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: theme.gridUnit * 1.5,
                  }}
                >
                  {groupItems.length ? (
                    <>
                      {visibleDynamicItems.map((dynamicItem, index) => (
                        <div key={index}>{formatTitle(dynamicItem.title)}</div>
                      ))}
                      {hasMoreDynamicItems && (
                        <StyledShowMoreButton
                          onClick={e => {
                            e.stopPropagation();
                            setVisibleDynamicItemsCountById(prev => ({
                              ...prev,
                              [idKey]:
                                (prev[idKey] ?? VISIBLE_ITEMS_COUNT) +
                                SHOW_MORE_ITEMS_COUNT,
                            }));
                          }}
                        >
                          {t('Show more')}
                        </StyledShowMoreButton>
                      )}
                    </>
                  ) : (
                    <div>{t('No items')}</div>
                  )}
                </div>
              </Panel>
            </StyledCollapse>
          )}

          <div
            style={{
              position: 'absolute',
              top: theme.gridUnit,
              right: theme.gridUnit * 2,
              zIndex: 3,
              display: 'flex',
              alignItems: 'center',
              gap: theme.gridUnit,
            }}
          >
            {productMode === 'dynamic' &&
              (isBeingEdited ? (
                <>
                  <StyledAcceptButton
                    type="button"
                    aria-label={t('Apply')}
                    disabled={isDynamicEditApplyDisabled}
                    onClick={event => {
                      event.stopPropagation();
                      onAcceptEditDynamic?.();
                    }}
                  >
                    <Icons.CheckScaled iconSize="xl" aria-hidden />
                  </StyledAcceptButton>
                  <StyledCancelIcon
                    iconSize="xl"
                    onClick={event => {
                      event.stopPropagation();
                      onCancelEditDynamic?.();
                    }}
                  />
                </>
              ) : (
                <StyledEditIcon
                  iconSize="xl"
                  onClick={event => {
                    event.stopPropagation();
                    if (!isAnyEditActive) {
                      onChange(id);
                      onStartEditDynamic?.(idKey);
                    }
                  }}
                  style={{
                    opacity: isAnyEditActive ? 0.3 : 1,
                    pointerEvents: isAnyEditActive ? 'none' : 'auto',
                  }}
                />
              ))}
            {productMode === 'custom' && isOwnCustom && canEditCustom && (
              <StyledEditIcon
                iconSize="xl"
                onClick={event => {
                  event.stopPropagation();
                  if (!isAnyEditActive) {
                    onStartEditCustom?.(item as ProductOption);
                  }
                }}
                style={{
                  opacity: isAnyEditActive ? 0.3 : 1,
                  pointerEvents: isAnyEditActive ? 'none' : 'auto',
                }}
              />
            )}
            {isRemovable && (
              <StyledTrashIcon
                iconSize="xl"
                onClick={event => {
                  event.stopPropagation();
                  if (!isDynamicEditActive) onRemove(id);
                }}
                style={{
                  opacity: isDynamicEditActive ? 0.3 : 1,
                  pointerEvents: isDynamicEditActive ? 'none' : 'auto',
                  marginTop:
                    productMode === 'dynamic' || productMode === 'custom'
                      ? undefined
                      : -theme.gridUnit * 0.5,
                }}
                alt={REMOVE_ALT_BY_TYPE[type]}
              />
            )}
          </div>
        </StyledItemTitle>
      );
    };

    const renderSelectorGroups = () =>
      displayData.map(item => {
        const originalIndex = checkedData.findIndex(
          data => data.key === item.key,
        );

        return (
          <DraggableFilter
            key={item.key}
            onRearrange={onRearrange}
            index={originalIndex}
            filterIds={[`${item.key}`]}
          >
            {renderComponent(item)}
          </DraggableFilter>
        );
      });

    return (
      <StyledWrapper>
        <Container ref={ref}>
          {checkedData.length ? (
            <>
              {renderSelectorGroups()}
              {hasMoreItems && (
                <StyledShowMoreButton
                  onClick={() =>
                    setVisibleItemsCount(prev => prev + SHOW_MORE_ITEMS_COUNT)
                  }
                >
                  {t('Show more')}
                </StyledShowMoreButton>
              )}
            </>
          ) : (
            <StyledWarning>{`! ${t(warningText)}`}</StyledWarning>
          )}
        </Container>

        {!isCustomMode && (
          <StyledBottomWarning>
            <StyledInfoIcon iconSize="l" />
            min: 1, max: {maxQuantity}
          </StyledBottomWarning>
        )}
      </StyledWrapper>
    );
  },
);

export default React.memo(SelectorTitleContainer);
