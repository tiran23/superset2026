import React, { useEffect, useState } from 'react';
import moment from 'moment';
import { styled, t } from '@superset-ui/core';
import { AntdSelect } from 'src/components';
import Button from 'src/components/Button';
import { DatePicker } from 'src/components/DatePicker';
import { Input } from 'src/components/Input';
import Modal from 'src/components/Modal';
import { Radio } from 'src/components/Radio';
import Icons from 'src/components/Icons';
import {
  FILTER_DATE_FORMAT,
  FILTER_OPERATORS,
  MAX_FILTER_GROUP_DEPTH,
} from '../constants';
import {
  FilterCondition,
  FilterConnector,
  FilterField,
  FilterGroup,
  FilterNode,
} from '../types';
import {
  countConditions,
  createCondition,
  createGroup,
  isValuelessOperator,
  pruneFilter,
  updateFilterNode,
} from '../utils/filterTree';
import { IconButton } from './IconButton';

// Группа: шапка со связкой и действиями, под ней условия и вложенные группы
const GroupBox = styled.div`
  ${({ theme }) => `
    border: 1px solid ${theme.colors.grayscale.light2};
    border-left: 2px solid ${theme.colors.primary.base};
    background-color: ${theme.colors.grayscale.light5};
  `}
`;

const GroupHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.gridUnit * 4}px;
  padding: ${({ theme }) => `${theme.gridUnit * 2}px ${theme.gridUnit * 3}px`};
  background-color: ${({ theme }) => theme.colors.grayscale.light4};
`;

const GroupActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 4}px;
`;

const GroupBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  padding: ${({ theme }) => theme.gridUnit * 3}px;
`;

const LinkButton = styled.button<{ danger?: boolean }>`
  ${({ theme, danger }) => `
    display: inline-flex;
    align-items: center;
    gap: ${theme.gridUnit}px;
    padding: 0;
    border: 0;
    background: none;
    color: ${danger ? theme.colors.error.base : theme.colors.primary.base};
    cursor: pointer;
    white-space: nowrap;

    &:hover {
      color: ${danger ? theme.colors.error.dark1 : theme.colors.primary.dark1};
    }
  `}
`;

const ConditionRow = styled.div`
  display: grid;
  grid-template-columns: ${({ theme }) =>
    `${theme.gridUnit * 36}px ${theme.gridUnit * 30}px minmax(0, 1fr) ${
      theme.gridUnit * 6
    }px`};
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  align-items: center;
`;

const FullWidthDatePicker = styled(DatePicker)`
  width: 100%;
`;

const Footer = styled.div`
  display: flex;
  justify-content: space-between;
