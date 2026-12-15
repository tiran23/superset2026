import getCategoricalSchemeRegistry from '../color/CategoricalSchemeRegistrySingleton';
import { formatFulldesc } from '../utils/formatters';

const OTHERS_SERIES_NAME = 'Others';

const datumValues = (datum: any): any[] | null => {
  if (Array.isArray(datum)) return datum;
  if (datum && Array.isArray(datum.value)) return datum.value;
  return null;
};

const HUNDRED_BORDER = '#675d5d';
const LABEL_COLOR = '#262626';
const NO_SELECTOR = 'no selector';
const BAR_VIZ = 'echarts_timeseries_bar';

const MARKET_LABELS = new Set(['рынок', 'рынки', 'market', 'markets']);
const PRODUCT_LABELS = new Set(['продукт', 'продукты', 'product', 'products']);

type BindingSource = 'market' | 'product';

type EntityRole = { kind: 'palette'; index: number } | { kind: 'hundred' };

type ColorBindingConfig = {
  enabled?: boolean;
  source?: string;
};

const HATCHES = [
  {
    dashArrayY: [2, 7],
    rotation: Math.PI / 4,
    color: 'rgba(248, 247, 247, 1)',
  },
  {
    dashArrayY: [4, 3],
    rotation: -Math.PI / 4,
    color: 'rgba(248, 247, 247, 1)',
  },
];

const normalize = (value: string) => value.trim().toLowerCase();

const asArray = <T>(value: T | T[] | null | undefined): T[] => {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
};

const columnBlob = (column: unknown): string => {
  if (typeof column === 'string') return column.toLowerCase();
  if (!column || typeof column !== 'object') return '';
  const record = column as Record<string, unknown>;
  return [
    record.sqlExpression,
    record.column_name,
    record.columnName,
    record.label,
  ]
    .filter(
      (part): part is string => typeof part === 'string' && part.length > 0,
    )
    .join('\n')
    .toLowerCase();
};

const columnLabel = (column: unknown): string => {
  if (typeof column === 'string') return column.trim().toLowerCase();
  if (!column || typeof column !== 'object') return '';
  const { label } = column as { label?: unknown };
  return typeof label === 'string' ? label.trim().toLowerCase() : '';
};

const matchesSource = (column: unknown, source: BindingSource): boolean => {
  const text = columnBlob(column);
  const label = columnLabel(column);
  if (source === 'market') {
    return (
      text.includes('mkt_name') ||
      text.includes('mkt_tag') ||
      MARKET_LABELS.has(label)
    );
  }
  return (
    text.includes('fulldesc') ||
    text.includes('prod_tag') ||
    text.includes('prod_full_name') ||
    PRODUCT_LABELS.has(label)
  );
};

const keyVariants = (raw: string): string[] => {
  const text = raw.trim();
  if (!text || normalize(text) === NO_SELECTOR) return [];
  const namePart = text.split('|<--|')[0] ?? text;
  const tagPart = text.includes('|<--|') ? text.split('|<--|')[1] ?? '' : '';
  const formatted = formatFulldesc(text, { type: 'full' });
  const formattedName = formatFulldesc(namePart, { type: 'full' });
  const values = [text, namePart, tagPart, formatted, formattedName];
  if (tagPart && namePart) values.push(`${namePart}|<--|${tagPart}`);
  const keys = new Set<string>();
  values.forEach(value => {
    if (typeof value !== 'string') return;
    const key = normalize(value);
    if (key && key !== NO_SELECTOR) keys.add(key);
  });
  return Array.from(keys);
};

const addKeys = (
  map: Map<string, EntityRole>,
  raw: string,
  role: EntityRole,
  overwrite: boolean,
) => {
  keyVariants(raw).forEach(key => {
    if (overwrite || !map.has(key)) map.set(key, role);
  });
};

const lookup = (
  map: Map<string, EntityRole>,
  raw: string,
): EntityRole | undefined => {
  const keys = keyVariants(raw);
  for (let i = 0; i < keys.length; i += 1) {
    const role = map.get(keys[i]);
    if (role) return role;
  }
  return undefined;
};

const pushText = (into: string[], value: unknown) => {
  if (typeof value === 'string' || typeof value === 'number') {
    into.push(String(value));
  }
};

