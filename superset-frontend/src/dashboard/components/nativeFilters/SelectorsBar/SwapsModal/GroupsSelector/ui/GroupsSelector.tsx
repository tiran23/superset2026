import { styled, t } from '@superset-ui/core';
import ErrorBoundary from 'antd/lib/alert/ErrorBoundary';
import React, { memo, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Select } from 'src/components';
import Button from 'src/components/Button';
import { Input, InputNumber } from 'src/components/Input';
import { StyledModal } from 'src/components/Modal';
import {
  ProductGroup,
  setProductGroupOptions,
} from 'src/dashboard/reducers/customizeSlice';
import { RootState } from 'src/dashboard/types';
import Icons from 'src/components/Icons';
import { options } from 'yargs';
import { theme } from 'src/preamble';
import Checkbox from 'src/components/Checkbox';

interface GroupsSelectorProps {
  className?: string;
  canEdit?: boolean;
}

const FACTS_EXT_CODES = [
  'PU_IND_TM',
  'PE_IND_TM',
  'PU_TM',
  'PE_TM',
  // 'SH_U',
  // 'SH_E',
  // 'SH_V',
  // 'U_CHG',
  // 'E_CHG',
  // 'V_CHG',
];

const StyledInputNumber = styled(InputNumber)<{ hasError: boolean }>`
  border-color: ${({ theme, hasError }) =>
    hasError ? theme.colors.error.base : theme.colors.grayscale.light3};
`;
const StyledSelect = styled(Select)<{ hasError: boolean }>`
  border-color: ${({ theme, hasError }) =>
    hasError ? theme.colors.error.base : theme.colors.grayscale.light3};
  width: 120px;
  margin-left: auto;
`;

const SelectorTip = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-weight: 500;
  margin-bottom: 3px;
  margin-top: 3px;
`;
const StyledTitleBoldSpan = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  font-weight: bold;
  // color: ${({ theme }) => theme.colors.primary.dark2};
`;
const StyledTitle = styled.div<{ isActive: boolean }>`
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  color: ${({ theme, isActive }) =>
    isActive ? theme.colors.grayscale.dark1 : theme.colors.grayscale.base};
  margin-bottom: 10px;
  margin-top: 5px;
`;

const ErrorTextBlock = styled.div`
  color: ${({ theme }) => theme.colors.error.base};
  text-align: right;
  margin-bottom: 5px;
`;

const FlexContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
`;

const FlexElement = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`;

const ModalButton = styled(Button)``;

const StyledModalWrapper = styled(StyledModal)<{ expanded: boolean }>``;

const StyledBlock = styled.div`
  margin-bottom: 12px;
`;

