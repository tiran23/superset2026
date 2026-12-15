import React, { useCallback, useEffect, useRef, useState } from 'react';
import { t, useTheme } from '@superset-ui/core';
import Icons from '../../../../../../../components/Icons';
import Popover from '../../../../../../../components/Popover';
import { StyledButton } from '../style';
import { selectorName } from '../../../../constants';
import {
  formatFulldesc,
  normalizeProductOptions,
} from '../../../../FilterBar/utils';
import {
  DynamicData,
  ProductOption,
} from '../../../../../../features/selectors/types';
import DynamicProductInfo from '../../../SelectorModals/ProductModal/ProductConstructorModal/ui/DynamicProductInfo';
import { resolveCustomProductNames } from '../../../SelectorModals/ProductModal/ProductConstructorModal/utils/customProductMapping';
import { describeByodLayout } from '../../../ByodLayoutBar/describeLayout';

type PreviewValue = {
  label: string;
  dynamicData?: DynamicData;
  isUnavailable?: boolean;
  isCustom?: boolean;
};

// Product sections persist custom products by id only;
// collect them so the preview can resolve their availability.
const collectCustomProductItems = (data: any): ProductOption[] =>
  ['product', 'productAll'].flatMap(key => {
    const section = data?.[key];
    if (!section) return [];
    return [
      ...normalizeProductOptions(section.values),
      ...normalizeProductOptions(section.selectedValue),
    ].filter((item: any) => item?.productMode === 'custom');
  });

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
      .filter(
        (item: any) =>
          !item?.dynamicParentKey && item?.productMode !== 'custom',
      )
      .map((item: any) => item?.key || item?.value)
      .filter(Boolean),
  );

  // Кастомные продукты сохраняются только по id (без key/value), поэтому
  // сопоставляем выбранные по id.
  const selectedCustomIds = new Set(
    rawSelected
      .filter((item: any) => item?.productMode === 'custom')
      .map((item: any) => item?.id)
      .filter((id: any) => id != null),
  );

  // Если values пустые — фолбэк на selectedValue без динамических детей
  if (valuesOptions.length === 0) {
    return rawSelected.filter((item: any) => !item?.dynamicParentKey);
  }

  return valuesOptions.filter((item: any) => {
    if (item?.productMode === 'dynamic') return true;
    if (item?.productMode === 'custom') return selectedCustomIds.has(item?.id);
    const key = item?.key || item?.value;
    return key && staticSelectedKeys.has(key);
  });
};

type CustomProductNames = Map<number, string | null>;

// Динамические продукты несут dynamicData — для них показываем кнопку
// предпросмотра иерархии (как в конструкторе продуктов).
// Кастомные продукты, которые больше не существуют, помечаются недоступными.
const isUnavailableCustom = (
  item: any,
  customProductNames: CustomProductNames,
): boolean =>
  item?.productMode === 'custom' && customProductNames.get(item?.id) === null;

// Для кастомных продуктов предпочитаем актуальное имя из map с фолбэком на сохранённый title.
const getCustomProductLabel = (
  item: any,
  customProductNames: CustomProductNames,
): string => {
  const freshName = customProductNames.get(item?.id);
  if (freshName) return getProductLabel({ ...item, title: freshName });
  return getProductLabel(item);
};

const toProductValue = (
  item: any,
  customProductNames: CustomProductNames,
): PreviewValue => ({
  label:
    item?.productMode === 'custom'
      ? getCustomProductLabel(item, customProductNames)
      : getProductLabel(item),
  dynamicData: item?.productMode === 'dynamic' ? item?.dynamicData : undefined,
  isUnavailable: isUnavailableCustom(item, customProductNames),
  isCustom: item?.productMode === 'custom',
});

// Всего опций в секции (values.length) — для счётчика «+N (из M)».
// Для продуктов с динамическими записями values содержит не плоский список
// опций, поэтому там оставляем прежний счётчик.
const getOptionsTotal = (section: any, key: string): number | undefined => {
  const values: any[] = Array.isArray(section?.values) ? section.values : [];
  if (values.length === 0) return undefined;
  if (
    key === 'product' &&
    values.some((item: any) => item?.productMode === 'dynamic')
  ) {
    return undefined;
  }
  return values.length;
};