const collectOptionTexts = (option: unknown, into: string[]) => {
  if (typeof option === 'string' || typeof option === 'number') {
    into.push(String(option));
    return;
  }
  if (!option || typeof option !== 'object') return;
  const record = option as Record<string, any>;
  ['label', 'value', 'title', 'fullTitle', 'name', 'key'].forEach(field =>
    pushText(into, record[field]),
  );
  if (Array.isArray(record.containedProducts)) {
    record.containedProducts.forEach((item: any) => {
      pushText(into, item?.name);
      pushText(into, item?.PROD_NAME);
    });
  }
  [record.customData?.items, record.dynamicData?.items].forEach(list => {
    if (Array.isArray(list)) {
      list.forEach(item => collectOptionTexts(item, into));
    }
  });
  const { children } = record;
  if (typeof children === 'string') into.push(children);
  else if (Array.isArray(children)) {
    children.forEach(child => collectOptionTexts(child, into));
  }
};

const readSelectedOptions = (formData: any, key: string): any[] => {
  const raw = formData?.selectors?.selectors?.[key]?.selectedOptions;
  return asArray(raw).filter(option => option != null && option !== '');
};

const readLabels = (value: unknown): string[] =>
  asArray(value)
    .filter(
      (item): item is string | number =>
        typeof item === 'string' || typeof item === 'number',
    )
    .map(item => String(item))
    .filter(item => normalize(item) !== NO_SELECTOR && item.trim() !== '');

const attachBasicNames = (
  basic: unknown,
  roles: EntityRole[],
  map: Map<string, EntityRole>,
  overwrite: boolean,
) => {
  if (!Array.isArray(basic) || basic.length !== roles.length) return;
  basic.forEach((group, index) => {
    if (!Array.isArray(group)) return;
    group.forEach(item => {
      const name = item?.PROD_NAME ?? item?.prodName ?? item?.name;
      if (typeof name === 'string' || typeof name === 'number') {
        addKeys(map, String(name), roles[index], overwrite);
      }
    });
  });
};

const buildRoleMap = (
  formData: any,
  chartProps: any,
  source: BindingSource,
): Map<string, EntityRole> => {
  const map = new Map<string, EntityRole>();
  const optionKey = source === 'market' ? 'market' : 'product';
  const hundredKey = source === 'market' ? 'marketAll' : 'productAll';
  const sorting = chartProps?.selectedSelectors ?? {};
  const regularLabels = readLabels(
    source === 'market' ? sorting.selectedMarkets : sorting.selectedProducts,
  );
  const hundredLabels = readLabels(
    source === 'market'
      ? sorting.selectedMarkets100 ?? formData?.selected100MarketLabels
      : sorting.selectedProducts100 ?? formData?.selected100ProductLabels,
  );
  const hundredSet = new Set(
    hundredLabels.flatMap(label => keyVariants(label)),
  );
  const visibleRegularLabels = regularLabels.filter(
    label => !keyVariants(label).some(key => hundredSet.has(key)),
  );

  const options = readSelectedOptions(formData, optionKey);
  const paletteRoles: EntityRole[] = options.map((_, index) => ({
    kind: 'palette',
    index,
  }));
  if (!paletteRoles.length) {
    visibleRegularLabels.forEach((_, index) => {
      paletteRoles.push({ kind: 'palette', index });
    });
    visibleRegularLabels.forEach((label, index) =>
      addKeys(map, label, paletteRoles[index], false),
    );
  } else {
    options.forEach((option, index) => {
      const texts: string[] = [];
      collectOptionTexts(option, texts);
      texts.forEach(text => addKeys(map, text, paletteRoles[index], false));
    });
    if (visibleRegularLabels.length === paletteRoles.length) {
      visibleRegularLabels.forEach((label, index) =>
        addKeys(map, label, paletteRoles[index], false),
      );
    }
    attachBasicNames(
      source === 'market' ? undefined : formData?.basicSelectedProducts,
      paletteRoles,
      map,
      false,
    );
  }

  const hundredOptions = readSelectedOptions(formData, hundredKey);
  const hundredRole: EntityRole = { kind: 'hundred' };
  hundredOptions.forEach(option => {
    const texts: string[] = [];
    collectOptionTexts(option, texts);
    texts.forEach(text => addKeys(map, text, hundredRole, true));
  });
  hundredLabels.forEach(label => addKeys(map, label, hundredRole, true));
  if (source === 'product') {
    const hundredRoles = hundredOptions.map(() => hundredRole);
    attachBasicNames(
      formData?.basicSelected100Products,
      hundredRoles,
      map,
      true,
    );
  }
  return map;
};

