import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { styled, useTheme } from '@superset-ui/core';
import { HolderOutlined } from '@ant-design/icons';
import Select from '../../../../../../../components/Select/Select';
import { createCustomTagRender } from '../../../../../../../components/Select/CustomTag';
import { CustomTagProps } from '../../../../../../../components/Select/types';
import {
  SELECT_ALL_VALUE,
  SELECT_FIRST_N_VALUE,
} from '../../../../../../../components/Select/utils';

const SHOW_ALL_TAGS = Number.MAX_SAFE_INTEGER;

const SelectWrap = styled.div`
  .ant-select-multiple .ant-select-selector {
    height: auto !important;
    min-height: ${({ theme }) => theme.gridUnit * 8}px;
  }

  .ant-select-selection-overflow {
    flex-wrap: wrap;
  }
`;

const DragHandle = styled(HolderOutlined)`
  margin-right: ${({ theme }) => theme.gridUnit}px;
  color: ${({ theme }) => theme.colors.grayscale.light1};
  vertical-align: middle;
`;

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  width: 100%;
  margin-bottom: ${({ theme }) => theme.gridUnit}px;
`;

interface SortableFactsSelectProps {
  options: { label: string; value: string }[];
  value: string[];
  onChange: (vals: string[]) => void;
  header: React.ReactNode;
  headerExtra?: React.ReactNode;
  allowClear?: boolean;
}

const moveItem = (
  items: string[],
  fromValue: string,
  toValue: string,
  placeAfter: boolean,
): string[] => {
  if (fromValue === toValue) {
    return items;
  }
  const fromIdx = items.indexOf(fromValue);
  const toIdx = items.indexOf(toValue);
  if (fromIdx < 0 || toIdx < 0) {
    return items;
  }

  const next = items.filter(item => item !== fromValue);
  let insertIdx = next.indexOf(toValue);
  if (placeAfter) {
    insertIdx += 1;
  }
  next.splice(insertIdx, 0, fromValue);
  return next;
};

const isSameOrder = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

export const SortableFactsSelect = memo(
  ({
    options,
    value,
    onChange,
    header,
    headerExtra,
    allowClear = true,
  }: SortableFactsSelectProps) => {
    const theme = useTheme();
    const draggedValueRef = useRef<string | null>(null);
    const [dragOver, setDragOver] = useState<{
      value: string;
      placeAfter: boolean;
    } | null>(null);
    const baseTagRender = useMemo(() => createCustomTagRender('top'), []);

    const tagRender = useCallback(
      (props: CustomTagProps) => {
        const tag = baseTagRender(props);
        const { value: tagValue } = props;

        if (
          tagValue === SELECT_ALL_VALUE ||
          tagValue === SELECT_FIRST_N_VALUE ||
          !React.isValidElement(tag)
        ) {
          return tag;
        }

        const stringValue = String(tagValue);
        const isDragOver = dragOver?.value === stringValue;

        const insertLine = isDragOver
          ? `inset ${dragOver?.placeAfter ? '-2px' : '2px'} 0 0 ${
              theme.colors.primary.base
            }`
          : undefined;

        return React.cloneElement(
          tag,
          {
            draggable: true,
            style: {
              ...tag.props.style,
              cursor: 'grab',
              userSelect: 'none',
              boxShadow: insertLine,
            },
            onMouseDown: (event: React.MouseEvent<HTMLElement>) => {
              event.stopPropagation();
            },
            onClick: (event: React.MouseEvent<HTMLElement>) => {
              event.stopPropagation();
            },
            onDragStart: (event: React.DragEvent<HTMLElement>) => {
              const target = event.target as HTMLElement;
              if (target.closest('.ant-tag-close-icon')) {
                event.preventDefault();
                return;
              }
              draggedValueRef.current = stringValue;
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', stringValue);
            },
            onDragOver: (event: React.DragEvent<HTMLElement>) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              const rect = event.currentTarget.getBoundingClientRect();
              const placeAfter = event.clientX > rect.left + rect.width / 2;
              setDragOver(current =>
                current?.value === stringValue &&
                current.placeAfter === placeAfter
                  ? current
                  : { value: stringValue, placeAfter },
              );
            },
            onDragLeave: (event: React.DragEvent<HTMLElement>) => {
              if (event.currentTarget.contains(event.relatedTarget as Node)) {
                return;
              }
              setDragOver(current =>
                current?.value === stringValue ? null : current,
              );
            },
            onDrop: (event: React.DragEvent<HTMLElement>) => {
              event.preventDefault();
              event.stopPropagation();
              const fromValue = draggedValueRef.current;
              const rect = event.currentTarget.getBoundingClientRect();
              const placeAfter = event.clientX > rect.left + rect.width / 2;
              draggedValueRef.current = null;
              setDragOver(null);
              if (!fromValue) {
                return;
              }
              const next = moveItem(value, fromValue, stringValue, placeAfter);
              if (!isSameOrder(value, next)) {
                onChange(next);
              }
            },
            onDragEnd: () => {
              draggedValueRef.current = null;
              setDragOver(null);
            },
          },
          <>
            <DragHandle />
            {tag.props.children}
          </>,
        );
      },
      [baseTagRender, dragOver, onChange, theme.colors.primary.base, value],
    );

    return (
      <SelectWrap>
        {headerExtra ? (
          <HeaderRow>
            {header}
            {headerExtra}
          </HeaderRow>
        ) : null}
        <Select
          mode="multiple"
          allowClear={allowClear}
          options={options}
          value={value}
          onChange={(vals: string[]) => onChange(vals)}
          header={headerExtra ? undefined : header}
          maxTagCount={SHOW_ALL_TAGS}
          tagRender={tagRender}
        />
      </SelectWrap>
    );
  },
);
