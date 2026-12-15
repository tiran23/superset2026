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
import React, { useCallback, useMemo, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { useSelector } from 'react-redux';
import Button from 'src/components/Button';
import { AntdCheckbox, AntdSelect } from 'src/components';
import { StyledModal } from 'src/components/Modal';
import { RootState } from 'src/dashboard/types';
import {
  ByodDimension,
  ByodFieldPolicy,
  ByodSlot,
  ByodSlotAccess,
  ByodSlotLimit,
  ByodSlotPolicy,
  collectByodChartSources,
  getSlotsForVizType,
  inferByodLayout,
  isByodVizSupported,
  isChartSlotRequired,
  slotAllowsMultiple,
} from 'src/dashboard/features/byod';
import { useModalState } from '../../SelectorsBar/hooks/useModalState';
import { getByodSlotLabel } from '../../SelectorsBar/ByodLayoutBar/labels';

interface Props {
  vizType: string;
  policy: ByodFieldPolicy;
  onSave: (policy: ByodFieldPolicy) => void;
}

const Rows = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 4}px;
`;

const Row = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  padding-bottom: ${({ theme }) => theme.gridUnit * 3}px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
`;

const SlotTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.weights.bold};
`;

const Controls = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.gridUnit * 4}px;
  align-items: flex-end;
`;

const Field = styled.label`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit}px;
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
`;