const stripOffsets = (name: string, offsets: string[]) => {
  let result = name;
  offsets.forEach(offset => {
    if (!offset) return;
    result = result.replace(`${offset},`, '');
    result = result.replace(`__${offset}`, '');
  });
  return result.trim();
};

const offsetIndex = (name: string, offsets: string[]): number | null => {
  const found = offsets.findIndex(
    offset =>
      Boolean(offset) &&
      (name.includes(`${offset},`) || name.includes(`__${offset}`)),
  );
  return found === -1 ? null : found;
};

// Dimension values written by the facts pipeline, in either locale.
// "… - 1" must be tested before the shorter comparison-period label.
const COMPARISON_PREV_LABELS = [
  'comparison_period_prev',
  'comparison period - 1',
  'comparison period-1',
  'период сравнения - 1',
  'период сравнения-1',
];
const COMPARISON_LABELS = [
  'comparison_period',
  'comparison period',
  'период сравнения',
];

const periodParts = (raw: string): string[] => {
  const text = raw.trim().toLowerCase();
  if (!text) return [];
  const pieces = new Set<string>([text]);
  [', ', ' | '].forEach(splitter => {
    text.split(splitter).forEach(part => {
      const trimmed = part.trim();
      if (trimmed) pieces.add(trimmed);
    });
  });
  Array.from(pieces).forEach(part => {
    const head = part.split('|<--|')[0]?.trim();
    if (head) pieces.add(head);
  });
  return Array.from(pieces);
};

const isPeriodLabel = (part: string, labels: string[]) =>
  labels.some(label => part === label || part.startsWith(`${label}|<--|`));

type PeriodRole = 'period' | 'comparison' | 'comparison_prev';

const periodHatchFromLabel = (
  raw: string,
  roleByLabel?: Map<string, PeriodRole>,
): number | null => {
  const parts = periodParts(raw);
  if (roleByLabel?.size) {
    let role: PeriodRole | undefined;
    parts.forEach(part => {
      const found = roleByLabel.get(part);
      if (!found) return;
      if (
        !role ||
        found === 'comparison_prev' ||
        (found === 'comparison' && role === 'period')
      ) {
        role = found;
      }
    });
    if (role === 'comparison_prev') return 1;
    if (role === 'comparison') return 0;
    if (role === 'period') return null;
  }
  if (parts.some(part => isPeriodLabel(part, COMPARISON_PREV_LABELS))) {
    return 1;
  }
  if (parts.some(part => isPeriodLabel(part, COMPARISON_LABELS))) return 0;
  return null;
};

const seriesHatch = (
  name: string,
  offsets: string[],
  roleByLabel?: Map<string, PeriodRole>,
): number | null =>
  offsetIndex(name, offsets) ?? periodHatchFromLabel(name, roleByLabel);

const readPeriodRoles = (chartProps: any): Map<string, PeriodRole> => {
  const map = new Map<string, PeriodRole>();
  const queries = chartProps?.queriesData;
  if (!Array.isArray(queries)) return map;
  queries.forEach(query => {
    const roles = query?.periodRoleByLabel;
    if (!roles || typeof roles !== 'object') return;
    Object.entries(roles).forEach(([label, role]) => {
      if (
        role === 'period' ||
        role === 'comparison' ||
        role === 'comparison_prev'
      ) {
        const key = label.trim().toLowerCase();
        if (key) map.set(key, role);
      }
    });
  });
  return map;
};

const matchRole = (
  map: Map<string, EntityRole>,
  raw: string,
  offsets: string[],
): EntityRole | undefined => {
  const stripped = stripOffsets(raw, offsets);
  const candidates = [
    stripped,
    ...stripped.split(', ').map(part => part.trim()),
    ...stripped.split(' | ').map(part => part.trim()),
  ];
  let best: { role: EntityRole; length: number } | undefined;
  candidates.forEach(candidate => {
    const role = lookup(map, candidate);
    if (!role) return;
    if (!best || candidate.length > best.length) {
      best = { role, length: candidate.length };
    }
  });
  return best?.role;
};

const hatch = (index: number, onTransparent: boolean) => {
  const pattern = HATCHES[index % HATCHES.length];
  return {
    symbol: 'rect',
    symbolSize: 1,
    dashArrayX: [1, 0],
    dashArrayY: pattern.dashArrayY,
    rotation: pattern.rotation,
    color: onTransparent ? HUNDRED_BORDER : pattern.color,
  };
};

