import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Checkbox } from 'antd';
import { t } from '@superset-ui/core';
import { useDispatch } from 'react-redux';
import { setChartSetting } from 'src/dashboard/reducers/customizeSlice';
import PivotTableChart from './PivotTableChart';

type AnyProps = any;

export default function CustomPivotTableChart(props: AnyProps) {
  const {
    customPageSize,
    useForProducts,
    useShowNewItems,
    useShowMissingItems,
    sliceId,
    vizType,
  } = props as any;

  const dispatch = useDispatch();

  const [showItems, setShowItems] = useState({
    showNewItems: false,
    showHiddenItems: false,
  });

  const updateShowItems = useCallback(
    (update: Partial<{ showNewItems: boolean; showHiddenItems: boolean }>) => {
      const next = { ...showItems, ...update };
      setShowItems(next);
      if (sliceId) {
        dispatch(
          setChartSetting({
            sliceId,
            vizType: vizType || 'custom_pivot_table',
            settings: { showItems: next },
            immediate: true,
          }),
        );
      }
    },
    [showItems, sliceId, vizType, dispatch],
  );

  const pageSize = useMemo(() => {
    const parsed = parseInt(customPageSize, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 50;
  }, [customPageSize]);

  const showCheckboxArea =
    !useForProducts && (useShowNewItems || useShowMissingItems);
  const checkboxAreaHeight = showCheckboxArea
    ? useShowNewItems && useShowMissingItems
      ? 100
      : 75
    : 50;

  const newProps = {
    ...props,
    height: props.height - checkboxAreaHeight,
    showItems,
    useForProducts,
    pageSize,
    useShowNewItems,
    useShowMissingItems,
  };

  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sliceContainer = rootRef.current?.closest('.slice_container');
    if (sliceContainer instanceof HTMLElement) {
      sliceContainer.style.justifyContent = 'flex-start';
    }
  }, []);

  return (
    <div ref={rootRef} style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {showCheckboxArea && (
        <div
          style={{
            padding: 4,
            marginLeft: 16,
            height: useShowNewItems && useShowMissingItems ? 50 : 25,
          }}
        >
          {useShowNewItems && (
            <div style={{ marginBottom: 8 }}>
              <Checkbox
                style={{ marginRight: 8 }}
                onChange={e =>
                  updateShowItems({ showNewItems: e.target.checked })
                }
              />
              {t('Show new items')}
            </div>
          )}
          {useShowMissingItems && (
            <div style={{ marginBottom: 8 }}>
              <Checkbox
                style={{ marginRight: 8 }}
                onChange={e =>
                  updateShowItems({ showHiddenItems: e.target.checked })
                }
              />
              {t('Show missing items')}
            </div>
          )}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0 }}>
        <PivotTableChart {...newProps} />
      </div>
    </div>
  );
}