// «... +N (из M)», если часть значений скрыта, и «(из M)», если показаны все.
// Если выбраны все опции (показанные + N = M) — просто «... +N»,
// а если при этом скрытых нет (показанные = M) — счётчик не выводим.
// Без M — прежний «... (+N)».
const getCounterLabel = (
  shownCount: number,
  extraCount: number,
  optionsTotal?: number,
): string | null => {
  if (!optionsTotal) return extraCount > 0 ? `... (+${extraCount})` : null;
  if (shownCount + extraCount === optionsTotal)
    return extraCount > 0 ? `... +${extraCount}` : null;
  if (extraCount > 0)
    return `... ${t('+%s (of %s)', extraCount, optionsTotal)}`;
  return t('(of %s)', optionsTotal);
};

const buildSections = (
  data: any,
  activeSelectors: string[],
  customProductNames: CustomProductNames,
): {
  key: string;
  name: string;
  values: PreviewValue[];
  extraCount: number;
  optionsTotal?: number;
}[] =>
  SELECTOR_DISPLAY_ORDER.filter(
    key => activeSelectors.includes(key) && data[key],
  ).map(key => {
    const section = data[key];
    const name = t(selectorName[key]);

    if (key === 'period' || key === 'comparisonPeriod') {
      return {
        key,
        name,
        values: [{ label: getLabel(section.selectedValue) }],
        extraCount: 0,
      };
    }

    if (key === 'marketAll') {
      const selected = Array.isArray(section.selectedValue)
        ? section.selectedValue[0]
        : section.selectedValue;
      return {
        key,
        name,
        values: [{ label: getLabel(selected) }],
        extraCount: 0,
      };
    }

    if (key === 'productAll') {
      // selectedValue может быть объектом или массивом (зависит от dashboardQuantity)
      const selected = Array.isArray(section.selectedValue)
        ? section.selectedValue[0]
        : section.selectedValue;
      return {
        key,
        name,
        values: [toProductValue(selected, customProductNames)],
        extraCount: 0,
      };
    }

    if (key === 'product') {
      const items = buildProductItems(section);
      // Поднимаем недоступные кастомные продукты в начало, сохраняя исходный
      // порядок внутри каждой группы (stable), чтобы они попали в превью первыми.
      const ordered = [
        ...items.filter(item => isUnavailableCustom(item, customProductNames)),
        ...items.filter(item => !isUnavailableCustom(item, customProductNames)),
      ];
      return {
        key,
        name,
        values: ordered
          .slice(0, PREVIEW_LIMIT)
          .map(item => toProductValue(item, customProductNames)),
        extraCount: Math.max(0, ordered.length - PREVIEW_LIMIT),
        optionsTotal: getOptionsTotal(section, key),
      };
    }

    // market — мульти-значения
    const selected = Array.isArray(section.selectedValue)
      ? section.selectedValue
      : [section.selectedValue].filter(Boolean);

    return {
      key,
      name,
      values: selected
        .slice(0, PREVIEW_LIMIT)
        .map((item: any) => ({ label: getLabel(item) })),
      extraCount: Math.max(0, selected.length - PREVIEW_LIMIT),
      optionsTotal: getOptionsTotal(section, key),
    };
  });

interface SetPreviewProps {
  onLoad: () => Promise<any>;
  activeSelectors: string[];
  isSelectionMode?: boolean;
  onLoadingChange?: (loading: boolean) => void;
  // Текст при ошибке onLoad; по умолчанию — про набор или выборку
  errorMessage?: string;
}