const styleFor = (
  role: EntityRole,
  hatchIdx: number | null,
  colors: string[],
): Record<string, unknown> | null => {
  if (role.kind === 'palette' && !colors.length) return null;
  const onTransparent = role.kind === 'hundred';
  const decal = hatchIdx == null ? undefined : hatch(hatchIdx, onTransparent);
  if (onTransparent) {
    return {
      color: 'transparent',
      borderColor: HUNDRED_BORDER,
      borderWidth: 2,
      ...(decal ? { decal } : {}),
    };
  }
  return {
    color: colors[role.index % colors.length],
    ...(decal ? { decal } : {}),
  };
};

const mergeItemStyle = (current: any, style: Record<string, unknown>) => ({
  ...(current || {}),
  ...style,
});

const darkLabel = (label: any) => ({
  ...(label || {}),
  color: LABEL_COLOR,
});

const paintDatum = (datum: any, style: Record<string, unknown>) => {
  const labelPatch =
    style.color === 'transparent' ? { label: darkLabel(datum?.label) } : {};
  if (Array.isArray(datum)) {
    return { value: datum, itemStyle: style, ...labelPatch };
  }
  if (datum && typeof datum === 'object') {
    return {
      ...datum,
      itemStyle: mergeItemStyle(datum.itemStyle, style),
      ...labelPatch,
    };
  }
  return datum;
};

const axisLabelAt = (data: unknown[] | undefined, index: number) => {
  if (!data || index < 0 || index >= data.length) return undefined;
  const item = data[index] as any;
  if (typeof item === 'string' || typeof item === 'number') return String(item);
  if (item && typeof item === 'object') {
    const { value } = item;
    if (typeof value === 'string' || typeof value === 'number')
      return String(value);
  }
  return undefined;
};

const categoryOf = (
  datum: any,
  dataIndex: number,
  axisData: unknown[] | undefined,
  isHorizontal: boolean,
) => {
  const fromAxis = axisLabelAt(axisData, dataIndex);
  const values = datumValues(datum);
  const raw = values?.[isHorizontal ? 1 : 0];
  const fromDatum =
    typeof raw === 'string' || typeof raw === 'number'
      ? String(raw)
      : undefined;
  if (
    fromAxis != null &&
    fromDatum != null &&
    fromDatum === String(dataIndex)
  ) {
    return fromAxis;
  }
  if (fromDatum != null && Number.isNaN(Number(fromDatum))) return fromDatum;
  return fromAxis ?? fromDatum;
};

const categoryAxisData = (
  options: any,
  isHorizontal: boolean,
): unknown[] | undefined => {
  const raw = isHorizontal ? options?.yAxis : options?.xAxis;
  const axes = asArray(raw);
  const withData = axes.find(axis => Array.isArray((axis as any)?.data));
  const data = (withData as any)?.data;
  return Array.isArray(data) ? data : undefined;
};

const PERIOD_SWATCH = '#ffffff';

type LegendHatch = {
  angle: number;
  dash: number;
  gap: number;
  color: string;
};

type LegendSwatch = {
  color: string;
  outline: boolean;
  border?: string;
  hatch: LegendHatch | null;
  decal?: Record<string, unknown>;
};

const hatchMark = (decal: any): LegendHatch | null => {
  if (!decal || !Array.isArray(decal.dashArrayY)) return null;
  const [dash, gap] = decal.dashArrayY;
  if (typeof dash !== 'number') return null;
  return {
    angle: Math.round(((decal.rotation ?? 0) * 180) / Math.PI),
    dash,
    gap: typeof gap === 'number' ? gap : dash,
    color: typeof decal.color === 'string' ? decal.color : HUNDRED_BORDER,
  };
};

// Bar stripes are near-white so they show on a colored fill. The period
// marker and the 100% outline sit on the white legend, so those stripes
// need a dark color or they disappear.
const legendDecal = (decal: any, onLight: boolean) => {
  if (!decal || !onLight) return decal;
  return { ...decal, color: HUNDRED_BORDER };
};

const datumStyles = (series: any): any[] =>
  (Array.isArray(series?.data) ? series.data : [])
    .map((datum: any) => datum?.itemStyle)
    .filter((style: any) => style && typeof style.color === 'string');

