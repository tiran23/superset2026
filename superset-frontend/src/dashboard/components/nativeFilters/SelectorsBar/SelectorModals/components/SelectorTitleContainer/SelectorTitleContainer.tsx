import React, { forwardRef, useState } from 'react';
import type { DataNode } from 'antd/es/tree';
import { styled, t } from '@superset-ui/core';

import {
  Container,
  StyledBottomWarning,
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
import DynamicRatingInfo from '../../ProductModal/ProductConstructorModal/ui/DynamicRatingInfo';

const VISIBLE_ITEMS_COUNT = 150;
const SHOW_MORE_ITEMS_COUNT = 100;
const TAB_SIZE = theme.gridUnit * 4;

interface Props {
  onChange: (id: string | number) => void;
  formatTitle: (value: string, options?: any) => string;
  currentSelectorId: string;
  onRemove: (id: string | number) => void;
  checkedData: Array<DataNode & { fullTitle?: string }>;
  onRearrange: (dragIndex: number, targetIndex: number) => void;
  type: 'market' | 'product';
  maxQuantity: number;
}

const StyledCollapse = styled(Collapse)`
  .ant-collapse-item {
    .ant-collapse-header {
      font-weight: bold;
      margin: ${({ theme }) =>
        `-${theme.gridUnit * 2.5}px -${theme.gridUnit * 4.5}px`};
      text-transform: uppercase;
      padding-left: ${({ theme }) => theme.gridUnit * 8.25}px;
    }
    .ant-collapse-content-box {
      padding-left: ${({ theme }) => theme.gridUnit * 3.5}px;
      padding-top: ${({ theme }) => theme.gridUnit}px !important;
    }
  }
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
      formatTitle = v => v,
    },
    ref,
  ) => {
    const warningText = `Choose at least one ${type} from hierarchy`;

    const [visibleItemsCount, setVisibleItemsCount] =
      useState(VISIBLE_ITEMS_COUNT);
    const [visibleDynamicItemsCountById, setVisibleDynamicItemsCountById] =
      useState<Record<string, number>>({});

    const displayData = checkedData.slice(0, visibleItemsCount);
    const hasMoreItems = checkedData.length > visibleItemsCount;
    const { Panel } = Collapse;

    const renderComponent = (item: DataNode & { fullTitle?: string }) => {
      const {
        key: id,
        title,
        productMode,
        dynamicData,
      } = item as ProductOption;

      const idKey = String(id);
      const visibleDynamicItemsCount =
        visibleDynamicItemsCountById[idKey] ?? VISIBLE_ITEMS_COUNT;
      const dynamicItems = dynamicData?.items || [];
      const visibleDynamicItems = dynamicItems.slice(
        0,
        visibleDynamicItemsCount,
      );
      const hasMoreDynamicItems =
        dynamicItems.length > visibleDynamicItemsCount;

      const isActive = currentSelectorId === id;

      return (
        <StyledItemTitle
          role="tab"
          key={`selector-title-tab-${id}`}
          onClick={() => onChange(id)}
          className={isActive ? 'active' : ''}
        >
          {productMode !== 'dynamic' ? (
            <div css={{ display: 'flex', width: '100%' }}>
              <StyledText>{formatTitle(title as string)}</StyledText>
            </div>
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
                    {title}
                    <Popover
                      align={{
                        offset: [-theme.gridUnit * 3, -theme.gridUnit * 0.5],
                      }}
                      content={
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            borderRadius: theme.gridUnit,
                            gap: theme.gridUnit,
                            maxHeight: theme.gridUnit * 100,
                            overflowY: 'auto',
                          }}
                        >
                          {dynamicData?.ratingData && (
                            <DynamicRatingInfo
                              ratingData={dynamicData?.ratingData}
                            />
                          )}
                          <span
                            style={{ fontWeight: 'bold', fontStyle: 'italic' }}
                          >
                            {dynamicData?.hierarchyName}
                          </span>
                          {dynamicData?.hierarchy
                            ?.filter(
                              level =>
                                level.selected || level.filteredNames?.length,
                            )
                            .map(level => {
                              const hasFilteredNames =
                                level.filteredNames?.length > 0;

                              return (
                                <div
                                  key={level.name}
                                  style={{
                                    paddingLeft: TAB_SIZE,
                                  }}
                                >
                                  <span
                                    style={{
                                      textDecoration: level.selected
                                        ? 'underline'
                                        : 'none',
                                      fontWeight: level.selected
                                        ? 'bold'
                                        : 'normal',
                                    }}
                                  >
                                    {level.name}
                                  </span>
                                  {hasFilteredNames && level.reversedFilter && (
                                    <div
                                      style={{
                                        paddingLeft: TAB_SIZE,
                                        color: theme.colors.grayscale.base,
                                      }}
                                    >
                                      {`${t('All except')}:`}
                                    </div>
                                  )}
                                  {hasFilteredNames &&
                                    level.filteredNames.map((name, i) => (
                                      <div
                                        key={`${level.name}-${i}`}
                                        style={{ paddingLeft: TAB_SIZE }}
                                      >
                                        {name}
                                      </div>
                                    ))}
                                </div>
                              );
                            })}
                        </div>
                      }
                      trigger={['click']}
                      placement="bottomLeft"
                    >
                      <Icons.Eye
                        iconSize="l"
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
                  {dynamicItems.length ? (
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

          <div css={{ alignSelf: 'start', marginLeft: 'auto', zIndex: 3 }}>
            <StyledTrashIcon
              iconSize="xl"
              onClick={event => {
                event.stopPropagation();
                onRemove(id);
              }}
              alt={type === 'market' ? 'RemoveMarket' : 'RemoveProduct'}
            />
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

        <StyledBottomWarning>
          <StyledInfoIcon iconSize="l" />
          min: 1, max: {maxQuantity}
        </StyledBottomWarning>
      </StyledWrapper>
    );
  },
);

export default React.memo(SelectorTitleContainer);
