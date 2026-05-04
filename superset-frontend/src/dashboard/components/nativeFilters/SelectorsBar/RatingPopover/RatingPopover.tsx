import React, {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useState,
} from 'react';
import { styled, t } from '@superset-ui/core';
import Button from 'src/components/Button';
import Icons from 'src/components/Icons';
import { AntdCard, AntdDropdown } from 'src/components';
import { RatingContent } from './RatingContent';
import { RatingData } from './types';

export interface RatingPopoverHandle {
  close: () => void;
}

interface RatingPopoverProps {
  className?: string;
  onSubmitHandler?: (selected: any[]) => void;
  chosenItems: any[];
  selectionItems: any;
  chosenProductsCount?: number;
  mode: 'basic' | 'advanced';
  handleAddDynamicRating: (
    name: string,
    data: RatingData,
    dataLabels: {
      marketLabel: string;
      periodLabel: string;
      measureLabel: string;
    },
    selectionItems: any,
    mode: 'basic' | 'advanced',
    ratedProducts: any[],
  ) => boolean;
}

const FlexDiv = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  align-items: center;
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  justify-content: space-between;
  background: ${({ theme }) => theme.colors.grayscale.light4};
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
`;

const StyledCloseIcon = styled(Icons.Close)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  margin-top: ${({ theme }) => theme.gridUnit}px;
  cursor: pointer;
  transition: all ease 0.3s;
  &:hover {
    color: ${({ theme }) => theme.colors.grayscale.base};
  }
`;

const Header = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  font-weight: ${({ theme }) => theme.typography.weights.medium};
`;

const RatingPopoverInner = forwardRef<RatingPopoverHandle, RatingPopoverProps>(
  (
    {
      className,
      onSubmitHandler,
      chosenItems,
      selectionItems,
      chosenProductsCount,
      mode,
      handleAddDynamicRating,
    },
    ref,
  ) => {
    const [opened, setOpenened] = useState(false);

    useImperativeHandle(ref, () => ({
      close: () => {
        setOpenened(false);
      },
    }));

    const onSubmit = (selected: any[]) => {
      setOpenened(false);
      onSubmitHandler?.(selected);
    };

    const onAddDynamicRating = (...props: any[]) => {
      const success = handleAddDynamicRating(...props);
      if (success) {
        setOpenened(false);
      }
      return success;
    };

    return (
      <AntdDropdown
        placement="topLeft"
        visible={opened}
        zIndex={1000}
        arrow
        overlay={
          opened ? (
            <AntdCard
              title={
                <FlexDiv>
                  <Header>{t('Product rating')}</Header>
                  <StyledCloseIcon
                    iconSize="l"
                    onClick={() => setOpenened(false)}
                  />
                </FlexDiv>
              }
            >
              <RatingContent
                onSubmitHandler={onSubmit}
                handleAddDynamicRating={onAddDynamicRating}
                chosenItems={chosenItems}
                selectionItems={selectionItems}
                mode={mode}
                chosenProductsCount={chosenProductsCount}
              />
            </AntdCard>
          ) : (
            <></>
          )
        }
      >
        <Button buttonStyle="primary" onClick={() => setOpenened(true)}>
          {t('Rating')}
        </Button>
      </AntdDropdown>
    );
  },
);

export const RatingPopover = memo(RatingPopoverInner);