export const GroupsSelector = memo(
  ({ canEdit = false }: GroupsSelectorProps) => {
    const { productGroupOptions } = useSelector(
      (state: RootState) => state.customizeOptions,
    );
    const { externalCodes = [] } = useSelector(
      (state: RootState) => state.customizeOptions,
    );

    const factsExtCodes = externalCodes.filter(e =>
      FACTS_EXT_CODES.includes(e.ext_code),
    );

    const [customOpt, setCustomOpt] = useState<
      { label: string; value: number; type: string } | undefined
    >(undefined);
    const [tempOpts, setTempOpts] = useState([
      {
        type: 'Эконом',
        opts: [
          { label: '50', value: 50 },
          { label: '80', value: 80 },
          { label: '90', value: 90 },
        ],
      },
      {
        type: 'Средний',
        opts: [
          { label: '80', value: 80 },
          { label: '90', value: 90 },
          { label: '110', value: 110 },
          { label: '120', value: 120 },
        ],
      },
      {
        type: 'Премиум',
        opts: [
          { label: '110', value: 110 },
          { label: '120', value: 120 },
          { label: '150', value: 150 },
          { label: '180', value: 180 },
        ],
      },
      {
        type: 'Супер-Премиум',
        opts: [
          { label: '180', value: 180 },
          { label: '200', value: 200 },
          { label: '300', value: 300 },
        ],
      },
      {
        type: 'Ультра-Премиум',
        opts: [],
      },
    ]);

    const [options, setOptions] = useState(productGroupOptions);
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
      if (!isOpen) {
        setOptions(productGroupOptions);
      }
    }, [productGroupOptions]);

    const dispatch = useDispatch();

    const getExternalCodeLabel = (columnName: string) => {
      const externalCode = externalCodes.find(e => e.ext_code === columnName);
      return externalCode?.sdesc_ru || columnName;
    };

    const activeOptions = options.groups.filter(o => o.active);

    useEffect(() => {
      if (
        (activeOptions[activeOptions.length - 1]?.lessThen || 0) <
        (activeOptions[activeOptions.length - 2]?.lessThen || 0)
      ) {
        setOptions(options => ({
          ...options,
          groups: options.groups.map(group =>
            group.id === activeOptions[activeOptions.length - 1]?.id
              ? {
                  ...group,
                  lessThen:
                    (activeOptions[activeOptions.length - 2].lessThen || 0) +
                    50,
                }
              : group,
          ),
        }));
      }
    }, [options.groups]);

    const hasErrorHandler = (group: ProductGroup) => {
      const currIndex = activeOptions.indexOf(group);
      // const lessItems = activeOptions.filter((_, i) => i < currIndex);
      const moreItems = activeOptions.filter((_, i) => i > currIndex);
      return moreItems.some(el => el.lessThen <= group.lessThen);
      // lessItems.some(el => el.lessThen > group.lessThen)
    };

    return (
      <>
        <ModalButton buttonStyle="primary" onClick={() => setIsOpen(true)}>
          {t('Set groups')}
        </ModalButton>
        <StyledModalWrapper
          visible={isOpen}
          maskClosable={false}
          title={t('Groups')}
          destroyOnClose
          onCancel={() => {
            setIsOpen(false);
          }}
          okText={t('Apply groups')}
          okButtonProps={{
            disabled: activeOptions.some((opt, ind, arr) =>
              arr.length - 1 === ind
                ? false
                : (opt.lessThen || 0) > (arr[ind + 1]?.lessThen || 0),
            ),
          }}
          onOk={() => {
            dispatch(setProductGroupOptions({ ...options, hasChanges: true }));
            setIsOpen(false);
          }}
          centered
        >
          <ErrorBoundary>
            <div>
              <Select
                style={{ marginBottom: 10 }}
                options={factsExtCodes.map(e => ({
                  label: e.sdesc_ru,
                  value: e.ext_code,
                }))}
                value={options.externalCodeToGroup?.ext_code}
                onChange={ex => {
                  setOptions({
                    ...options,
                    externalCodeToGroup: factsExtCodes.find(
                      e => e.ext_code === ex,
                    ),
                  });
                }}
              />

              {options.groups.map(group => (
                <div key={group.id}>
                  <FlexContainer>
                    <FlexElement>
                      {canEdit ? (
                        <Input
                          value={group.name}
                          onChange={e => {
                            setOptions({
                              ...options,
                              groups: options.groups.map((o, i) =>
                                o.id === group.id
                                  ? { ...o, name: e.target.value }
                                  : o,
                              ),
                            });
                          }}
                        />
                      ) : (
                        <StyledTitle isActive={group.active}>
                          {group.name}
                        </StyledTitle>
                      )}
                      {!group.isDefault && (
                        <Checkbox
                          checked={group.active}
                          onChange={e =>
                            setOptions(options => ({
                              ...options,
                              groups: options.groups.map((o, i) =>
                                o.id === group.id
                                  ? { ...o, active: !o.active }
                                  : o,
                              ),
                            }))
                          }
                        />
                      )}
                    </FlexElement>
                    {/* {activeOptions.length !==
                        activeOptions.indexOf(group) + 1 &&
                        group.active && (
                          <StyledInputNumber
                            hasError={hasErrorHandler(group)}
                            value={group.lessThen}
                            onChange={e => {
                              setOptions({
                                ...options,
                                groups: options.groups.map((o, i) =>
                                  o.id === group.id ? { ...o, lessThen: +e } : o,
                                ),
                              });
                            }}
                          />
                        )} */}
                    {activeOptions.length !==
                      activeOptions.indexOf(group) + 1 &&
                      group.active && (
                        <StyledSelect
                          hasError={hasErrorHandler(group)}
                          value={group.lessThen?.toString()}
                          showSearch
                          filterOption
                          options={[
                            ...(tempOpts.find(o => o.type === group.name)
                              ?.opts || []),
                            ...(customOpt?.type === group.name
                              ? [customOpt]
                              : []),
                          ]}
                          onSearch={e => {
                            setCustomOpt(
                              tempOpts
                                .find(o => o.type === group.name)
                                ?.opts.map(o => o.value)
                                .includes(+e)
                                ? undefined
                                : {
                                    label: e,
                                    value: +e,
                                    type: group.name,
                                  },
                            );
                          }}
                          onChange={e => {
                            setCustomOpt(undefined);
                            setOptions({
                              ...options,
                              groups: options.groups.map((o, i) =>
                                o.id === group.id ? { ...o, lessThen: +e } : o,
                              ),
                            });
                          }}
                        />
                      )}
                    {canEdit && !group.isDefault && (
                      <Icons.DeleteOutlined
                        onClick={() =>
                          setOptions(options => ({
                            ...options,
                            groups: options.groups.filter(
                              (o, i) => o.id !== group.id,
                            ),
                          }))
                        }
                      />
                    )}
                  </FlexContainer>
                  {hasErrorHandler(group) && group.active && (
                    <ErrorTextBlock>
                      <span>
                        {t('Group value must be less than the previous group')}
                      </span>
                    </ErrorTextBlock>
                  )}
                </div>
              ))}
              {canEdit && (
                <Icons.PlusOutlined
                  onClick={() =>
                    setOptions(options => ({
                      ...options,
                      groups: [
                        ...options.groups,
                        {
                          id: Date.now(),
                          active: true,
                          isDefault: false,
                          name: '',
                          lessThen:
                            (options.groups[options.groups.length - 1]
                              .lessThen || 0) + 50,
                        },
                      ],
                    }))
                  }
                />
              )}
              <div style={{ height: 80 }}></div>
            </div>
          </ErrorBoundary>
        </StyledModalWrapper>
      </>
    );
  },
);
