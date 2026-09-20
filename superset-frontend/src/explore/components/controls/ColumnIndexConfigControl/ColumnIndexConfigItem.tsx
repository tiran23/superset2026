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
import React, { useEffect, useState } from 'react';
import Popover from 'src/components/Popover';
import Select from 'src/components/Select/Select';
import { Row, Col, Checkbox } from 'antd';
import { InputNumber } from 'src/components/Input';
import Button from 'src/components/Button';
import { styled, t, useTheme } from '@superset-ui/core';
import {
  Comparator,
  D3_FORMAT_OPTIONS,
  MultipleValueComparators,
} from '@superset-ui/chart-controls';
import {
  EyeInvisibleOutlined,
  BorderLeftOutlined,
  BorderRightOutlined,
  PlusOutlined,
  DeleteOutlined,
  BarChartOutlined,
  CaretDownOutlined,
  CaretUpOutlined,
  MinusOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import Icons from 'src/components/Icons';
import { CheckboxChangeEvent } from 'antd/lib/checkbox';
import { ColumnIndexConfig, CustomConditionalFormarringConfig } from './types';
import ColorPickerControl from '../ColorPickerControl';

const colorConsts = [
  { r: 31, g: 168, b: 201, a: 1 },
  { r: 69, g: 78, b: 124, a: 1 },
  { r: 90, g: 193, b: 137, a: 1 },
  { r: 255, g: 127, b: 68, a: 1 },
  { r: 102, g: 102, b: 102, a: 1 },
  { r: 224, g: 67, b: 85, a: 1 },
  { r: 252, g: 199, b: 0, a: 1 },
];

const FullWidthInputNumber = styled(InputNumber)`
  width: 100%;
`;

const JustifyEnd = styled.div`
  display: flex;
  justify-content: flex-end;
`;

const FormField = styled.div`
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
`;

const FormLabel = styled.label`
  display: block;
  margin-bottom: ${({ theme }) => theme.gridUnit}px;
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  color: ${({ theme }) => theme.colors.grayscale.dark1};
`;

const ErrorMessage = styled.div`
  color: ${({ theme }) => theme.colors.error.base};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  margin-top: ${({ theme }) => theme.gridUnit}px;
`;

const operatorOptions = [
  { value: Comparator.None, label: t('None') },
  { value: Comparator.GreaterThan, label: '>' },
  { value: Comparator.LessThan, label: '<' },
  { value: Comparator.GreaterOrEqual, label: '≥' },
  { value: Comparator.LessOrEqual, label: '≤' },
  { value: Comparator.Equal, label: '=' },
  { value: Comparator.NotEqual, label: '≠' },
  { value: Comparator.Between, label: '< x <' },
  { value: Comparator.BetweenOrEqual, label: '≤ x ≤' },
  { value: Comparator.BetweenOrLeftEqual, label: '≤ x <' },
  { value: Comparator.BetweenOrRightEqual, label: '< x ≤' },
];

const d3NumberFormatOptions = D3_FORMAT_OPTIONS.map(([value, label]) => ({
  value,
  label,
}));

const isOperatorMultiValue = (operator?: Comparator) =>
  operator && MultipleValueComparators.includes(operator);

const isOperatorNone = (operator?: Comparator) =>
  !operator || operator === Comparator.None;

type ColumnIndexConfigItemProps = {
  config: ColumnIndexConfig;
  isText: boolean;
  listIndex: number;
  onChange: (config: ColumnIndexConfig) => void;
  onDelete: () => void;
  allIndexes: number[];
  openedIndex: number | null;
  onOpenChange: (index: number | null) => void;
  configIndex: number;
};

export default function ColumnIndexConfigItem({
  config,
  isText = false,
  onChange,
  onDelete,
  allIndexes,
  openedIndex,
  onOpenChange,
  configIndex,
}: ColumnIndexConfigItemProps) {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);

  const [formData, setFormData] = useState<ColumnIndexConfig>({
    columnIndex: config.columnIndex ?? 0,
    defaultSort: config.defaultSort,
    horizontalAlign: config.horizontalAlign ?? 'left',
    fontWeight: config.fontWeight ?? 'normal',
    d3NumberFormat: config.d3NumberFormat,
    cellValueD3Format: config.cellValueD3Format,
    cellTitleD3Format: config.cellTitleD3Format,
    d3TimeFormat: config.d3TimeFormat,
    d3SmallNumberFormat: config.d3SmallNumberFormat,
    fractionDigits: config.fractionDigits,
    currencyFormat: config.currencyFormat,
    borderLeft: config.borderLeft ?? false,
    borderRight: config.borderRight ?? false,
    conditionalFormatting: config.conditionalFormatting ?? [],
    hideColumn: config.hideColumn ?? false,
    showHistogram: config.showHistogram ?? false,
    customWidth: config.customWidth ?? false,
    minWidth: config.minWidth ?? 0,
    maxWidth: config.maxWidth ?? 0,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const updateFormData = (updates: Partial<ColumnIndexConfig>) => {
    setFormData(prev => ({ ...prev, ...updates }));
    // Clear errors when user changes value
    const errorKeys = Object.keys(updates);
    setErrors(prev => {
      const newErrors = { ...prev };
      errorKeys.forEach(key => {
        delete newErrors[key];
      });
      return newErrors;
    });
  };

  const updateConditionalFormatting = (
    cf_index: number,
    updates: Partial<CustomConditionalFormarringConfig>,
  ) => {
    setFormData(prev => ({
      ...prev,
      conditionalFormatting:
        prev.conditionalFormatting?.map((cf, index) =>
          index === cf_index ? { ...cf, ...updates } : cf,
        ) ?? [],
    }));
    // Clear conditional formatting errors
    setErrors(prev => {
      const newErrors = { ...prev };
      Object.keys(updates).forEach(key => {
        delete newErrors[`conditionalFormatting.${key}`];
      });
      return newErrors;
    });
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (formData.columnIndex === undefined || formData.columnIndex < 0) {
      newErrors.columnIndex = t('Required');
    }

    const cf = formData.conditionalFormatting;
    if (cf) {
      cf.forEach(cf => {
        if (!cf.operator || cf.operator === Comparator.None) {
          // No validation needed for None
        } else if (isOperatorMultiValue(cf.operator)) {
          if (cf.targetValueLeft === undefined || cf.targetValueLeft === null) {
            newErrors['conditionalFormatting.targetValueLeft'] = t('Required');
          }
          if (
            cf.targetValueRight === undefined ||
            cf.targetValueRight === null
          ) {
            newErrors['conditionalFormatting.targetValueRight'] = t('Required');
          }
          if (
            cf.targetValueLeft !== undefined &&
            cf.targetValueRight !== undefined &&
            cf.targetValueLeft >= cf.targetValueRight
          ) {
            newErrors['conditionalFormatting.targetValueLeft'] = t(
              'This value should be smaller than the right target value',
            );
          }
          if (
            cf.targetValueLeft !== undefined &&
            cf.targetValueRight !== undefined &&
            cf.targetValueRight <= cf.targetValueLeft
          ) {
            newErrors['conditionalFormatting.targetValueRight'] = t(
              'This value should be greater than the left target value',
            );
          }
        } else if (cf.targetValue === undefined || cf.targetValue === null) {
          newErrors['conditionalFormatting.targetValue'] = t('Required');
        }
      });
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = () => {
    if (validate()) {
      setVisible(false);
      onOpenChange(null);
      onChange(formData);
    }
  };

  const createLabel = () => `Column ${formData.columnIndex + 1}`;
  const getDefaultSortIcon = () => {
    if (formData.defaultSort === 'asc') {
      return <CaretUpOutlined />;
    }
    if (formData.defaultSort === 'desc') {
      return <CaretDownOutlined />;
    }
    return <MinusOutlined />;
  };

  const getDefaultSortLabel = () => {
    if (formData.defaultSort === 'asc') {
      return t('Default sort: ascending');
    }
    if (formData.defaultSort === 'desc') {
      return t('Default sort: descending');
    }
    return t('Default sort: disabled');
  };

  const toggleDefaultSort = () => {
    if (formData.defaultSort === 'asc') {
      updateFormData({ defaultSort: 'desc' });
      return;
    }
    if (formData.defaultSort === 'desc') {
      updateFormData({ defaultSort: undefined });
      return;
    }
    updateFormData({ defaultSort: 'asc' });
  };

  useEffect(() => {
    if (!config.defaultSort) {
      updateFormData({ defaultSort: undefined });
    }
  }, [config.defaultSort]);

  return (
    <Popover
      overlayInnerStyle={{ width: '650px' }}
      title={t('Configure column')}
      content={
        <div css={{ padding: theme.gridUnit * 2 }}>
          <div
            css={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: theme.gridUnit * 2,
            }}
          >
            <FormField
              css={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: theme.gridUnit * 2,
              }}
            >
              <FormLabel>{t('Column №')}</FormLabel>
              <InputNumber
                min={0}
                style={{ width: 55 }}
                value={formData.columnIndex + 1}
                onChange={value =>
                  updateFormData({
                    columnIndex:
                      value === null || value === undefined
                        ? 0
                        : ((+value - 1) as number),
                  })
                }
              />
              {errors.columnIndex && (
                <ErrorMessage>{errors.columnIndex}</ErrorMessage>
              )}
              {allIndexes.includes(formData.columnIndex) && (
                <ErrorMessage>{t('Duplicate column settings')}</ErrorMessage>
              )}
            </FormField>
            <FormField>
              <Button
                buttonStyle={formData.hideColumn ? 'primary' : 'default'}
                onClick={() =>
                  updateFormData({
                    hideColumn: !formData.hideColumn,
                    defaultSort: undefined,
                  })
                }
                icon={<EyeInvisibleOutlined />}
              />
            </FormField>
            <FormField>
              <Button
                buttonStyle={formData.borderLeft ? 'primary' : 'default'}
                onClick={() =>
                  updateFormData({ borderLeft: !formData.borderLeft })
                }
                icon={<BorderLeftOutlined />}
              />
            </FormField>
            <FormField>
              <Button
                buttonStyle={formData.borderRight ? 'primary' : 'default'}
                onClick={() =>
                  updateFormData({ borderRight: !formData.borderRight })
                }
                icon={<BorderRightOutlined />}
              />
            </FormField>
            <FormField>
              <Button
                buttonStyle={formData.showHistogram ? 'primary' : 'default'}
                onClick={() =>
                  updateFormData({ showHistogram: !formData.showHistogram })
                }
                icon={<BarChartOutlined />}
              />
            </FormField>
            <FormField style={{ marginRight: isText ? 'auto' : 0 }}>
              <Button
                buttonStyle={formData.customWidth ? 'primary' : 'default'}
                onClick={() =>
                  updateFormData({ customWidth: !formData.customWidth })
                }
                icon={<ColumnWidthOutlined />}
              />
            </FormField>
            {!isText && (
              <>
                <FormField>
                  <Button
                    buttonStyle={formData.defaultSort ? 'primary' : 'default'}
                    onClick={toggleDefaultSort}
                    icon={getDefaultSortIcon()}
                    tooltip={getDefaultSortLabel()}
                    disabled={formData.hideColumn}
                  />
                </FormField>
                <FormField style={{ marginLeft: 'auto' }}>
                  <Button
                    onClick={() =>
                      updateFormData({
                        conditionalFormatting: [
                          ...(formData.conditionalFormatting ?? []),
                          {
                            operator: Comparator.None,
                            figure: undefined,
                            figureColor:
                              (colorConsts[
                                (formData.conditionalFormatting?.length ?? 0) %
                                  colorConsts.length
                              ] as {
                                r: number;
                                g: number;
                                b: number;
                                a: number;
                              }) ?? undefined,
                            useColorOnText: false,
                          },
                        ],
                      })
                    }
                    icon={<PlusOutlined />}
                  />
                </FormField>
              </>
            )}
          </div>

          <Row gutter={[16, 0]}>
            <Col span={12}>
              <FormField>
                <FormLabel>{t('Cell value format')}</FormLabel>
                <Select
                  ariaLabel={t('Cell value format')}
                  value={formData.cellValueD3Format}
                  allowClear
                  options={d3NumberFormatOptions}
                  onChange={value =>
                    updateFormData({
                      cellValueD3Format: (value as string) || undefined,
                    })
                  }
                  placeholder={t('D3 format, e.g. ,.2f')}
                />
              </FormField>
            </Col>
            <Col span={12}>
              <FormField>
                <FormLabel>{t('Cell title format')}</FormLabel>
                <Select
                  ariaLabel={t('Cell title format')}
                  value={formData.cellTitleD3Format}
                  allowClear
                  options={d3NumberFormatOptions}
                  onChange={value =>
                    updateFormData({
                      cellTitleD3Format: (value as string) || undefined,
                    })
                  }
                  placeholder={t('D3 format, e.g. ,.4f')}
                />
              </FormField>
            </Col>
          </Row>
          {formData.customWidth && (
            <Row gutter={[16, 0]}>
              <Col span={12}>
                <FormField>
                  <FormLabel>{t('Min width')}</FormLabel>
                  <InputNumber
                    style={{ width: '100%' }}
                    value={formData.minWidth}
                    onChange={value =>
                      updateFormData({ minWidth: value as number })
                    }
                  />
                </FormField>
              </Col>
              <Col span={12}>
                <FormField>
                  <FormLabel>{t('Max width')}</FormLabel>
                  <InputNumber
                    style={{ width: '100%' }}
                    value={formData.maxWidth}
                    onChange={value =>
                      updateFormData({ maxWidth: value as number })
                    }
                  />
                </FormField>
              </Col>
            </Row>
          )}
          {formData.conditionalFormatting?.map((cf, cf_index) => {
            const operator = cf?.operator;
            const showMultiValueFields =
              operator && isOperatorMultiValue(operator);
            const showSingleValueField =
              operator &&
              !isOperatorNone(operator) &&
              !isOperatorMultiValue(operator);

            return (
              <div
                key={cf_index}
                css={{
                  display: 'flex',
                  gap: theme.gridUnit * 2,
                  alignItems: 'end',
                  borderTop: `1px solid ${theme.colors.grayscale.light2}`,
                  justifyContent: 'space-between',
                  paddingTop: theme.gridUnit,
                }}
              >
                <FormField style={{ width: '60px' }}>
                  <FormLabel>{t('Color')}</FormLabel>
                  <ColorPickerControl
                    value={cf?.figureColor}
                    onChange={(
                      value:
                        | { r: number; g: number; b: number; a?: number }
                        | undefined,
                    ) =>
                      updateConditionalFormatting(cf_index, {
                        figureColor: value,
                      })
                    }
                  />
                </FormField>
                <FormField style={{ width: '60px' }}>
                  <FormLabel>{t('Figure')}</FormLabel>
                  <Select
                    ariaLabel={t('Figure')}
                    value={cf?.figure}
                    allowClear
                    onChange={value =>
                      updateConditionalFormatting(cf_index, {
                        figure: value as
                          | 'triangle-down'
                          | 'triangle-up'
                          | 'dash',
                      })
                    }
                    options={[
                      { value: 'triangle-down', label: <CaretDownOutlined /> },
                      { value: 'triangle-up', label: <CaretUpOutlined /> },
                      { value: 'dash', label: <MinusOutlined /> },
                    ]}
                  />
                </FormField>
                <FormField style={{ width: '60px' }}>
                  <FormLabel>{t('Operator')}</FormLabel>
                  <Select
                    ariaLabel={t('Operator')}
                    value={operator ?? Comparator.None}
                    onChange={value =>
                      updateConditionalFormatting(cf_index, {
                        operator: value as Comparator,
                        // Clear target values when operator changes
                        targetValue: undefined,
                        targetValueLeft: undefined,
                        targetValueRight: undefined,
                      })
                    }
                    options={operatorOptions}
                  />
                </FormField>
                {showMultiValueFields && (
                  <>
                    <FormField style={{ width: '172px' }}>
                      <FormLabel>{t('Left value')}</FormLabel>
                      <FullWidthInputNumber
                        value={cf?.targetValueLeft}
                        onChange={value =>
                          updateConditionalFormatting(cf_index, {
                            targetValueLeft: value as number,
                          })
                        }
                      />
                      {errors['conditionalFormatting.targetValueLeft'] && (
                        <ErrorMessage>
                          {errors['conditionalFormatting.targetValueLeft']}
                        </ErrorMessage>
                      )}
                    </FormField>
                    <FormField style={{ width: '172px' }}>
                      <FormLabel>{t('Right value')}</FormLabel>
                      <FullWidthInputNumber
                        value={cf?.targetValueRight}
                        onChange={value =>
                          updateConditionalFormatting(cf_index, {
                            targetValueRight: value as number,
                          })
                        }
                      />
                      {errors['conditionalFormatting.targetValueRight'] && (
                        <ErrorMessage>
                          {errors['conditionalFormatting.targetValueRight']}
                        </ErrorMessage>
                      )}
                    </FormField>
                  </>
                )}

                {showSingleValueField && (
                  <FormField style={{ width: '355px' }}>
                    <FormLabel>{t('Target value')}</FormLabel>
                    <FullWidthInputNumber
                      value={cf?.targetValue}
                      onChange={value =>
                        updateConditionalFormatting(cf_index, {
                          targetValue: value as number,
                        })
                      }
                    />
                    {errors['conditionalFormatting.targetValue'] && (
                      <ErrorMessage>
                        {errors['conditionalFormatting.targetValue']}
                      </ErrorMessage>
                    )}
                  </FormField>
                )}
                <FormField
                  style={{
                    width: '35px',
                    textAlign: 'end',
                    marginLeft: 'auto',
                  }}
                >
                  <Button
                    icon={<DeleteOutlined />}
                    onClick={() =>
                      updateFormData({
                        conditionalFormatting:
                          formData.conditionalFormatting?.filter(
                            (_, index) => index !== cf_index,
                          ),
                      })
                    }
                  />
                </FormField>
              </div>
            );
          })}

          <FormField style={{ marginTop: theme.gridUnit * 2 }}>
            <JustifyEnd>
              <Button onClick={handleSave} buttonStyle="primary">
                {t('Apply')}
              </Button>
            </JustifyEnd>
          </FormField>
        </div>
      }
      visible={visible}
      onVisibleChange={visible => {
        if (typeof openedIndex !== 'number' && visible) {
          setVisible(true);
          onOpenChange(configIndex);
        }
      }}
      trigger={['click']}
      overlayStyle={{ width: '500px' }}
    >
      <div
        css={{
          display: 'flex',
          alignItems: 'center',
          cursor: 'pointer',
          padding: `${theme.gridUnit}px ${2 * theme.gridUnit}px`,
          borderBottom: `1px solid ${theme.colors.grayscale.light2}`,
          position: 'relative',
          '&:last-child': {
            borderBottom: 'none',
          },
          '&:hover': {
            background: theme.colors.grayscale.light4,
          },
        }}
      >
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            onDelete();
          }}
          css={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: theme.gridUnit,
            marginRight: theme.gridUnit,
            color: theme.colors.grayscale.light1,
            '&:hover': {
              color: theme.colors.error.base,
            },
          }}
        >
          <Icons.XSmall iconColor="currentColor" />
        </button>
        <span>
          {createLabel()} {formData.hideColumn && <EyeInvisibleOutlined />}{' '}
          {formData.defaultSort === 'asc' && <CaretUpOutlined />}
          {formData.defaultSort === 'desc' && <CaretDownOutlined />}
        </span>
        <i
          className="fa fa-caret-right"
          css={{
            position: 'absolute',
            right: 3 * theme.gridUnit,
            top: '50%',
            transform: 'translateY(-50%)',
            color: theme.colors.grayscale.light1,
          }}
        />
      </div>
    </Popover>
  );
}
