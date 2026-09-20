import React, { memo, useEffect, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { message } from 'antd';
import { isEqual } from 'lodash';
import Icons from 'src/components/Icons';
import { Input } from '../../../../../../../components/Input';
import { FactGroup } from '../../../../../../features/facts/types';
import { StyledHeader } from '../components';
import { SortableFactsSelect } from './SortableFactsSelect';
import { CopyPasteButtons } from './CopyPasteButtons';
import { useSwapClipboard } from './SwapClipboardContext';
import {
  getAllowedColumns,
  notifyPasteResult,
  pasteGroupItem,
  resolveClipboardRead,
} from '../utils/swapClipboard';

interface Props {
  data: FactGroup[];
  datasourceColumns: {
    label: string;
    value: string;
  }[];
  sliceId: number;
  isSingle?: boolean;
  isDefault?: boolean;
  onDataChange: (data: FactGroup[]) => void;
}

const StyledContainer = styled.div<{ isDefault: boolean }>`
  display: flex;
  flex-direction: column;
  margin-top: ${({ theme, isDefault }) => (isDefault ? 0 : theme.gridUnit)}px;
  gap: ${({ theme }) => theme.gridUnit}px;
`;

const GapContainer = styled.div<{ isDefault: boolean }>`
  display: flex;
  flex-direction: column;
  width: ${({ isDefault }) => (isDefault ? '100%' : '50%')};
`;
const StyledFlex = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit}px;
`;

const StyledButton = styled.button`
  display: flex;
  background-color: transparent;
  border: none;
  color: ${({ theme }) => theme.colors.primary.base};
  padding: 0;
`;

const StyledDeleteIcon = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  cursor: pointer;
`;

const getHeaderText = (header: string) => <StyledHeader>{header}</StyledHeader>;

export const FactsGroups = memo(
  ({
    data,
    onDataChange,
    sliceId,
    datasourceColumns,
    isSingle,
    isDefault = false,
  }: Props) => {
    const [factsGroups, setFactsGroups] = useState(data);
    const { copy, read } = useSwapClipboard();
    const allowedColumns = getAllowedColumns(datasourceColumns);

    useEffect(() => {
      setFactsGroups(current => (isEqual(current, data) ? current : data));
    }, [data]);

    const pasteGroup = async (existingId?: string) => {
      const clipboardPayload = resolveClipboardRead(await read());
      if (!clipboardPayload) {
        return null;
      }
      const result = pasteGroupItem(
        clipboardPayload,
        allowedColumns,
        sliceId,
        existingId,
      );
      if (!result.ok) {
        message.error(result.error);
        return null;
      }
      notifyPasteResult(result.skipped);
      return result.value;
    };

    const updateGroup = (index: number, updatedGroup: FactGroup) => {
      const updatedData = factsGroups.map((group, i) =>
        i === index ? updatedGroup : group,
      );
      setFactsGroups(updatedData);
      onDataChange(updatedData);
    };
    const addGroup = () => {
      const newGroup: FactGroup = {
        id: `${Date.now()}-${sliceId}`,
        groupName: '',
        swapCols: [],
      };
      setFactsGroups([...factsGroups, newGroup]);
      onDataChange([...factsGroups, newGroup]);
    };

    return (
      <>
        {factsGroups.map((group, index) => (
          <StyledContainer key={index} isDefault={isDefault}>
            <GapContainer isDefault={isDefault}>
              <label htmlFor={`selectorName-${index}`} style={{ margin: 0 }}>
                {getHeaderText(
                  `${t("Fact's group name")}${
                    isDefault ? `${t(' (by default)')}` : ''
                  }`,
                )}
              </label>
              <StyledFlex>
                <Input
                  id={`selectorName-${index}`}
                  value={group.groupName}
                  onChange={e =>
                    updateGroup(index, {
                      ...group,
                      groupName: e.target.value,
                    })
                  }
                />
                {!isDefault && (
                  <StyledDeleteIcon
                    onClick={() => {
                      setFactsGroups(factsGroups.filter((_, i) => i !== index));
                      onDataChange(factsGroups.filter((_, i) => i !== index));
                    }}
                  />
                )}
              </StyledFlex>
            </GapContainer>
            <div
              style={{ marginLeft: `${isDefault ? 'calc(-100% - 16px)' : 0}` }}
            >
              <SortableFactsSelect
                options={datasourceColumns}
                value={group.swapCols.map(s => s.columnName)}
                onChange={(swapCols: string[]) =>
                  updateGroup(index, {
                    ...group,
                    swapCols: swapCols.map(v => ({
                      id: `${v}-${sliceId}`,
                      columnName: v,
                      columnType: 'column',
                    })),
                  })
                }
                header={getHeaderText(t("Fact's list in group"))}
                headerExtra={
                  <CopyPasteButtons
                    mode="group-item"
                    onCopy={() =>
                      copy({
                        kind: 'group-item',
                        group,
                      })
                    }
                    onPaste={async () => {
                      const value = await pasteGroup(group.id);
                      if (value) {
                        updateGroup(index, value);
                      }
                    }}
                  />
                }
              />
            </div>
          </StyledContainer>
        ))}
        {!isSingle && (
          <StyledButton onClick={addGroup}>
            {`+ ${t("Add fact's group")}`}
          </StyledButton>
        )}
      </>
    );
  },
);
