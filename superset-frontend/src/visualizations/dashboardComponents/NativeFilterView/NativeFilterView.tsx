/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { css, styled, t, useTheme } from '@superset-ui/core';
import { useSelector } from 'react-redux';
import moment from 'moment';
import { Tooltip } from 'src/components/Tooltip';
import { RootState } from 'src/dashboard/types';
import { NATIVE_FILTER_VIEW_FONT_MAX } from 'src/dashboard/util/constants';
import { buildFactFilterText } from 'src/dashboard/util/factFilterText';
import Filter, { FilterProps } from './Filter';
import useFootnoteFontFit from './useFootnoteFontFit';

const PERIOD_MONTH_RE = /^M (\d{4}) (\d{2}):M (\d{4}) (\d{2})$/;
const PERIOD_WEEK_RE = /^W (\d{4}) (\d{2}):W (\d{4}) (\d{2})$/;

const PRESET_PERIOD_MONTHS: Record<string, number> = {
  last_month: 1,
  last_2_month: 2,
  last_3_month: 3,
  last_6_month: 6,
  last_12_month: 12,
  last_12_months: 12,
};

const PRESET_PERIOD_WEEKS: Record<string, number> = {
  last_week: 1,
  last_4_week: 4,
  last_5_week: 5,
  last_8_week: 8,
  last_9_week: 9,
  last_12_week: 12,
  last_13_week: 13,
  last_26_week: 26,
  last_52_week: 52,
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

const availablePeriodToTag = (p: string, isWeek: boolean): string => {
  if (isWeek) {
    const [yearStr, weekStr] = p.split('W');
    return `W ${yearStr} ${pad2(+weekStr)}`;
  }
  const m = p.match(/^(\d{4})[^\d](\d{1,2})$/);
  if (m) return `M ${m[1]} ${pad2(+m[2])}`;
  const [yearStr, monthStr] = p.split('-');
  return `M ${yearStr} ${pad2(+monthStr)}`;
};

type PeriodRange = { start: string; end: string };

const isValidTag = (tag: string): boolean => {
  const m = tag.match(/^M (\d{4}) (\d{2})$/);
  if (m) return +m[2] >= 1 && +m[2] <= 12;
  const w = tag.match(/^W (\d{4}) (\d{2})$/);
  if (w) return +w[2] >= 1 && +w[2] <= 53;
  return false;
};

const formatRange = (start: string, end: string): string => {
  if (!isValidTag(end)) return '';
  return `по ${end}`;
};

const getCustomPeriodRange = (value: string): PeriodRange | undefined => {
  const mm = value.match(PERIOD_MONTH_RE);
  if (mm) return { start: `M ${mm[1]} ${mm[2]}`, end: `M ${mm[3]} ${mm[4]}` };
  const wm = value.match(PERIOD_WEEK_RE);
  if (wm) return { start: `W ${wm[1]} ${wm[2]}`, end: `W ${wm[3]} ${wm[4]}` };
  return undefined;
};

const subtractMonths = (endYear: number, endMonth: number, count: number): string => {
  const d = moment(`${endYear}-${pad2(endMonth)}-01`).subtract(count - 1, 'months');
  return `M ${d.year()} ${pad2(d.month() + 1)}`;
};

const subtractWeeks = (endYear: number, endWeek: number, count: number): string => {
  const d = moment()
    .isoWeekYear(endYear)
    .isoWeek(endWeek)
    .startOf('isoWeek')
    .subtract(count - 1, 'weeks');
  return `W ${d.isoWeekYear()} ${pad2(d.isoWeek())}`;
};

const resolvePresetRange = (
  value: string,
  availablePeriods?: string[],
  periodType?: string | null,
): PeriodRange | undefined => {
  if (!availablePeriods?.length) return undefined;

  const isWeek = periodType === 'week' || value in PRESET_PERIOD_WEEKS || value === 'YTD_week';
  const presetCount = isWeek
    ? PRESET_PERIOD_WEEKS[value]
    : PRESET_PERIOD_MONTHS[value];

  if (presetCount != null) {
    const sorted = [...availablePeriods].sort();
    const endTag = availablePeriodToTag(sorted[sorted.length - 1], isWeek);
    const endMatch = endTag.match(/^[MW] (\d{4}) (\d{2})$/);
    if (!endMatch) return undefined;
    const startTag = isWeek
      ? subtractWeeks(+endMatch[1], +endMatch[2], presetCount)
      : subtractMonths(+endMatch[1], +endMatch[2], presetCount);
    return { start: startTag, end: endTag };
  }

  if (value === 'YTD_month' || value === 'YTD_week') {
    const sorted = [...availablePeriods].sort();
    const maxYear = Math.max(...sorted.map(p => +p.slice(0, 4)));
    const ytdPeriods = sorted.filter(p => +p.slice(0, 4) === maxYear);
    if (!ytdPeriods.length) return undefined;
    return {
      start: availablePeriodToTag(ytdPeriods[0], isWeek),
      end: availablePeriodToTag(ytdPeriods[ytdPeriods.length - 1], isWeek),
    };
  }

  return undefined;
};

const resolveComparisonRange = (
  value: string,
  periodSelector?: any,
): PeriodRange | undefined => {
  if (!periodSelector) return undefined;

  const periodOpt = periodSelector.initialSelectedOptions;
  const periodValue = Array.isArray(periodOpt)
    ? periodOpt[0]?.value
    : periodOpt?.value;
  if (typeof periodValue !== 'string') return undefined;

  const availablePeriods = periodSelector.availablePeriods;
  const periodType = periodSelector.periodType;
  let isWeek = periodType === 'W';

  let endYear: number | undefined;
  let endUnit: number | undefined;
  let count: number | undefined;

  const monthCustomMatch = periodValue.match(PERIOD_MONTH_RE);
  const weekCustomMatch = periodValue.match(PERIOD_WEEK_RE);
  const customMatch = monthCustomMatch || weekCustomMatch;

  if (customMatch) {
    const [, y1, u1, y2, u2] = customMatch;
    endYear = +y2;
    endUnit = +u2;
    isWeek = !!weekCustomMatch;
    if (isWeek) {
      const from = moment().isoWeekYear(+y1).isoWeek(+u1).startOf('isoWeek');
      const to = moment().isoWeekYear(+y2).isoWeek(+u2).startOf('isoWeek');
      count = to.diff(from, 'weeks') + 1;
    } else {
      count = (+y2 - +y1) * 12 + (+u2 - +u1) + 1;
    }
  } else {
    const presetCount = isWeek
      ? PRESET_PERIOD_WEEKS[periodValue]
      : PRESET_PERIOD_MONTHS[periodValue];
    if (presetCount != null && availablePeriods?.length) {
      const sorted = [...availablePeriods].sort();
      const endP = sorted[sorted.length - 1];
      if (isWeek) {
        const [yStr, wStr] = endP.split('W');
        endYear = +yStr;
        endUnit = +wStr;
      } else {
        const pm = endP.match(/^(\d{4})[^\d](\d{1,2})$/);
        if (pm) {
          endYear = +pm[1];
          endUnit = +pm[2];
        } else {
          const [yStr, mStr] = endP.split('-');
          endYear = +yStr;
          endUnit = +mStr;
        }
      }
      count = presetCount;
    }
  }

  if (endYear == null || endUnit == null || count == null) return undefined;

  if (value === 'analogous_period_last_year') {
    const endTag = isWeek
      ? `W ${endYear - 1} ${pad2(endUnit)}`
      : `M ${endYear - 1} ${pad2(endUnit)}`;
    const startTag = isWeek
      ? subtractWeeks(endYear - 1, endUnit, count)
      : subtractMonths(endYear - 1, endUnit, count);
    return { start: startTag, end: endTag };
  }

  if (value === 'previous_period') {
    if (isWeek) {
      const endMoment = moment()
        .isoWeekYear(endYear)
        .isoWeek(endUnit)
        .startOf('isoWeek')
        .subtract(count, 'weeks');
      const endTag = `W ${endMoment.isoWeekYear()} ${pad2(endMoment.isoWeek())}`;
      const startTag = subtractWeeks(
        endMoment.isoWeekYear(),
        endMoment.isoWeek(),
        count,
      );
      return { start: startTag, end: endTag };
    }
    const endMoment = moment(`${endYear}-${pad2(endUnit)}-01`).subtract(
      count,
      'months',
    );
    const endTag = `M ${endMoment.year()} ${pad2(endMoment.month() + 1)}`;
    const startTag = subtractMonths(
      endMoment.year(),
      endMoment.month() + 1,
      count,
    );
    return { start: startTag, end: endTag };
  }

  return getCustomPeriodRange(value);
};

const cleanPeriodLabel = (label: string): string =>
  label.replace(/\s+по\s+[WM]\s+\d{4}\s+\d{1,2}.*/i, '').trim();

/**
 * Append human-readable calendar date range to preset / comparison period labels.
 * Used by the native filter dashboard legend.
 */
const formatPeriodWithDates = (
  label: string,
  value: any,
  selectorKey: string,
  allSelectors?: any,
): string => {
  if (typeof value !== 'string') return label;

  const clean = cleanPeriodLabel(label);

  // период сравнения: "по ..." не выводим никогда
  if (selectorKey === 'comparisonPeriod') return clean;

  // период: для кастомного периода не выводим,
  // для пресетов выводим ниже
  const customRange = getCustomPeriodRange(value);
  if (customRange) return clean;

  const selector = allSelectors?.[selectorKey];
  const range = resolvePresetRange(
    value,
    selector?.availablePeriods,
    selector?.periodType,
  );
  if (!range) return clean;
  const rangeStr = formatRange(range.start, range.end);
  return rangeStr ? `${clean} ${rangeStr}` : clean;
};

const NativeFilterViewDiv = styled.div<{
  $fitHeight?: boolean;
  $fontSize: number;
  $lineClamp?: number;
  $maxHeightPx?: number;
}>`
  ${({ $fitHeight, $fontSize, $lineClamp, $maxHeightPx }) => css`
    font-size: ${$fontSize}px;
    line-height: 1.35;
    word-break: break-word;

    ${
      $fitHeight &&
      css`
        height: 100%;
        max-height: ${$maxHeightPx != null ? `${$maxHeightPx}px` : '100%'};
        box-sizing: border-box;
        overflow: hidden;

        ${
        $lineClamp != null
          ? css`
              display: -webkit-box;
              -webkit-box-orient: vertical;
              -webkit-line-clamp: ${$lineClamp};
              text-overflow: ellipsis;
            `
          : null
      }
      `
    }
  `}
`;

// заменяем технический разделитель уровней "|-|" на пробел (полное название)
const stripSeparator = (text?: unknown): string | undefined => {
  if (typeof text !== 'string') return undefined;
  return text.includes('|-|') ? text.split('|-|').join(' ').trim() : text;
};

const getProductTitle = (opt: any): string | undefined => {
  const cleanTitle = stripSeparator(opt?.title);
  if (cleanTitle) return cleanTitle;

  const cleanLabel = stripSeparator(opt?.label);
  if (cleanLabel) {
    if (opt?.value) {
      const tag = String(opt.value);
      if (cleanLabel.endsWith(tag)) {
        const name = cleanLabel.slice(0, -tag.length).trim();
        if (name) return name;
      }
    }
    return cleanLabel;
  }

  return undefined;
};

const getSelectedOptionLabels = (
  selector?: any,
  selectorKey?: string,
  allSelectors?: any,
): string | undefined => {
  if (!selector?.isActive) return undefined;

  const options = selector?.initialSelectedOptions;
  if (!options) return undefined;

  const isProductSelector =
    selectorKey === 'product' || selectorKey === 'productAll';
  const isPeriodSelector =
    selectorKey === 'period' || selectorKey === 'comparisonPeriod';

  const getText = (opt: any): string | undefined =>
    isProductSelector ? getProductTitle(opt) : stripSeparator(opt?.label);

  if (Array.isArray(options)) {
    const labels = options
      .map((opt: any) => {
        const text = getText(opt);
        if (!text) return null;
        return isPeriodSelector
          ? formatPeriodWithDates(text, opt?.value, selectorKey!, allSelectors)
          : text;
      })
      .filter(Boolean);
    return labels.length > 0 ? labels.join(', ') : undefined;
  }

  const label = getText(options);
  if (!label) return undefined;
  return isPeriodSelector
    ? formatPeriodWithDates(label, options?.value, selectorKey!, allSelectors)
    : label;
};

const SelectorLabel = styled.span`
  font-size: 0.9em;
`;

const SelectorName = styled.span`
  font-weight: bold;
  margin-right: 0.5em;
`;

const SelectorList = styled.div`
  & > span:not(:last-child) {
    margin-right: 0.5em;
  }
`;

// сноска к звёздочке, которой помечаются подписи фактов из estimatedFacts
const FactStarNote = styled.span`
  font-size: 0.9em;
`;

const FactStar = styled.span`
  font-weight: bold;
  font-size: 1.1em;
`;

const selectorConfigs: Array<{
  key: keyof RootState['selectors']['selectors'];
  label: string;
}> = [
  { key: 'market', label: 'Рынок:' },
  { key: 'marketAll', label: '100% Рынок:' },
  { key: 'product', label: 'Продукт:' },
  { key: 'productAll', label: '100% Продукт:' },
  { key: 'period', label: 'Период:' },
  { key: 'comparisonPeriod', label: 'Период сравнения:' },
  { key: 'facts', label: 'Факт:' },
];

const SelectedSelectors: React.FC<{
  selectors: RootState['selectors']['selectors'];
  notes?: React.ReactNode;
}> = ({ selectors, notes }) => {
  const selectedLabels: React.ReactNode[] = selectorConfigs
    .map(cfg => {
      const selector = selectors?.[cfg.key];
      // Рынок/Продукт с несколькими выбранными значениями в виджет не выводим
      const selectedOptions = selector?.initialSelectedOptions;
      if (
        (cfg.key === 'market' || cfg.key === 'product') &&
        Array.isArray(selectedOptions) &&
        selectedOptions.length > 1
      ) {
        return null;
      }
      const value = getSelectedOptionLabels(selector, cfg.key, selectors);
      return selector?.showInDashboardLegend && value ? (
        <>
          <SelectorName>{cfg.label}</SelectorName>
          <SelectorLabel>{value}</SelectorLabel>
        </>
      ) : null;
    })
    .filter(Boolean);

  if (!selectedLabels.length) return notes ? <div>{notes}</div> : null;

  return (
    <div>
      <SelectorList>
        {selectedLabels.map((item, idx) => (
          <span key={idx}>{item}</span>
        ))}
        {notes}
      </SelectorList>
    </div>
  );
};

const NativeFiltersList: React.FC<{ nativeFilters: any; dataMask: any }> = ({
  nativeFilters,
  dataMask,
}) => {
  const [listFilters, setFilters] = useState<React.JSX.Element[]>([]);

  useEffect(() => {
    const filters: FilterProps[] = [];
    Object.keys(nativeFilters?.filters || {}).forEach(value => {
      filters.push({
        id: value,
        name: nativeFilters?.filters[value].name,
        label:
          // "|-|" встречается только в иерархических label (продукт),
          // для остальных фильтров stripSeparator — no-op
          nativeFilters?.filters[value]?.filterType !== 'filter_time'
            ? stripSeparator(dataMask[value]?.filterState?.label)
            : dataMask[value]?.filterState?.value,
        type: nativeFilters?.filters[value].filterType,
        first: true,
        show: nativeFilters?.filters[value]?.showViewFilterControl,
      });
    });

    const listFilter = filters
      .filter(filter => filter?.label && filter?.show)
      .map(filter => (
        <Filter
          id={filter.id}
          name={filter.name}
          key={filter.id}
          label={filter.label}
          type={filter.type}
          first={filter.first}
        />
      ));

    setFilters(listFilter);
  }, [dataMask, nativeFilters]);

  if (!listFilters.length) return null;
  return (
    <div>
      <div>{listFilters}</div>
    </div>
  );
};

// узкая сноска не должна давать подсказку в пару слов на строку
const FOOTNOTE_TOOLTIP_MIN_WIDTH_PX = 320;

type NativeFilterViewProps = {
  dashboardData: any;
  heightPx?: number;
  isPercentHeight?: boolean;
};

const NativeFilterView = ({
  dashboardData,
  heightPx,
  isPercentHeight = false,
}: NativeFilterViewProps) => {
  const selectors = useSelector(
    (state: RootState) => state.selectors.selectors,
  );
  const charts = useSelector((state: RootState) => state.charts);
  const editMode = useSelector(
    (state: RootState) => state.dashboardState.editMode,
  );
  const theme = useTheme();
  const { factFilters, periodNameMapping } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const { nativeFilters, dataMask } = dashboardData;
  const containerRef = useRef<HTMLDivElement>(null);
  const [tooltipBox, setTooltipBox] = useState<{
    width: number;
    maxHeight: number;
  }>();
  const [tooltipVisible, setTooltipVisible] = useState(false);

  const factFilterText = useMemo(
    () => buildFactFilterText({ factFilters, periodNameMapping, selectors }),
    [factFilters, periodNameMapping, selectors],
  );

  const contentKey = useMemo(
    () =>
      JSON.stringify({
        dataMask,
        filters: nativeFilters?.filters,
        selectors,
        heightPx,
        factFilterText,
      }),
    [dataMask, nativeFilters?.filters, selectors, heightPx, factFilterText],
  );

  const fit = useFootnoteFontFit(
    containerRef,
    contentKey,
    Boolean(isPercentHeight && heightPx && heightPx > 0),
    heightPx,
  );

  // сноска нужна, только если хоть один чарт дашборда вернул непустой estimatedFacts
  const hasStarredFacts = Object.values(charts || {}).some((chart: any) => {
    const responses = chart?.queriesResponse;
    return (
      Array.isArray(responses) &&
      responses.some((result: any) => result?.estimatedFacts?.length)
    );
  });

  const notes =
    hasStarredFacts || factFilterText ? (
      <>
        {hasStarredFacts && (
          <FactStarNote>
            <FactStar>*</FactStar>
            {t('This fact is calculated as an estimate')}
          </FactStarNote>
        )}
        {factFilterText && (
          <span>
            <SelectorName>Фильтр продуктов:</SelectorName>
            <SelectorLabel>{factFilterText}</SelectorLabel>
          </span>
        )}
      </>
    ) : undefined;

  // полный текст в подсказке нужен, только если на минимальном шрифте текст обрезан
  const showTooltip =
    !editMode &&
    Boolean(
      isPercentHeight && heightPx && heightPx > 0 && fit.lineClamp != null,
    );

  // antd не сбрасывает свою видимость при пустом title: без сброса подсказка открылась бы сама
  useEffect(() => {
    if (!showTooltip) setTooltipVisible(false);
  }, [showTooltip]);

  // размер считается до показа: по ширине сноски, но читаемый, и по высоте не больше места в окне
  const handleTooltipVisibleChange = (visible: boolean) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (visible && rect) {
      setTooltipBox({
        width: Math.min(
          Math.max(rect.width, FOOTNOTE_TOOLTIP_MIN_WIDTH_PX),
          window.innerWidth - 4 * theme.gridUnit,
        ),
        maxHeight:
          Math.max(rect.top, window.innerHeight - rect.bottom) -
          6 * theme.gridUnit,
      });
    }
    setTooltipVisible(visible);
  };

  // forceRender есть у rc-trigger, но не в типах antd 4.10.3
  const tooltipPreRender = { forceRender: showTooltip };

  const footnote = (
    <NativeFilterViewDiv
      ref={containerRef}
      $fitHeight={Boolean(isPercentHeight && heightPx && heightPx > 0)}
      $fontSize={fit.fontSize || NATIVE_FILTER_VIEW_FONT_MAX}
      $lineClamp={fit.lineClamp}
      $maxHeightPx={fit.maxHeightPx}
      data-test="native-filter-view"
    >
      <NativeFiltersList nativeFilters={nativeFilters} dataMask={dataMask} />
      <SelectedSelectors selectors={selectors} notes={notes} />
    </NativeFilterViewDiv>
  );

  return (
    <Tooltip
      title={
        showTooltip ? (
          <>
            <NativeFiltersList
              nativeFilters={nativeFilters}
              dataMask={dataMask}
            />
            <SelectedSelectors selectors={selectors} notes={notes} />
          </>
        ) : undefined
      }
      visible={showTooltip && tooltipVisible}
      onVisibleChange={handleTooltipVisibleChange}
      // содержимое монтируется заранее: дорисовка фильтра времени после показа сбивает стрелку
      {...tooltipPreRender}
      // глобальный .ant-tooltip-open { display: inline-block } сломал бы обрезку сноски
      openClassName="native-filter-view-tooltip-open"
      overlayStyle={{
        fontSize: theme.typography.sizes.s,
        lineHeight: '1.6',
        width: tooltipBox?.width,
        maxWidth: 'none',
      }}
      // вместо обрезки на 40 строк общей подсказки: прокрутка внутри
      overlayInnerStyle={{
        maxHeight: tooltipBox?.maxHeight,
        overflowY: 'auto',
      }}
    >
      {footnote}
    </Tooltip>
  );
};

export default NativeFilterView;