const SetPreview = ({
  onLoad,
  activeSelectors,
  isSelectionMode = false,
  onLoadingChange,
  errorMessage,
}: SetPreviewProps) => {
  const theme = useTheme();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [visible, setVisible] = useState(false);
  const [customProductNames, setCustomProductNames] =
    useState<CustomProductNames>(new Map());
  // Строка могла исчезнуть, пока шёл запрос (удалили, сменили вкладку)
  const isMountedRef = useRef(true);
  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  useEffect(() => {
    onLoadingChange?.(loading);
  }, [loading, onLoadingChange]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const loadedData = await onLoad();
      // Resolve custom products so the preview shows their current name
      // and so any that no longer exist can be flagged as unavailable.
      const customItems = collectCustomProductItems(loadedData);
      const names =
        customItems.length > 0
          ? await resolveCustomProductNames(customItems)
          : null;
      if (!isMountedRef.current) return;
      setData(loadedData);
      if (names) setCustomProductNames(names);
      setHasError(false);
      setLoaded(true);
    } catch {
      if (!isMountedRef.current) return;
      // loaded не ставим: следующее открытие повторит запрос
      setData(null);
      setHasError(true);
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [onLoad]);

  // On the first open we fetch first and only flip the
  // popover open once the data is ready, so it mounts at its final size
  const handleVisibleChange = useCallback(
    async (next: boolean) => {
      if (!next) {
        setVisible(false);
        return;
      }
      if (loading) return;
      if (!loaded) await loadData();
      if (isMountedRef.current) setVisible(true);
    },
    [loaded, loading, loadData],
  );

  const sections = (
    data ? buildSections(data, activeSelectors, customProductNames) : []
  ).map(section => ({
    ...section,
    counterLabel: getCounterLabel(
      section.values.length,
      section.extraCount,
      section.optionsTotal,
    ),
  }));

  // Макет дашборда из набора показываем как сохранён, даже если к текущему
  // дашборду он не применится (другой тип графика, BYOD выключен)
  const layoutLines =
    data && !isSelectionMode
      ? describeByodLayout(data.customizeOptions?.byodLayout)
      : [];

  const sectionStyle = (idx: number): React.CSSProperties => ({
    display: 'flex',
    flexDirection: 'column',
    gap: theme.gridUnit * 0.5,
    ...(idx > 0
      ? {
          borderTop: `1px solid ${theme.colors.grayscale.light2}`,
          paddingTop: theme.gridUnit,
        }
      : {}),
  });

  const sectionNameStyle: React.CSSProperties = {
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.grayscale.dark1,
  };

  const defaultErrorMessage = isSelectionMode
    ? t('Failed to load saved selection value')
    : t('Failed to load set selectors value');

  const content =
    sections.length > 0 || layoutLines.length > 0 ? (
      <>
        {sections.map((section, idx) => (
          <div key={idx} style={sectionStyle(idx)}>
            {(!isSelectionMode ||
              section.key === 'period' ||
              section.key === 'comparisonPeriod') && (
              <span style={sectionNameStyle}>{section.name}</span>
            )}
            {section.values.map((val, vIdx) => (
              <span
                key={vIdx}
                style={{
                  color: val.isUnavailable
                    ? theme.colors.grayscale.light1
                    : theme.colors.grayscale.base,
                  textDecoration: val.isUnavailable
                    ? 'line-through'
                    : undefined,
                  display: 'flex',
                  alignItems: 'center',
                  gap: theme.gridUnit,
                  whiteSpace: 'nowrap',
                }}
              >
                {val.isCustom && (
                  <span style={{ marginBottom: theme.gridUnit * 0.5 }}>
                    (∑)
                  </span>
                )}
                {val.label}
                {val.isUnavailable && ` (${t('unavailable')})`}
                {val.dynamicData && (
                  <Popover
                    align={{
                      offset: [-theme.gridUnit * 0.5, -theme.gridUnit * 0.5],
                    }}
                    getPopupContainer={trigger =>
                      trigger.parentElement || document.body
                    }
                    content={
                      <DynamicProductInfo dynamicData={val.dynamicData} />
                    }
                    trigger={['click']}
                    placement="bottomLeft"
                  >
                    <span
                      style={{
                        cursor: 'pointer',
                        display: 'inline-flex',
                        marginTop: theme.gridUnit * 0.5,
                      }}
                      onClick={e => e.stopPropagation()}
                    >
                      <Icons.Eye iconSize="l" />
                    </span>
                  </Popover>
                )}
              </span>
            ))}
            {section.counterLabel && (
              <span style={{ color: theme.colors.grayscale.light1 }}>
                {section.counterLabel}
              </span>
            )}
          </div>
        ))}
        {layoutLines.length > 0 && (
          <div style={sectionStyle(sections.length)}>
            <span style={sectionNameStyle}>{t('Dashboard layout')}</span>
            {layoutLines.map(line => (
              <span
                key={line.slotLabel}
                style={{
                  color: theme.colors.grayscale.base,
                  maxWidth: theme.gridUnit * 80,
                }}
              >
                {`${line.slotLabel}: ${line.text}`}
              </span>
            ))}
          </div>
        )}
      </>
    ) : (
      <span>{t('No options available')}</span>
    );

  return (
    <Popover
      align={{ offset: [-theme.gridUnit * 1.5, -theme.gridUnit * 1.5] }}
      getPopupContainer={trigger => trigger.parentElement || document.body}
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
          {hasError ? (
            <span style={{ color: theme.colors.grayscale.light1 }}>
              {errorMessage ?? defaultErrorMessage}
            </span>
          ) : (
            content
          )}
        </div>
      }
      trigger={['click']}
      placement="bottomLeft"
      visible={visible}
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
