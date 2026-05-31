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
import { styled, css, t, useTheme } from '@superset-ui/core';
import ControlHeader from 'src/explore/components/ControlHeader';
import { useSelector } from 'react-redux';
import Popover from 'src/components/Popover';
import { extractBigNumber } from 'plugins/plugin-chart-echarts/src/BigNumber/utils';
import { InputNumber } from 'src/components/Input';
import {
  Comparator,
  MultipleValueComparators,
} from '@superset-ui/chart-controls';
import Button from 'src/components/Button';
import {
  CaretDownOutlined,
  CaretUpOutlined,
  DeleteOutlined,
  MinusOutlined,
  PlusOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { Col, Row } from 'antd';
import { Select } from 'src/components';
import ColorPickerControl from '../ColorPickerControl';
import {
  ConditionalColorFormattingControlProps,
  ConditionalColorFormattingRule,
} from './types';

const colorPalette = [
  { r: 90, g: 193, b: 137, a: 1 },
  { r: 252, g: 199, b: 0, a: 1 },
  { r: 224, g: 67, b: 85, a: 1 },
  { r: 31, g: 168, b: 201, a: 1 },
  { r: 255, g: 127, b: 68, a: 1 },
];

const RulesContainer = styled.div`
  ${({ theme }) => css`
    padding: ${theme.gridUnit * 2}px;
    border: solid 1px ${theme.colors.grayscale.light2};
    border-radius: ${theme.gridUnit}px;
    background: ${theme.colors.grayscale.light5};
  `}
`;

const RuleSummaryRow = styled.div`
  ${({ theme }) => css`
    display: flex;
    alignitems: center;
    gap: ${theme.gridUnit}px;
    margin-bottom: ${theme.gridUnit}px;
    font-size: ${theme.typography.sizes.s}px;
    color: ${theme.colors.grayscale.dark1};
    &:last-child {
      margin-bottom: 0;
    }
  `}
`;

const FullWidthInputNumber = styled(InputNumber)`
  width: 100%;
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
];

const isOperatorMultiValue = (operator?: Comparator) =>
  operator && MultipleValueComparators.includes(operator);

const isOperatorNone = (operator?: Comparator) =>
  !operator || operator === Comparator.None;

const ConditionalColorFormattingControl = ({
  value = [],
  onChange,
  ...props
}: ConditionalColorFormattingControlProps) => {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);
  const [rules, setRules] = useState<ConditionalColorFormattingRule[]>(
    value ?? [],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setRules(value ?? []);
  }, [value]);

  // через глобальноый стор достаю значение, но используя кэш-функцию из утилов плагина
  const currentBigNumber = useSelector((state: any) => {
    const chartId = state.explore?.chart?.id || 0;
    const data = state.charts?.[chartId]?.queriesResponse?.[0]?.data || [];
    const formData = state.explore?.form_data || {};

    return extractBigNumber(data, formData);
  });

  const handleAddRule = () => {
    const nextColor = colorPalette[rules.length % colorPalette.length];
    const newRule: ConditionalColorFormattingRule = {
      operator: Comparator.None,
      figureColor: nextColor,
    };
    setRules([...rules, newRule]);
  };

  const handleDeleteRule = (index: number) => {
    const updated = rules.filter((_, i) => i !== index);
    setRules(updated);
    setErrors(prev => {
      const clean = { ...prev };
      delete clean[`rules.${index}.value`];
      delete clean[`rules.${index}.left`];
      delete clean[`rules.${index}.right`];
      return clean;
    });
  };

  const handleUpdateRule = (
    index: number,
    updates: Partial<ConditionalColorFormattingRule>,
  ) => {
    const updated = rules.map((rule, i) =>
      i === index ? { ...rule, ...updates } : rule,
    );
    setRules(updated);
    setErrors(prev => {
      const clean = { ...prev };
      delete clean[`rules.${index}.value`];
      delete clean[`rules.${index}.left`];
      delete clean[`rules.${index}.right`];
      return clean;
    });
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    rules.forEach((rule, index) => {
      if (isOperatorNone(rule.operator)) return;

      if (isOperatorMultiValue(rule.operator)) {
        if (
          rule.targetValueLeft === undefined ||
          rule.targetValueLeft === null
        ) {
          newErrors[`rules.${index}.left`] = t('Required');
        }
        if (
          rule.targetValueRight === undefined ||
          rule.targetValueRight === null
        ) {
          newErrors[`rules.${index}.right`] = t('Required');
        }
        if (
          rule.targetValueLeft !== undefined &&
          rule.targetValueRight !== undefined &&
          rule.targetValueLeft >= rule.targetValueRight
        ) {
          newErrors[`rules.${index}.left`] = t('Must be less than Right value');
        }
      } else if (rule.targetValue === undefined || rule.targetValue === null) {
        newErrors[`rules.${index}.value`] = t('Required');
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = () => {
    if (validate() && onChange) {
      const activeRules = rules.filter(r => !isOperatorNone(r.operator));
      onChange(activeRules);
      setVisible(false);
    }
  };

  const getRuleLabel = (
    rule: ConditionalColorFormattingRule,
  ): React.ReactNode => {
    if (isOperatorNone(rule.operator)) {
      return <>{t('Not configured')}</>;
    }

    const color = rule.figureColor
      ? `rgba(${rule.figureColor.r}, ${rule.figureColor.g}, ${
          rule.figureColor.b
        }, ${rule.figureColor.a ?? 1})`
      : 'transparent';

    let icon: React.ReactNode = null;
    if (rule.figure === 'triangle-up') {
      icon = <CaretUpOutlined style={{ color, marginRight: 4 }} />;
    } else if (rule.figure === 'triangle-down') {
      icon = <CaretDownOutlined style={{ color, marginRight: 4 }} />;
    } else if (rule.figure === 'dash') {
      icon = <MinusOutlined style={{ color, marginRight: 4 }} />;
    }

    if (isOperatorMultiValue(rule.operator)) {
      const prefix = rule.operator === Comparator.Between ? '' : '≤ ';
      const left = rule.targetValueLeft ?? '?';
      const right = rule.targetValueRight ?? '?';
      return (
        <>
          {icon}
          {`${prefix}${left} < x < ${right}`}
        </>
      );
    }

    const opLabel =
      operatorOptions.find(o => o.value === rule.operator)?.label ||
      rule.operator;
    const value = rule.targetValue ?? '?';

    return (
      <>
        {icon}
        {`${opLabel} ${value}`}
      </>
    );
  };

  return (
    <div>
      <ControlHeader {...props} />
      <RulesContainer>
        {value.length === 0 ? (
          <div
            css={{
              color: theme.colors.grayscale.light1,
              fontStyle: 'italic',
              fontSize: theme.typography.sizes.s,
            }}
          >
            {t('No rules configured')}
          </div>
        ) : (
          value.map((rule, index) => (
            <RuleSummaryRow key={index}>
              <span>{getRuleLabel(rule)}</span>
            </RuleSummaryRow>
          ))
        )}
        <Button
          buttonStyle="default"
          buttonSize="small"
          onClick={() => setVisible(true)}
          css={{
            marginTop: value.length > 0 ? theme.gridUnit * 2 : 0,
            width: '100%',
          }}
        >
          <SettingOutlined /> {t('Configure Rules')}
        </Button>
      </RulesContainer>
      <Popover
        visible={visible}
        onVisibleChange={setVisible}
        trigger={['click']}
        title={t('Conditional Color Formatting')}
        overlayInnerStyle={{ width: '600px' }}
        content={
          <div css={{ padding: theme.gridUnit * 2 }}>
            <div
              css={{
                marginBottom: theme.gridUnit * 4,
                padding: theme.gridUnit * 2,
                background: theme.colors.primary.light5,
                borderLeft: `3px solid ${theme.colors.primary.base}`,
                borderRadius: theme.gridUnit / 2,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span>{t('Current BigNumber Value:')}</span>
              <strong
                css={{
                  fontSize: theme.typography.sizes.m,
                  color: theme.colors.primary.dark1,
                }}
              >
                {currentBigNumber !== null
                  ? String(currentBigNumber)
                  : t('Loading...')}
              </strong>
            </div>
            {rules.map((rule, index) => {
              const showMulti = isOperatorMultiValue(rule.operator);
              const showSingle = !isOperatorNone(rule.operator) && !showMulti;

              return (
                <Row
                  key={index}
                  gutter={12}
                  align="bottom"
                  css={{
                    paddingTop: theme.gridUnit * 2,
                    borderTop:
                      index > 0
                        ? `1px solid ${theme.colors.grayscale.light3}`
                        : 'none',
                    marginBottom: theme.gridUnit * 2,
                  }}
                >
                  <Col span={3}>
                    <FormField>
                      <FormLabel>{t('Color')}</FormLabel>
                      <ColorPickerControl
                        value={rule.figureColor}
                        onChange={color =>
                          handleUpdateRule(index, { figureColor: color })
                        }
                      />
                    </FormField>
                  </Col>
                  <Col span={3}>
                    <FormField>
                      <FormLabel>{t('Figure')}</FormLabel>
                      <Select
                        ariaLabel={t('Figure')}
                        value={rule.figure ?? undefined}
                        allowClear
                        onChange={fig =>
                          handleUpdateRule(index, {
                            figure: fig as
                              | 'triangle-down'
                              | 'triangle-up'
                              | 'dash',
                          })
                        }
                        options={[
                          {
                            value: 'triangle-down',
                            label: <CaretDownOutlined />,
                          },
                          { value: 'triangle-up', label: <CaretUpOutlined /> },
                          { value: 'dash', label: <MinusOutlined /> },
                        ]}
                      />
                    </FormField>
                  </Col>
                  <Col span={3}>
                    <FormField>
                      <FormLabel>{t('Operator')}</FormLabel>
                      <Select
                        ariaLabel={t('Operator')}
                        value={rule.operator ?? Comparator.None}
                        options={operatorOptions}
                        onChange={op =>
                          handleUpdateRule(index, {
                            operator: op as Comparator,
                            targetValue: undefined,
                            targetValueLeft: undefined,
                            targetValueRight: undefined,
                          })
                        }
                      />
                    </FormField>
                  </Col>
                  {showSingle && (
                    <Col span={12}>
                      <FormField>
                        <FormLabel>{t('Target Value')}</FormLabel>
                        <FullWidthInputNumber
                          value={rule.targetValue}
                          onChange={val =>
                            handleUpdateRule(index, {
                              targetValue: val as number,
                            })
                          }
                        />
                        {errors[`rules.${index}.value`] && (
                          <ErrorMessage>
                            {errors[`rules.${index}.value`]}
                          </ErrorMessage>
                        )}
                      </FormField>
                    </Col>
                  )}
                  {showMulti && (
                    <>
                      <Col span={6}>
                        <FormField>
                          <FormLabel>{t('From')}</FormLabel>
                          <FullWidthInputNumber
                            value={rule.targetValueLeft}
                            onChange={val =>
                              handleUpdateRule(index, {
                                targetValueLeft: val as number,
                              })
                            }
                          />
                          {errors[`rules.${index}.left`] && (
                            <ErrorMessage>
                              {errors[`rules.${index}.left`]}
                            </ErrorMessage>
                          )}
                        </FormField>
                      </Col>
                      <Col span={6}>
                        <FormField>
                          <FormLabel>{t('To')}</FormLabel>
                          <FullWidthInputNumber
                            value={rule.targetValueRight}
                            onChange={val =>
                              handleUpdateRule(index, {
                                targetValueRight: val as number,
                              })
                            }
                          />
                          {errors[`rules.${index}.right`] && (
                            <ErrorMessage>
                              {errors[`rules.${index}.right`]}
                            </ErrorMessage>
                          )}
                        </FormField>
                      </Col>
                    </>
                  )}
                  {isOperatorNone(rule.operator) && <Col span={12} />}
                  <Col span={3} css={{ textAlign: 'right' }}>
                    <FormField>
                      <Button
                        icon={<DeleteOutlined />}
                        buttonStyle="default"
                        onClick={() => handleDeleteRule(index)}
                      />
                    </FormField>
                  </Col>
                </Row>
              );
            })}
            <div
              css={{
                display: 'flex',
                justifyContent: 'space-between',
                marginTop: theme.gridUnit * 4,
              }}
            >
              <Button onClick={handleAddRule} buttonStyle="default">
                <PlusOutlined /> {t('Add Rule')}
              </Button>
              <Button onClick={handleSave} buttonStyle="primary">
                {t('Apply')}
              </Button>
            </div>
          </div>
        }
      />
    </div>
  );
};

export default ConditionalColorFormattingControl;