`;

const DISPLAY_DATE_FORMAT = 'DD.MM.YYYY';

const RELATION_OPTIONS: { value: FilterConnector; label: string }[] = [
  { value: 'and', label: 'and' },
  { value: 'or', label: 'or' },
];

interface Props {
  show: boolean;
  fields: FilterField[];
  filter: FilterGroup;
  onApply: (filter: FilterGroup) => void;
  onHide: () => void;
}

export const FilterModal = ({
  show,
  fields,
  filter,
  onApply,
  onHide,
}: Props) => {
  const [draft, setDraft] = useState<FilterGroup>(filter);

  const getField = (key: string) =>
    fields.find(field => field.key === key) ?? fields[0];

  // Каждое открытие начинаем с применённого дерева
  useEffect(() => {
    if (show) {
      setDraft(
        filter.children.length > 0
          ? filter
          : { ...filter, children: [createCondition(fields[0])] },
      );
    }
  }, [show, filter, fields]);

  const updateNode = (
    id: string,
    update: (node: FilterNode) => FilterNode | null,
  ) => setDraft(prev => updateFilterNode(prev, id, update));

  const updateCondition = (id: string, patch: Partial<FilterCondition>) =>
    updateNode(id, node =>
      node.type === 'condition' ? { ...node, ...patch } : node,
    );

  const setRelation = (id: string, relation: FilterConnector) =>
    updateNode(id, node =>
      node.type === 'group' ? { ...node, relation } : node,
    );

  const addChild = (groupId: string, child: FilterNode) =>
    updateNode(groupId, node =>
      node.type === 'group'
        ? { ...node, children: [...node.children, child] }
        : node,
    );

  const removeNode = (id: string) => updateNode(id, () => null);

  const apply = () => {
    onApply(pruneFilter(draft));
    onHide();
  };

  const reset = () => {
    onApply(createGroup());
    onHide();
  };

  const changeField = (condition: FilterCondition, key: string) => {
    const field = getField(key);
    // Операции и значение поля другого типа не подходят, у enum-полей
    // разные наборы значений
    if (field.type !== getField(condition.field).type) {
      updateCondition(condition.id, {
        field: field.key,
        operator: FILTER_OPERATORS[field.type][0].value,
        value: null,
      });
    } else if (field.type === 'enum') {
      updateCondition(condition.id, { field: field.key, value: null });
    } else {
      updateCondition(condition.id, { field: field.key });
    }
  };

  const renderValue = (condition: FilterCondition) => {
    if (isValuelessOperator(condition.operator)) {
      return <div />;
    }
    const field = getField(condition.field);
    if (field.type === 'enum') {
      return (
        <AntdSelect
          value={condition.value ?? undefined}
          placeholder={t('Select value')}
          onChange={value =>
            updateCondition(condition.id, { value: value as string })
          }
          data-test="filter-value"
        >
          {field.options?.map(option => (
            <AntdSelect.Option key={option.value} value={option.value}>
              {t(option.label)}
            </AntdSelect.Option>
          ))}
        </AntdSelect>
      );
    }
    if (field.type === 'dateTime') {
      return (
        <FullWidthDatePicker
          value={
            condition.value ? moment(condition.value, FILTER_DATE_FORMAT) : null
          }
          format={DISPLAY_DATE_FORMAT}
          placeholder={t('Select date')}
          onChange={date =>
            updateCondition(condition.id, {
              value: date ? date.format(FILTER_DATE_FORMAT) : null,
            })
          }
          data-test="filter-value"
        />
      );
    }
    return (
      <Input
        value={condition.value ?? ''}
        placeholder={t('Enter value')}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
          updateCondition(condition.id, { value: e.target.value })
        }
        onPressEnter={apply}
        data-test="filter-value"
      />
    );
  };

  const renderCondition = (condition: FilterCondition) => (
    <ConditionRow key={condition.id} data-test="filter-condition">
      <AntdSelect
        value={condition.field}
        onChange={value => changeField(condition, value as string)}
        data-test="filter-field"
      >
        {fields.map(field => (
          <AntdSelect.Option key={field.key} value={field.key}>
            {t(field.label)}
          </AntdSelect.Option>
        ))}
      </AntdSelect>
      <AntdSelect
        value={condition.operator}
        onChange={value =>
          updateCondition(condition.id, { operator: value as string })
        }
        data-test="filter-operator"
      >
        {FILTER_OPERATORS[getField(condition.field).type].map(operator => (
          <AntdSelect.Option key={operator.value} value={operator.value}>
            {t(operator.label)}
          </AntdSelect.Option>
        ))}
      </AntdSelect>
      {renderValue(condition)}
      <IconButton
        tooltip={t('Delete')}
        variant="danger"
        onClick={() => removeNode(condition.id)}
        data-test="filter-remove"
      >
        <Icons.DeleteOutlined iconSize="l" />
      </IconButton>
    </ConditionRow>
  );

  const renderGroup = (group: FilterGroup, depth: number): React.ReactNode => (
    <GroupBox key={group.id} data-test="filter-group">
      <GroupHeader>
        <Radio.Group
          value={group.relation}
          onChange={e => setRelation(group.id, e.target.value)}
          data-test="filter-relation"
        >
          {RELATION_OPTIONS.map(option => (
            <Radio key={option.value} value={option.value}>
              {t(option.label)}
            </Radio>
          ))}
        </Radio.Group>
        <GroupActions>
          <LinkButton
            type="button"
            onClick={() => addChild(group.id, createCondition(fields[0]))}
            data-test="filter-add-condition"
          >
            <Icons.PlusOutlined iconSize="m" />
            {t('Condition')}
          </LinkButton>
          {depth < MAX_FILTER_GROUP_DEPTH && (
            <LinkButton
              type="button"
              onClick={() =>
                addChild(
                  group.id,
                  createGroup('and', [createCondition(fields[0])]),
                )
              }
              data-test="filter-add-group"
            >
              <Icons.PlusOutlined iconSize="m" />
              {t('Group')}
            </LinkButton>
          )}
          {depth > 0 && (
            <LinkButton
              type="button"
              danger
              onClick={() => removeNode(group.id)}
              data-test="filter-remove-group"
            >
              {t('Delete')}
            </LinkButton>
          )}
        </GroupActions>
      </GroupHeader>
      {group.children.length > 0 && (
        <GroupBody>
          {group.children.map(child =>
            child.type === 'group'
              ? renderGroup(child, depth + 1)
              : renderCondition(child),
          )}
        </GroupBody>
      )}
    </GroupBox>
  );

  return (
    <Modal
      show={show}
      onHide={onHide}
      title={t('Filter')}
      width="800px"
      destroyOnClose
      footer={
        <Footer>
          <Button
            buttonStyle="secondary"
            onClick={reset}
            disabled={countConditions(filter) === 0}
            data-test="filter-reset"
          >
            {t('Reset')}
          </Button>
          <div>
            <Button buttonStyle="secondary" onClick={onHide}>
              {t('Cancel')}
            </Button>
            <Button
              buttonStyle="primary"
              onClick={apply}
              data-test="filter-apply"
            >
              {t('Apply')}
            </Button>
          </div>
        </Footer>
      }
    >
      {renderGroup(draft, 0)}
    </Modal>
  );
};
