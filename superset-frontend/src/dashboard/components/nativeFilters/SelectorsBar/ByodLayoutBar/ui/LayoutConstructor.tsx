import React, { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { styled, t } from '@superset-ui/core';
import { AntdCheckbox } from 'src/components';
import {
  ByodDimension,
  ByodLayoutState,
  createEmptyByodLayout,
  getPlaceableDimensions,
  getSlotsForVizType,
  isByodVizSupported,
  isDimensionOnLayout,
  moveDimensionToSlot,
  resolveSlotAccess,
  setByodFlag,
  unusedDimensions,
} from 'src/dashboard/features/byod';
import { setTempByodLayout } from 'src/dashboard/reducers/customizeSlice';
import { RootState } from 'src/dashboard/types';
import DimensionChip from './DimensionChip';
import PoolDropZone from './PoolDropZone';
import SlotDropZone from './SlotDropZone';

const Section = styled.div`
  // margin-bottom: ${({ theme }) => theme.gridUnit}px;
`;

const Title = styled.div`
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  margin-bottom: ${({ theme }) => theme.gridUnit * 2}px;
`;

const Slots = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  margin-top: ${({ theme }) => theme.gridUnit * 2}px;
`;

const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  // margin-bottom: ${({ theme }) => theme.gridUnit * 2}px;
`;

const Hint = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  // margin-bottom: ${({ theme }) => theme.gridUnit * 2}px;
`;

const visibleDimensions = (dimensions: ByodDimension[] = []) =>
  dimensions.filter(dimension => dimension !== 'fact');

const LayoutConstructor = () => {
  const dispatch = useDispatch();
  const layout =
    useSelector((state: RootState) => state.customizeOptions.tempByodLayout) ||
    createEmptyByodLayout();
  const periodOnLayout = isDimensionOnLayout(layout, 'period');
  const slots = getSlotsForVizType(layout.vizType);
  const placeable = getPlaceableDimensions(layout.vizType);
  const poolDimensions = unusedDimensions(layout, placeable);

  const updateLayout = useCallback(
    (nextLayout: ByodLayoutState) => {
      dispatch(setTempByodLayout(nextLayout));
    },
    [dispatch],
  );

  if (!layout?.enabled) {
    return <Hint>{t('Dashboard layout customization is not enabled.')}</Hint>;
  }

  if (!isByodVizSupported(layout.vizType)) {
    return (
      <Hint>
        {t(
          'Chart type %s is not yet supported for dashboard layout customization.',
          layout.vizType || t('unknown'),
        )}
      </Hint>
    );
  }

  return (
    <div>
      <Section>
        <Title>{t('Fields outside the chart')}</Title>
        {/* <Hint>{t('Drag fields onto the chart slots.')}</Hint> */}
        <PoolDropZone
          onDropDimension={(dimension, fromSlot) =>
            updateLayout(moveDimensionToSlot(layout, dimension, null, fromSlot))
          }
        >
          {poolDimensions.map(dimension => (
            <DimensionChip
              key={dimension}
              dimension={dimension}
              fromSlot={null}
            />
          ))}
        </PoolDropZone>
        <Slots>
          {slots
            .filter(
              slot => resolveSlotAccess(slot, layout.fieldPolicy) !== 'hidden',
            )
            .map(slot => (
              <SlotDropZone
                key={slot}
                slot={slot}
                vizType={layout.vizType}
                fieldPolicy={layout.fieldPolicy}
                dimensions={visibleDimensions(layout.slots[slot])}
                onDrop={(dimension: ByodDimension, fromSlot) =>
                  updateLayout(
                    moveDimensionToSlot(layout, dimension, slot, fromSlot),
                  )
                }
                onRemove={(dimension: ByodDimension) =>
                  updateLayout(
                    moveDimensionToSlot(layout, dimension, null, slot),
                  )
                }
              />
            ))}
        </Slots>
      </Section>

      <Section>
        <Title>{t('Period options')}</Title>
        <CheckboxRow>
          <AntdCheckbox
            checked={layout.groupByPeriod}
            disabled={!periodOnLayout}
            onChange={event =>
              updateLayout(
                setByodFlag(layout, 'groupByPeriod', event.target.checked),
              )
            }
          >
            {t('Group by period')}
          </AntdCheckbox>
        </CheckboxRow>
        <CheckboxRow>
          <AntdCheckbox
            checked={layout.showComparisonPeriod}
            disabled={!periodOnLayout}
            onChange={event =>
              updateLayout(
                setByodFlag(
                  layout,
                  'showComparisonPeriod',
                  event.target.checked,
                ),
              )
            }
          >
            {t('Show comparison period')}
          </AntdCheckbox>
        </CheckboxRow>
        <CheckboxRow>
          <AntdCheckbox
            checked={layout.showComparisonPeriodPrev}
            disabled={!periodOnLayout}
            onChange={event =>
              updateLayout(
                setByodFlag(
                  layout,
                  'showComparisonPeriodPrev',
                  event.target.checked,
                ),
              )
            }
          >
            {t('Show comparison period - 1')}
          </AntdCheckbox>
        </CheckboxRow>
        {!periodOnLayout && (
          <Hint>
            {t(
              'Period is not placed on the layout, so periods are grouped and comparison is hidden.',
            )}
          </Hint>
        )}
      </Section>
    </div>
  );
};

export default React.memo(LayoutConstructor);
