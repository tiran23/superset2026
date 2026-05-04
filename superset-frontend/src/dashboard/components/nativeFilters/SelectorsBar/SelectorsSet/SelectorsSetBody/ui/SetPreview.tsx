import React, { useCallback, useState } from 'react';
import { t, useTheme } from '@superset-ui/core';
import { Spin } from 'antd';
import Icons from '../../../../../../../components/Icons';
import Popover from '../../../../../../../components/Popover';
import { StyledButton } from '../style';
import { selectorName } from '../../../../constants';
import { formatFulldesc } from '../../../../FilterBar/utils';

const PREVIEW_LIMIT = 3;

const SELECTOR_DISPLAY_ORDER = [
  'market',
  'marketAll',
  'product',
  'productAll',
  'period',
  'comparisonPeriod',
];

// Для рынков и периодов — label первый приоритет
const getLabel = (item: any): string =>
  item?.label || item?.title || item?.fullTitle || item?.value || '-';

// Для продуктов — title/fullTitle первый приоритет, чтобы не показывать prod_tag.
// Динамические продукты хранят пользовательское название в title.
const getProductLabel = (item: any): string => {
  const raw = item?.title || item?.fullTitle;
  if (!raw) return item?.value || '-';
  return formatFulldesc(raw, { type: 'custom', customLevel: 3 });
};

// Динамические дети (dynamicParentKey) удаляются из selectedValue при сохранении.
// Динамические родители (productMode === 'dynamic') остаются только в values.
// Поэтому строим список из values в порядке конструктора:
//   — динамические записи включаются всегда (показываем пользовательское название)
//   — статические — только если есть в selectedValue
const buildProductItems = (section: any): any[] => {
  const valuesOptions: any[] = Array.isArray(section.values)
    ? section.values
    : [];

  const rawSelected = Array.isArray(section.selectedValue)
    ? section.selectedValue
    : [section.selectedValue].filter(Boolean);

  const staticSelectedKeys = new Set(
    rawSelected
      .filter((item: any) => !item?.dynamicParentKey)
      .map((item: any) => item?.key || item?.value)
      .filter(Boolean),
  );

  // Если values пустые — фолбэк на selectedValue без динамических детей
  if (valuesOptions.length === 0) {
    return rawSelected.filter((item: any) => !item?.dynamicParentKey);
  }

  return valuesOptions.filter((item: any) => {
    if (item?.productMode === 'dynamic') return true;
    const key = item?.key || item?.value;
    return key && staticSelectedKeys.has(key);
  });
};

const buildSections = (
  data: any,
  activeSelectors: string[],
): { name: string; values: string[]; extraCount: number }[] =>
  SELECTOR_DISPLAY_ORDER.filter(
    key => activeSelectors.includes(key) && data[key],
  ).map(key => {
    const section = data[key];
    const name = t(selectorName[key]);

    if (key === 'period' || key === 'comparisonPeriod') {
      return { name, values: [getLabel(section.selectedValue)], extraCount: 0 };
    }

    if (key === 'marketAll') {
      const selected = Array.isArray(section.selectedValue)
        ? section.selectedValue[0]
        : section.selectedValue;
      return { name, values: [getLabel(selected)], extraCount: 0 };
    }

    if (key === 'productAll') {
      // selectedValue может быть объектом или массивом (зависит от dashboardQuantity)
      const selected = Array.isArray(section.selectedValue)
        ? section.selectedValue[0]
        : section.selectedValue;
      return { name, values: [getProductLabel(selected)], extraCount: 0 };
    }

    if (key === 'product') {
      const items = buildProductItems(section);
      return {
        name,
        values: items.slice(0, PREVIEW_LIMIT).map(getProductLabel),
        extraCount: Math.max(0, items.length - PREVIEW_LIMIT),
      };
    }

    // market — мульти-значения
    const selected = Array.isArray(section.selectedValue)
      ? section.selectedValue
      : [section.selectedValue].filter(Boolean);

    return {
      name,
      values: selected.slice(0, PREVIEW_LIMIT).map(getLabel),
      extraCount: Math.max(0, selected.length - PREVIEW_LIMIT),
    };
  });

interface SetPreviewProps {
  onLoad: () => Promise<any>;
  activeSelectors: string[];
}

const SetPreview = ({ onLoad, activeSelectors }: SetPreviewProps) => {
  const theme = useTheme();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const handleVisibleChange = useCallback(
    async (visible: boolean) => {
      if (visible && !loaded) {
        setLoading(true);
        try {
          setData(await onLoad());
        } catch {
          setData(null);
        } finally {
          setLoading(false);
          setLoaded(true);
        }
      }
    },
    [loaded, onLoad],
  );

  const sections = data ? buildSections(data, activeSelectors) : [];

  const content = loading ? (
    <div style={{ textAlign: 'center', padding: theme.gridUnit * 2 }}>
      <Spin size="small" />
    </div>
  ) : sections.length > 0 ? (
    sections.map((section, idx) => (
      <div
        key={idx}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: theme.gridUnit * 0.5,
          ...(idx > 0
            ? {
                borderTop: `1px solid ${theme.colors.grayscale.light2}`,
                paddingTop: theme.gridUnit,
              }
            : {}),
        }}
      >
        <span
          style={{
            fontWeight: theme.typography.weights.bold,
            color: theme.colors.grayscale.dark1,
          }}
        >
          {section.name}
        </span>
        {section.values.map((val, vIdx) => (
          <span key={vIdx} style={{ color: theme.colors.grayscale.base }}>
            {val}
          </span>
        ))}
        {section.extraCount > 0 && (
          <span style={{ color: theme.colors.grayscale.light1 }}>
            {`... (+${section.extraCount})`}
          </span>
        )}
      </div>
    ))
  ) : (
    <span>{t('No options available')}</span>
  );

  return (
    <Popover
      align={{ offset: [-theme.gridUnit * 0.5, -theme.gridUnit * 0.5] }}
      content={
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            borderRadius: theme.gridUnit,
            gap: theme.gridUnit,
            minWidth: 200,
          }}
        >
          {content}
        </div>
      }
      trigger={['click']}
      placement="bottomLeft"
      onVisibleChange={handleVisibleChange}
    >
      <div>
        <StyledButton buttonStyle="link">
          <Icons.Eye iconSize="l" />
        </StyledButton>
      </div>
    </Popover>
  );
};

export default SetPreview;
