import { styled, t } from '@superset-ui/core';
import { Collapse, Input, Popconfirm, Popover } from 'antd';
import React, { useState } from 'react';
import Button from 'src/components/Button';
import { ChartSwap, GroupSwap } from 'src/dashboard/features/facts/types';
import { theme } from 'src/preamble';
import {
  DeleteOutlined,
  PlusOutlined,
  HolderOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import { getFactOptionValues, getGroupSwapAvailableOptions } from '../utils';
import { StyledHeader } from '../components';

const StyledAddButtonContainer = styled.div`
  display: flex;
  justify-content: space-between;
  padding: 0 ${({ theme }) => theme.gridUnit * 4}px;
  margin-bottom: ${({ theme }) => theme.gridUnit * 4}px;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;
const StyledAddButtonTitle = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.primary.base};
`;

const ChartTitleContainer = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  font-weight: 600;
  padding: 0 ${({ theme }) => theme.gridUnit * 2}px;
  color: ${({ theme }) => theme.colors.primary.base};
  margin-top: ${({ theme }) => theme.gridUnit * 2}px;
`;
const ChartSubtitleContainer = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  font-weight: 400;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

const OptionElement = styled.span`
  padding: ${({ theme }) => theme.gridUnit}px;
  margin: ${({ theme }) => theme.gridUnit}px;
  // color: ${({ theme }) => theme.colors.primary.base};
  background-color: ${({ theme }) => theme.colors.grayscale.light3};
  border-radius: ${({ theme }) => theme.borderRadius}px;
`;

const OptionElementContainer = styled.div`
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  margin: ${({ theme }) => theme.gridUnit}px;
  border-radius: ${({ theme }) => theme.borderRadius}px;
  border: 1px dotted ${({ theme }) => theme.colors.grayscale.light2};
  background-color: white;
`;

const OptionContainer = styled.div`
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
  padding: ${({ theme }) => theme.gridUnit}px;
  background-color: ${({ theme }) => theme.colors.primary.light4};
  border-radius: ${({ theme }) => theme.borderRadius}px;
`;

const OptionEmptyElement = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.base};
  text-align: center;
`;

interface GroupSwapsProps {
  groupSwaps: GroupSwap[];
  setGroupSwaps: React.Dispatch<React.SetStateAction<GroupSwap[]>>;
  facts: ChartSwap[];
  charts: {
    sliceId: string;
    sliceName: string;
  }[];
}

const getHeaderText = (header: string) => <StyledHeader>{header}</StyledHeader>;

export const GroupSwaps = ({
  groupSwaps,
  setGroupSwaps,
  facts,
  charts,
}: GroupSwapsProps) => {
  const [draggingSwapId, setDraggingSwapId] = useState<{
    swapSliceId: string | number;
    swapDatasouceId: number;
    swapValueId: string;
    parentColId: string;
  } | null>(null);

  const allOptionsValues = getFactOptionValues(facts);
  return (
    <div>
      <StyledAddButtonContainer>
        <StyledAddButtonTitle>{t('Group swaps list')}</StyledAddButtonTitle>
        <Button
          buttonStyle="primary"
          onClick={() => {
            setGroupSwaps([
              ...groupSwaps,
              {
                name: `Group swap ${groupSwaps.length + 1}`,
                groupId: Date.now(),
                options: [],
                defaultOptionId: null,
                selectedOptionId: null,
              },
            ]);
          }}
        >
          {t('Add Group Swap')}
        </Button>
      </StyledAddButtonContainer>
      <Collapse accordion>
        {groupSwaps.map(groupSwap => (
          <Collapse.Panel
            key={groupSwap.groupId}
            header={
              <div
                style={{
                  display: 'flex',
                  gap: theme.gridUnit * 2,
                  justifyContent: 'space-between',
                  marginTop: theme.gridUnit * -1,
                  fontWeight: 'bold',
                }}
              >
                <Input
                  allowClear
                  onClick={e => e.stopPropagation()}
                  style={{ width: '50%' }}
                  value={groupSwap.name}
                  // bordered={false}
                  onChange={e => {
                    setGroupSwaps(
                      groupSwaps.map(prevGroupSwap =>
                        prevGroupSwap.groupId === groupSwap.groupId
                          ? { ...prevGroupSwap, name: e.target.value }
                          : prevGroupSwap,
                      ),
                    );
                  }}
                />
                <span>
                  <Button
                    buttonStyle="primary"
                    onClick={e => {
                      e.stopPropagation();

                      setGroupSwaps(
                        groupSwaps.map(prevGroupSwap =>
                          prevGroupSwap.groupId === groupSwap.groupId
                            ? {
                                ...prevGroupSwap,
                                options: [
                                  ...prevGroupSwap.options,
                                  {
                                    optionId: Date.now(),
                                    name: `Option ${
                                      prevGroupSwap.options.length + 1
                                    }`,
                                    selectedGroupSwapId: null,
                                    groupSwaps: [],
                                  },
                                ],
                              }
                            : prevGroupSwap,
                        ),
                      );
                    }}
                  >
                    <PlusOutlined />
                  </Button>
                  <Popconfirm
                    title={t('Delete option?')}
                    onConfirm={() => {
                      setGroupSwaps(
                        groupSwaps.filter(
                          prevGroupSwap =>
                            prevGroupSwap.groupId !== groupSwap.groupId,
                        ),
                      );
                    }}
                    onCancel={e => e?.stopPropagation()}
                  >
                    <Button
                      buttonStyle="danger"
                      onClick={e => e.stopPropagation()}
                    >
                      <DeleteOutlined />
                    </Button>
                  </Popconfirm>
                </span>
              </div>
            }
          >
            {/* <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                style={{ marginBottom: theme.gridUnit * 2 }}
                onClick={() => {
                  setGroupSwaps(
                    groupSwaps.map(prevGroupSwap =>
                      prevGroupSwap.groupId === groupSwap.groupId
                        ? {
                            ...prevGroupSwap,
                            options: [
                              ...prevGroupSwap.options,
                              {
                                optionId: Date.now(),
                                name: `Option ${
                                  prevGroupSwap.options.length + 1
                                }`,
                                selectedGroupSwapId: null,
                                groupSwaps: [],
                              },
                            ],
                          }
                        : prevGroupSwap,
                    ),
                  );
                }}
              >
                {t('Add Option')}
              </Button>
            </div> */}
            <div style={{ display: 'flex', gap: theme.gridUnit * 2 }}>
              <div
                style={{
                  width: '50%',
                  borderRight: `1px solid ${theme.colors.grayscale.light2}`,
                  paddingRight: theme.gridUnit * 2,
                  maxHeight: 390,
                  overflowY: 'scroll',
                }}
              >
                {getGroupSwapAvailableOptions(groupSwaps, facts, groupSwap).map(
                  fact => (
                    <div key={fact.sliceId}>
                      <ChartTitleContainer>
                        {t('Chart')}:{' '}
                        {
                          charts.find(chart => +chart.sliceId === +fact.sliceId)
                            ?.sliceName
                        }
                      </ChartTitleContainer>
                      <div>
                        {fact.swaps.map((swap, index) => (
                          <div key={index}>
                            <ChartSubtitleContainer>
                              {t('Placeholder')}: {swap.name}
                            </ChartSubtitleContainer>
                            <OptionElementContainer>
                              {swap.swapValues.map(value => (
                                <OptionElement
                                  key={value.id}
                                  style={{
                                    cursor: 'move',
                                    backgroundColor: (function () {
                                      const selectedIds = groupSwap.options
                                        .map(option =>
                                          option.groupSwaps.map(
                                            swap => swap.swapValueId,
                                          ),
                                        )
                                        .flat(2);
                                      if (selectedIds.includes(value.id))
                                        return theme.colors.success.light1;
                                      const swapIds = swap.swapValues.map(
                                        v => v.id,
                                      );
                                      if (
                                        swapIds.some(s =>
                                          selectedIds.includes(s),
                                        )
                                      )
                                        return theme.colors.warning.light1;
                                    })?.(),
                                  }}
                                  draggable
                                  onDragStart={e => {
                                    e.dataTransfer.setData(
                                      'text/plain',
                                      value.id,
                                    ); // нужно что‑то перенести
                                    e.dataTransfer.effectAllowed = 'move';
                                    setDraggingSwapId({
                                      swapSliceId: fact.sliceId,
                                      swapDatasouceId: fact.datasouceId,
                                      swapValueId: value.id,
                                      parentColId: swap.parentCol.id,
                                    });
                                  }}
                                  onDragOver={e => {
                                    e.preventDefault();
                                  }}
                                  onDrop={e => {
                                    e.preventDefault();
                                    setDraggingSwapId(null);
                                  }}
                                >
                                  <span>
                                    <HolderOutlined />{' '}
                                    {value.columnName || value.groupName}
                                  </span>
                                </OptionElement>
                              ))}
                            </OptionElementContainer>
                          </div>
                        ))}
                      </div>
                    </div>
                  ),
                )}
              </div>{' '}
              <div
                style={{ width: '50%', maxHeight: 390, overflowY: 'scroll' }}
              >
                {groupSwap.options.map((option, index) => (
                  <OptionContainer
                    onDragOver={e => {
                      e.preventDefault();
                    }}
                    onDrop={e => {
                      e.preventDefault();
                      setDraggingSwapId(null);
                      if (draggingSwapId) {
                        const foundSwapGroup = facts
                          .find(
                            fact => fact.sliceId === draggingSwapId.swapSliceId,
                          )
                          ?.swaps.find(swap =>
                            [swap.defaultValue, ...swap.swapValues].some(
                              value => value.id === draggingSwapId.swapValueId,
                            ),
                          );
                        const foundSwapGroupIds =
                          [
                            foundSwapGroup?.defaultValue,
                            ...(foundSwapGroup?.swapValues || []),
                          ].map(s => s.id) || [];
                        setGroupSwaps(
                          groupSwaps.map(prevGroupSwap =>
                            prevGroupSwap.groupId === groupSwap.groupId
                              ? {
                                  ...prevGroupSwap,
                                  options: prevGroupSwap.options.map(
                                    prevOption =>
                                      prevOption.optionId === option.optionId
                                        ? {
                                            ...prevOption,
                                            groupSwaps: [
                                              ...prevOption.groupSwaps.filter(
                                                s =>
                                                  !foundSwapGroupIds.includes(
                                                    s.swapValueId,
                                                  ),
                                              ),
                                              {
                                                swapSliceId:
                                                  draggingSwapId.swapSliceId,
                                                swapDatasouceId:
                                                  draggingSwapId.swapDatasouceId,
                                                swapValueId:
                                                  draggingSwapId.swapValueId,
                                                parentColId:
                                                  draggingSwapId.parentColId,
                                              },
                                            ],
                                          }
                                        : prevOption,
                                  ),
                                }
                              : prevGroupSwap,
                          ),
                        );
                      }
                    }}
                  >
                    <label
                      style={{ margin: 0, marginLeft: theme.gridUnit * 2 }}
                      htmlFor={`optionName-${option.optionId}`}
                    >
                      {getHeaderText(
                        index === 0
                          ? `${t('Swap group name')} ${t(' (by default)')}`
                          : t('Swap group name'),
                      )}
                    </label>
                    <div
                      key={`optionName-${option.optionId}`}
                      style={{
                        display: 'flex',
                        gap: theme.gridUnit * 2,
                        justifyContent: 'space-between',
                        margin: theme.gridUnit,
                      }}
                    >
                      <Input
                        value={option.name}
                        onChange={e => {
                          setGroupSwaps(
                            groupSwaps.map(prevGroupSwap =>
                              prevGroupSwap.groupId === groupSwap.groupId
                                ? {
                                    ...prevGroupSwap,
                                    options: prevGroupSwap.options.map(
                                      prevOption =>
                                        prevOption.optionId === option.optionId
                                          ? {
                                              ...prevOption,
                                              name: e.target.value,
                                            }
                                          : prevOption,
                                    ),
                                  }
                                : prevGroupSwap,
                            ),
                          );
                        }}
                      />
                      <Button
                        buttonStyle="secondary"
                        onClick={() => {
                          setGroupSwaps(
                            groupSwaps.map(prevGroupSwap =>
                              prevGroupSwap.groupId === groupSwap.groupId
                                ? {
                                    ...prevGroupSwap,
                                    options: prevGroupSwap.options.filter(
                                      prevOption =>
                                        prevOption.optionId !== option.optionId,
                                    ),
                                  }
                                : prevGroupSwap,
                            ),
                          );
                        }}
                      >
                        <DeleteOutlined />
                      </Button>
                    </div>
                    <label
                      htmlFor={`optionGroupSwaps-${option.optionId}`}
                      style={{ margin: 0, marginLeft: theme.gridUnit * 2 }}
                    >
                      {getHeaderText(t('Swap facts list'))}
                    </label>
                    <OptionElementContainer
                      id={`optionGroupSwaps-${option.optionId}`}
                    >
                      {option.groupSwaps.length > 0 ? (
                        option.groupSwaps.map(localGroupSwap => {
                          const foundValue = allOptionsValues.find(
                            value => value.id === localGroupSwap.swapValueId,
                          );
                          return (
                            <Popover
                              title={
                                <div>
                                  <div>
                                    {t('Chart')}:{' '}
                                    {
                                      charts.find(
                                        chart =>
                                          +chart.sliceId ===
                                          +foundValue?.sliceId,
                                      )?.sliceName
                                    }
                                  </div>
                                  <div>
                                    {t('Placeholder')}: {foundValue?.swapName}
                                  </div>
                                </div>
                              }
                            >
                              <OptionElement key={localGroupSwap.swapValueId}>
                                {foundValue?.columnName ||
                                  foundValue?.groupName}
                                <CloseOutlined
                                  style={{ marginLeft: 12 }}
                                  onClick={() =>
                                    setGroupSwaps(
                                      groupSwaps.map(prevGroupSwap =>
                                        prevGroupSwap.groupId ===
                                        groupSwap.groupId
                                          ? {
                                              ...prevGroupSwap,
                                              options:
                                                prevGroupSwap.options.map(
                                                  prevOption =>
                                                    prevOption.optionId ===
                                                    option.optionId
                                                      ? {
                                                          ...prevOption,
                                                          groupSwaps:
                                                            prevOption.groupSwaps.filter(
                                                              s =>
                                                                s.swapValueId !==
                                                                localGroupSwap.swapValueId,
                                                            ),
                                                        }
                                                      : prevOption,
                                                ),
                                            }
                                          : prevGroupSwap,
                                      ),
                                    )
                                  }
                                />
                              </OptionElement>
                            </Popover>
                          );
                        })
                      ) : (
                        <OptionEmptyElement>
                          {t('Drop selected option here')}
                        </OptionEmptyElement>
                      )}
                    </OptionElementContainer>
                  </OptionContainer>
                ))}
              </div>
            </div>
          </Collapse.Panel>
        ))}
      </Collapse>
    </div>
  );
};