const legendSwatchFor = (series: any): LegendSwatch | null => {
  const styles = datumStyles(series);
  const uniqueColors = Array.from(
    new Set(styles.map((style: any) => style.color as string)),
  );
  if (uniqueColors.length > 1) {
    const decal = legendDecal(series.itemStyle?.decal, true);
    return {
      color: PERIOD_SWATCH,
      outline: false,
      border: HUNDRED_BORDER,
      hatch: hatchMark(decal),
      ...(decal ? { decal } : {}),
    };
  }
  if (uniqueColors.length === 1) {
    const style = styles.find((item: any) => item.color === uniqueColors[0]);
    const transparent = style.color === 'transparent';
    // Datum hatching belongs to a period on the axis. The legend shows it
    // only when the series itself is that period.
    const decal = legendDecal(series.itemStyle?.decal, transparent);
    return {
      color: transparent ? style.borderColor || HUNDRED_BORDER : style.color,
      outline: transparent,
      hatch: hatchMark(decal),
      ...(decal ? { decal } : {}),
    };
  }
  const fill = series.itemStyle?.color;
  if (typeof fill !== 'string') return null;
  const transparent = fill === 'transparent' && series.itemStyle?.borderColor;
  const decal = legendDecal(series.itemStyle?.decal, Boolean(transparent));
  return {
    color: transparent ? series.itemStyle.borderColor : fill,
    outline: Boolean(transparent),
    hatch: hatchMark(decal),
    ...(decal ? { decal } : {}),
  };
};

const paintLegendData = (data: any[], swatches: Record<string, LegendSwatch>) =>
  data.map(item => {
    const name = typeof item === 'string' ? item : item?.name;
    const swatch = typeof name === 'string' ? swatches[name] : undefined;
    if (!swatch) return item;
    return {
      ...(typeof item === 'object' && item ? item : {}),
      name,
      itemStyle: {
        color: swatch.outline ? 'transparent' : swatch.color,
        ...(swatch.outline
          ? { borderColor: swatch.color, borderWidth: 1 }
          : {}),
        ...(swatch.border && !swatch.outline
          ? { borderColor: swatch.border, borderWidth: 1 }
          : {}),
        ...(swatch.decal ? { decal: swatch.decal } : {}),
      },
    };
  });

const paintLegend = (legend: any, swatches: Record<string, LegendSwatch>) => {
  if (!legend) return legend;
  if (Array.isArray(legend)) {
    return legend.map(entry => paintLegend(entry, swatches));
  }
  if (!Array.isArray(legend.data)) return legend;
  return { ...legend, data: paintLegendData(legend.data, swatches) };
};

const paintSeriesStyle = (series: any, style: Record<string, unknown>) => {
  const painted = {
    ...series,
    itemStyle: mergeItemStyle(series.itemStyle, style),
    emphasis: {
      ...(series.emphasis || {}),
      itemStyle: mergeItemStyle(series.emphasis?.itemStyle, style),
    },
  };
  if (style.color !== 'transparent') return painted;
  return {
    ...painted,
    label: darkLabel(series.label),
    data: Array.isArray(series.data)
      ? series.data.map((datum: any) => {
          if (Array.isArray(datum)) {
            return { value: datum, label: darkLabel(undefined) };
          }
          if (datum && typeof datum === 'object') {
            return { ...datum, label: darkLabel(datum.label) };
          }
          return datum;
        })
      : series.data,
  };
};

const readOffsets = (formData: any, chartProps: any): string[] => {
  const raw = formData?.timeCompare ?? chartProps?.rawFormData?.time_compare;
  return asArray(raw).filter(
    (item): item is string => typeof item === 'string',
  );
};

const readColors = (formData: any): string[] => {
  const scheme = getCategoricalSchemeRegistry().get(
    formData?.colorScheme || formData?.color_scheme,
  );
  return scheme?.colors ?? [];
};

const isBindingSource = (source: string | undefined): source is BindingSource =>
  source === 'market' || source === 'product';

/**
 * Назначает цвета столбцов по порядку элементов селектора дашборда.
 * Для итогов 100% использует прозрачную заливку с обводкой.
 * При включённой штриховке отмечает периоды сравнения в сериях или на оси.
 */
