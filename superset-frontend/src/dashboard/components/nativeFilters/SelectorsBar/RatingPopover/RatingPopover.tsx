import React, {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { styled, t } from '@superset-ui/core';
import Button from 'src/components/Button';
import Icons from 'src/components/Icons';
import { AntdCard, AntdDropdown } from 'src/components';
import { RatingContent } from './RatingContent';
import { RatingData } from './types';
import { useRating } from './hooks';
import { COUNT_OPTS, QALITY_OPTS } from './const';

export interface RatingPopoverHandle {
  close: () => void;
  open: () => void;
  isOpen: () => boolean;
  getData: () => RatingData;
}

interface RatingPopoverProps {
  className?: string;
  onSubmitHandler?: (selected: any[]) => void;
  chosenItems: any[];
  selectionItems: any;
  chosenProductsCount?: number;
  addedProductKeys?: string[];
  maxQuantity: number;
  mode: 'basic' | 'advanced';
  disabled?: boolean;
  initialData?: RatingData;
  onDataChange?: (data: RatingData) => void;
  onOpenChange?: (opened: boolean) => void;
  onLoadingChange?: (loading: boolean) => void;
  isEditMode?: boolean;
  onSaveRatingEdit?: (
    data: RatingData,
    dataLabels: {
      marketLabel: string;
      periodLabel: string;
      measureLabel: string;
    },
  ) => void;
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
  hideAddDynamic?: boolean;
  // When building a custom product, the constructor quantity limit does not apply
  unlimited?: boolean;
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

const getDefaultRatingData = (): RatingData => ({
  count: COUNT_OPTS[0].toString(),
  measure: '',
  quality: QALITY_OPTS[0].value as string,
  marketKey: undefined,
  periodKey: undefined,
});

const RatingPopoverInner = forwardRef<RatingPopoverHandle, RatingPopoverProps>(
  (
    {
      className,
      onSubmitHandler,
      chosenItems,
      selectionItems,
      chosenProductsCount,
      addedProductKeys,
      maxQuantity,
      mode,
      disabled = false,
      initialData,
      onDataChange,
      onOpenChange,
      onLoadingChange,
      isEditMode = false,
      onSaveRatingEdit,
      handleAddDynamicRating,
      hideAddDynamic = false,
      unlimited = false,
    },
    ref,
  ) => {
    const [opened, setOpenened] = useState(false);

    const [data, setData] = useState<RatingData>(
      initialData ?? getDefaultRatingData(),
    );
    const [customCount, setCustomCount] = useState<number | undefined>();
    const [lastLoadedParams, setLastLoadedParams] = useState<{
      data: RatingData;
      chosenItems: any[];
      selectionItems: any;
      mode: 'basic' | 'advanced';
    } | null>(null);

    const {
      ratedProducts,
      loadAndSetProducts,
      checkProduct,
      clearRatedProducts,
      loading,
      avaliableCount,
      marketDictOptions,
      periodDictOptions,
      isAdded,
    } = useRating(
      chosenProductsCount || 0,
      unlimited,
      addedProductKeys,
      maxQuantity,
    );

    // Tracks the last value that flowed in via initialData (or the mount
    // baseline) so the propagation effect below can tell a user-driven change
    // apart from an echo of initialData — preventing a feedback loop and
    // avoiding persisting the untouched default.
    const lastPropagatedRef = useRef<RatingData | null>(null);

    useEffect(() => {
      if (initialData) {
        lastPropagatedRef.current = initialData;
        setData(initialData);
      } else if (lastPropagatedRef.current !== null) {
        // initialData was cleared (e.g. switched to an order with no saved
        // rating) — reset the selects to defaults instead of keeping the
        // previous order's values. RatingContent then fills market/period
        // from the new order's options. Guarded by the ref so the initial
        // mount (which intentionally doesn't propagate) is left untouched.
        const defaults = getDefaultRatingData();
        lastPropagatedRef.current = defaults;
        setData(defaults);
      }
    }, [initialData]);

    useEffect(() => {
      if (lastPropagatedRef.current === null) {
        // First render: record the baseline without propagating it.
        lastPropagatedRef.current = data;
        return;
      }
      if (data === lastPropagatedRef.current) {
        return;
      }
      lastPropagatedRef.current = data;
      onDataChange?.(data);
    }, [data, onDataChange]);

    useImperativeHandle(ref, () => ({
      close: () => {
        setOpenened(false);
      },
      open: () => {
        setOpenened(true);
      },
      isOpen: () => opened,
      getData: () => data,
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

    useEffect(() => {
      if (!opened || isEditMode) {
        clearRatedProducts();
      }
    }, [opened, isEditMode]);

    useEffect(() => {
      if (disabled) setOpenened(false);
    }, [disabled]);

    useEffect(() => {
      onOpenChange?.(opened);
    }, [opened, onOpenChange]);

    useLayoutEffect(() => {
      onLoadingChange?.(loading);
    }, [loading, onLoadingChange]);

    return (
      <AntdDropdown
        placement="topLeft"
        visible={opened}
        zIndex={1000}
        arrow
        disabled={disabled}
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
                isEditMode={isEditMode}
                onSaveRatingEdit={onSaveRatingEdit}
                data={data}
                setData={setData}
                customCount={customCount}
                setCustomCount={setCustomCount}
                lastLoadedParams={lastLoadedParams}
                setLastLoadedParams={setLastLoadedParams}
                ratedProducts={ratedProducts}
                checkProduct={checkProduct}
                isAdded={isAdded}
                loadAndSetProducts={loadAndSetProducts}
                loading={loading}
                avaliableCount={avaliableCount}
                marketDictOptions={marketDictOptions}
                periodDictOptions={periodDictOptions}
                hideAddDynamic={hideAddDynamic}
                unlimited={unlimited}
              />
            </AntdCard>
          ) : (
            <></>
          )
        }
      >
        <Button
          buttonStyle="primary"
          disabled={disabled}
          onClick={() => !disabled && setOpenened(prev => !prev)}
        >
          {t('Rating')}
        </Button>
      </AntdDropdown>
    );
  },
);

export const RatingPopover = memo(RatingPopoverInner);