const Hint = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.base};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
`;

const slotIsOverLimit = (
  inherited: number,
  limit: ByodSlotLimit | undefined,
): boolean => limit != null && limit !== 'multiple' && inherited > limit;

const buildDraft = (
  vizType: string,
  policy: ByodFieldPolicy,
  inheritedCounts: Partial<Record<ByodSlot, ByodDimension[]>>,
): ByodFieldPolicy => {
  const draft: ByodFieldPolicy = {};
  getSlotsForVizType(vizType).forEach(slot => {
    const current = policy[slot] ?? {};
    const required =
      isChartSlotRequired(vizType, slot) || Boolean(current.required);
    const inherited = (inheritedCounts[slot] ?? []).length;
    let limit: ByodSlotLimit | undefined;
    if (slotAllowsMultiple(vizType, slot)) {
      limit = current.limit ?? 'multiple';
    }
    const access = current.access ?? 'editable';
    const mustStayEditable =
      (required && inherited === 0) || slotIsOverLimit(inherited, limit);
    draft[slot] = {
      ...(limit ? { limit } : {}),
      required,
      access: mustStayEditable ? 'editable' : access,
    };
  });
  return draft;
};

const ByodFieldPolicyModal = ({ vizType, policy, onSave }: Props) => {
  const { isOpen, open, close } = useModalState();
  const charts = useSelector((state: RootState) => state.charts);
  const [draft, setDraft] = useState<ByodFieldPolicy>({});

  const inheritedCounts = useMemo(() => {
    const layout = inferByodLayout(collectByodChartSources(charts), true);
    return layout.slots;
  }, [charts]);

  const handleOpen = useCallback(() => {
    setDraft(buildDraft(vizType, policy, inheritedCounts));
    open();
  }, [inheritedCounts, open, policy, vizType]);

  const updateSlot = (slot: ByodSlot, patch: Partial<ByodSlotPolicy>) => {
    setDraft(current => {
      const previous = current[slot] ?? {};
      const next: ByodSlotPolicy = { ...previous, ...patch };
      const required = Boolean(next.required);
      const inherited = (inheritedCounts[slot] ?? []).length;
      if (
        next.access !== 'editable' &&
        ((required && inherited === 0) ||
          slotIsOverLimit(inherited, next.limit))
      ) {
        next.access = 'editable';
      }
      return { ...current, [slot]: next };
    });
  };

  const handleSave = () => {
    onSave(draft);
    close();
  };

  const slots = getSlotsForVizType(vizType);
  const supported = isByodVizSupported(vizType);

  return (
    <>
      <Button
        style={{ paddingLeft: 0 }}
        buttonStyle="link"
        onClick={handleOpen}
      >
        {t('Layout field settings')}
      </Button>
      <StyledModal
        visible={isOpen}
        title={t('Dashboard layout settings')}
        maskClosable={false}
        destroyOnClose
        width={680}
        onCancel={close}
        onOk={handleSave}
        okText={t('Save')}
        cancelText={t('Cancel')}
        okButtonProps={{ disabled: !supported }}
        centered
      >
        {!supported && (
          <Hint>
            {t(
              'Chart type %s is not yet supported for dashboard layout customization.',
              vizType || t('unknown'),
            )}
          </Hint>
        )}
        {supported && (
          <Rows>
            {slots.map(slot => {
              const row = draft[slot] ?? {};
              const chartRequired = isChartSlotRequired(vizType, slot);
              const allowsMultiple = slotAllowsMultiple(vizType, slot);
              const inherited = (inheritedCounts[slot] ?? []).length;
              const required = chartRequired || Boolean(row.required);
              const overLimit = slotIsOverLimit(inherited, row.limit);
              const lockDisabled = (required && inherited === 0) || overLimit;

              return (
                <Row key={slot}>
                  <SlotTitle>{getByodSlotLabel(slot, vizType)}</SlotTitle>
                  {chartRequired && (
                    <Hint>
                      {t(
                        'Required by the chart. Entities placed here in the chart constructor stay in this field.',
                      )}
                    </Hint>
                  )}
                  {!allowsMultiple && (
                    <Hint>{t('This field accepts one entity.')}</Hint>
                  )}
                  <Controls>
                    {allowsMultiple && (
                      <Field>
                        {t('Entity limit')}
                        <AntdSelect
                          aria-label={t('Entity limit')}
                          value={row.limit ?? 'multiple'}
                          style={{ width: 160 }}
                          onChange={(value: ByodSlotLimit) =>
                            updateSlot(slot, { limit: value })
                          }
                        >
                          <AntdSelect.Option value={1}>1</AntdSelect.Option>
                          <AntdSelect.Option value={2}>2</AntdSelect.Option>
                          <AntdSelect.Option value="multiple">
                            {t('Multiple selection')}
                          </AntdSelect.Option>
                        </AntdSelect>
                      </Field>
                    )}
                    <Field>
                      {t('Business user access')}
                      <AntdSelect
                        aria-label={t('Business user access')}
                        value={row.access ?? 'editable'}
                        disabled={lockDisabled}
                        style={{ width: 180 }}
                        onChange={(value: ByodSlotAccess) =>
                          updateSlot(slot, { access: value })
                        }
                      >
                        <AntdSelect.Option value="editable">
                          {t('Editable')}
                        </AntdSelect.Option>
                        <AntdSelect.Option value="hidden">
                          {t('Hidden')}
                        </AntdSelect.Option>
                        <AntdSelect.Option value="readonly">
                          {t('Read only')}
                        </AntdSelect.Option>
                      </AntdSelect>
                    </Field>
                    <AntdCheckbox
                      style={{ marginBottom: 10 }}
                      checked={required}
                      disabled={chartRequired}
                      onChange={(event: { target: { checked: boolean } }) =>
                        updateSlot(slot, { required: event.target.checked })
                      }
                    >
                      {t('Required')}
                    </AntdCheckbox>
                  </Controls>
                  {required && inherited === 0 && (
                    <Hint>
                      {t(
                        'This field is empty in the chart, so it cannot be hidden or locked until it has a value.',
                      )}
                    </Hint>
                  )}
                  {overLimit && (
                    <Hint>
                      {t(
                        'The chart already has more entities here than this limit. The field stays editable so the business user can remove the extras.',
                      )}
                    </Hint>
                  )}
                </Row>
              );
            })}
          </Rows>
        )}
      </StyledModal>
    </>
  );
};

export default React.memo(ByodFieldPolicyModal);