export const applyEntityColorBinding = (
  options: any = {},
  formData: any = {},
  chartProps: any = {},
) => {
  const binding = formData?.colorBinding as ColorBindingConfig | undefined;
  const vizType = formData?.vizType || formData?.viz_type;
  const allowColorBinding =
    formData?.allowColorBinding ?? formData?.allow_color_binding;
  if (
    vizType !== BAR_VIZ ||
    binding?.enabled !== true ||
    allowColorBinding !== true ||
    !isBindingSource(binding.source) ||
    !Array.isArray(options?.series)
  ) {
    return options;
  }

  const { source } = binding;
  const onAxis = matchesSource(formData?.xAxis ?? formData?.x_axis, source);
  const inGroupby = asArray(formData?.groupby).some(column =>
    matchesSource(column, source),
  );
  if (!onAxis && !inGroupby) return options;

  const roles = buildRoleMap(formData, chartProps, source);
  if (!roles.size) return options;

  const colors = readColors(formData);
  const offsets = readOffsets(formData, chartProps);
  const usePeriodHatching =
    (formData?.usePeriodHatching ?? formData?.use_period_hatching) === true;
  const periodRoles = usePeriodHatching
    ? readPeriodRoles(chartProps)
    : undefined;
  const isHorizontal = formData?.orientation === 'horizontal';
  const axisData = categoryAxisData(options, isHorizontal);
  let changed = false;

  const series = options.series.map((entry: any) => {
    if (!entry || entry.type !== 'bar') return entry;
    const name = typeof entry.name === 'string' ? entry.name : '';
    if (!name || name === OTHERS_SERIES_NAME) return entry;
    const hatchForSeries = usePeriodHatching
      ? seriesHatch(name, offsets, periodRoles)
      : null;

    // The bound entity is the series. A period in its name (or, failing that,
    // in a category) selects the hatch; the entity still supplies the fill.
    if (inGroupby && !onAxis) {
      const role = matchRole(roles, name, offsets);
      if (!role) return entry;
      const style = styleFor(role, hatchForSeries, colors);
      if (!style) return entry;
      changed = true;
      const painted = paintSeriesStyle(entry, style);
      if (!usePeriodHatching || hatchForSeries != null) return painted;
      const data = Array.isArray(entry.data) ? entry.data : [];
      let datumsChanged = false;
      const nextData = data.map((datum: any, dataIndex: number) => {
        const category = categoryOf(datum, dataIndex, axisData, isHorizontal);
        const hatchIdx = category
          ? periodHatchFromLabel(category, periodRoles)
          : null;
        if (hatchIdx == null) return datum;
        const datumStyle = styleFor(role, hatchIdx, colors);
        if (!datumStyle) return datum;
        datumsChanged = true;
        return paintDatum(datum, datumStyle);
      });
      return datumsChanged ? { ...painted, data: nextData } : painted;
    }

    const data = Array.isArray(entry.data) ? entry.data : [];
    let seriesChanged = false;
    const nextData = data.map((datum: any, dataIndex: number) => {
      const category = categoryOf(datum, dataIndex, axisData, isHorizontal);
      if (!category) return datum;
      const role = matchRole(roles, category, offsets);
      if (!role) return datum;
      const hatchIdx = usePeriodHatching
        ? hatchForSeries ?? periodHatchFromLabel(category, periodRoles)
        : null;
      const style = styleFor(role, hatchIdx, colors);
      if (!style) return datum;
      seriesChanged = true;
      return paintDatum(datum, style);
    });
    if (!seriesChanged && hatchForSeries == null) return entry;
    changed = true;
    const next = seriesChanged ? { ...entry, data: nextData } : { ...entry };
    if (hatchForSeries != null) {
      const decal = hatch(hatchForSeries, false);
      next.itemStyle = mergeItemStyle(entry.itemStyle, { decal });
      next.emphasis = {
        ...(entry.emphasis || {}),
        itemStyle: mergeItemStyle(entry.emphasis?.itemStyle, { decal }),
      };
    }
    return next;
  });

  if (!changed) return options;

  const legendSwatches: Record<string, LegendSwatch> = {};
  series.forEach((entry: any) => {
    const name = typeof entry?.name === 'string' ? entry.name : '';
    if (!name) return;
    const hasDatumColor = datumStyles(entry).length > 0;
    const style = entry?.itemStyle;
    const hasSeriesMark =
      Boolean(style?.decal) ||
      Boolean(style?.borderColor) ||
      style?.color === 'transparent';
    if (!hasDatumColor && !hasSeriesMark) return;
    const swatch = legendSwatchFor(entry);
    if (swatch) legendSwatches[name] = swatch;
  });

  return {
    ...options,
    series,
    legend: paintLegend(options.legend, legendSwatches),
    legendSwatches,
  };
};
