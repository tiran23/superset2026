import React, { useState, useRef, useLayoutEffect } from 'react';

const LEGEND_LABEL_SEPARATOR = '|<--|';
// Right-side reserve for pagination controls in top/bottom mode.
const PAGINATION_RIGHT_RESERVE = 72;
// Bottom reserve for pagination controls in left/right mode.
const PAGINATION_BOTTOM_RESERVE = 24;
// Gap between the chart canvas and a left/right legend
const CHART_GAP = 8;

function getDisplayLabel(name: string): string {
  const idx = name.indexOf(LEGEND_LABEL_SEPARATOR);
  const displayPart = idx >= 0 ? name.slice(0, idx) : name;
  // |-| replace with space for display.
  return displayPart.split('|-|').join(' ');
}

/**
 * Group items into pages by their measured extents (px coordinates along the
 * paging axis).  Returns page boundaries [0, …, n]; page k = [b[k], b[k+1]).
 * An item taller than pageSize gets a page of its own.
 *
 * fillFromEnd packs pages starting from the last item, so the first page
 * holds the remainder (≤ items than the rest).  Used when the legend order is
 * reversed: pages then mirror the unreversed page contents.
 */
export function computePageBoundaries(
  extents: Array<{ start: number; end: number }>,
  pageSize: number,
  fillFromEnd = false,
): number[] {
  const n = extents.length;
  if (n === 0) return [0];
  if (!fillFromEnd) {
    const boundaries = [0];
    let start = 0;
    while (start < n) {
      let end = start + 1;
      while (end < n && extents[end].end - extents[start].start <= pageSize) {
        end += 1;
      }
      boundaries.push(end);
      start = end;
    }
    return boundaries;
  }
  const reversed = [n];
  let end = n;
  while (end > 0) {
    let start = end - 1;
    while (
      start > 0 &&
      extents[end - 1].end - extents[start - 1].start <= pageSize
    ) {
      start -= 1;
    }
    reversed.push(start);
    end = start;
  }
  return reversed.reverse();
}

export type CustomLegendItem = {
  name: string;
  /** Pre-formatted display label (e.g. with lastN applied). Falls back to getDisplayLabel(name). */
  label?: string;
  color: string;
  /** Transparent bar with a stroke: draw the swatch as an outline. */
  outline?: boolean;
  /** Stroke used when the swatch has a fill, for example a period marker. */
  border?: string;
  /** Comparison-period hatch drawn over the swatch. */
  hatch?: {
    angle: number;
    dash: number;
    gap: number;
    color: string;
  } | null;
  selected: boolean;
};

export type CustomLegendProps = {
  items: CustomLegendItem[];
  /** Top/bottom: exact pixel height the legend occupies (= chartHeight × legendMaxHeight%). */
  maxHeight?: number;
  /** Left/right: exact pixel width the legend occupies (= chartWidth × legendMaxWidth%). */
  maxWidth?: number;
  /** Left/right: chart pixel height — the pagination page size. */
  height?: number;
  /** Initial (maximum) font size. Will be shrunk toward minFontSize if needed. */
  fontSize: number;
  minFontSize: number;
  orientation: 'top' | 'bottom' | 'left' | 'right';
  /** Chart pixel width — changing this triggers re-measurement. */
  width: number;
  reserved?: boolean;
  /** Left/right: pack pages from the last item so page 1 holds the remainder. */
  fillFromEnd?: boolean;
  onToggle: (name: string) => void;
  onHighlight: (name: string) => void;
  onDownplay: (name: string) => void;
};

export default function CustomLegend({
  items,
  maxHeight = 0,
  maxWidth = 0,
  height = 0,
  fontSize,
  minFontSize,
  orientation,
  width,
  reserved = false,
  fillFromEnd = false,
  onToggle,
  onHighlight,
  onDownplay,
}: CustomLegendProps) {
  const isVertical = orientation === 'left' || orientation === 'right';
  const [pageBoundaries, setPageBoundaries] = useState<number[]>([
    0,
    items.length,
  ]);
  const [currentPage, setCurrentPage] = useState(0);
  // activeFontSize starts at fontSize and shrinks toward minFontSize as needed.
  // The parent passes key={legendKey:fontSize:minFontSize} so this component
  // remounts (resetting all state) whenever series or font-size settings change.
  const [activeFontSize, setActiveFontSize] = useState(fontSize);
  // Vertical mode: labels wrap at word boundaries by default; when the longest
  // word still overflows at minFontSize, switch to single-line truncation.
  const [truncateLabels, setTruncateLabels] = useState(false);
  const measureRef = useRef<HTMLDivElement>(null);
  // fillFromEnd legends open on the last page (it holds the end of the
  // reversed list = the start of the original series order). The jump is
  // applied once per series list, so later re-measures (resize, font shrink)
  // don't get the user away from a page they navigated to.
  const initialPageAppliedRef = useRef(false);

  // A stable string key derived from label content — changes when lastN
  // switches between short/full names so the layout effect re-measures.
  const labelsKey = items.map(i => i.label ?? i.name).join('\x00');
  // Reset font size and page when label content changes (during-render pattern:
  // React immediately re-renders without painting, avoiding a visible flash).
  const prevLabelsKeyRef = useRef(labelsKey);
  if (prevLabelsKeyRef.current !== labelsKey) {
    prevLabelsKeyRef.current = labelsKey;
    setActiveFontSize(fontSize);
    setTruncateLabels(false);
    setCurrentPage(0);
    initialPageAppliedRef.current = false;
  }

  useLayoutEffect(() => {
    const measureEl = measureRef.current;
    if (!measureEl) return;

    if (items.length === 0) {
      setPageBoundaries([0]);
      setCurrentPage(0);
      return;
    }

    const itemEls = Array.from(measureEl.children) as HTMLElement[];
    // Guard against a render cycle where DOM hasn't caught up yet.
    if (itemEls.length !== items.length) return;

    if (isVertical) {
      // Font shrink is width-driven: labels wrap at word boundaries;
      // while the longest word overflows the text column, shrink the font toward minFontSize;
      // at minFontSize fall back to single-line truncation (+ title tooltip).
      if (!truncateLabels) {
        const overflows = itemEls.some(el => {
          const textEl = el.lastElementChild as HTMLElement | null;
          return !!textEl && textEl.scrollWidth > textEl.clientWidth + 1;
        });
        if (overflows) {
          if (activeFontSize > minFontSize) {
            setActiveFontSize(f => f - 1);
          } else {
            setTruncateLabels(true);
          }
          return;
        }
      }

      const containerTop = measureEl.getBoundingClientRect().top;
      const extents = itemEls.map(el => {
        const rect = el.getBoundingClientRect();
        return {
          start: rect.top - containerTop,
          end: rect.bottom - containerTop,
        };
      });
      // Only reserve pager space when a single page is not enough.
      let boundaries = computePageBoundaries(extents, height);
      if (boundaries.length > 2) {
        boundaries = computePageBoundaries(
          extents,
          Math.max(0, height - PAGINATION_BOTTOM_RESERVE),
          fillFromEnd,
        );
      }
      setPageBoundaries(boundaries);
      const lastPage = Math.max(0, boundaries.length - 2);
      if (fillFromEnd && !initialPageAppliedRef.current) {
        setCurrentPage(lastPage);
      } else {
        setCurrentPage(prev => Math.min(prev, lastPage));
      }
      initialPageAppliedRef.current = true;
      return;
    }

    const containerTop = measureEl.getBoundingClientRect().top;

    // Group item indices into rows by their top coordinate (±1 px tolerance).
    const rows: number[][] = [];
    itemEls.forEach((el, idx) => {
      const itemTop = Math.round(el.getBoundingClientRect().top - containerTop);
      const lastRow = rows[rows.length - 1];
      if (!lastRow) {
        rows.push([idx]);
      } else {
        const lastRowTop = Math.round(
          itemEls[lastRow[0]].getBoundingClientRect().top - containerTop,
        );
        if (Math.abs(itemTop - lastRowTop) <= 1) {
          lastRow.push(idx);
        } else {
          rows.push([idx]);
        }
      }
    });

    if (rows.length === 0) return;

    // Greedily group rows into pages, each page ≤ maxHeight tall.
    const boundaries: number[] = [0];
    let rowStart = 0;
    while (rowStart < rows.length) {
      let rowEnd = rowStart + 1;
      while (rowEnd < rows.length) {
        const firstEl = itemEls[rows[rowStart][0]];
        const lastEl = itemEls[rows[rowEnd][rows[rowEnd].length - 1]];
        const pageHeight =
          lastEl.getBoundingClientRect().bottom -
          firstEl.getBoundingClientRect().top;
        if (pageHeight > maxHeight) break;
        rowEnd += 1;
      }
      const lastIdxOnPage = rows[rowEnd - 1][rows[rowEnd - 1].length - 1];
      boundaries.push(lastIdxOnPage + 1);
      rowStart = rowEnd;
    }

    // If items don't fit on one page and font can still shrink, try smaller.
    // Because this runs in useLayoutEffect, all trials complete before any paint.
    const needsPagination = boundaries.length > 2;
    if (needsPagination && activeFontSize > minFontSize) {
      setActiveFontSize(f => f - 1);
      return;
    }

    setPageBoundaries(boundaries);
    setCurrentPage(prev => Math.min(prev, Math.max(0, boundaries.length - 2)));
  }, [
    items.length,
    labelsKey,
    maxHeight,
    maxWidth,
    height,
    width,
    activeFontSize,
    minFontSize,
    isVertical,
    truncateLabels,
    fillFromEnd,
  ]);

  const totalPages = Math.max(1, pageBoundaries.length - 1);
  const safePage = Math.min(currentPage, totalPages - 1);
  const pageStart = pageBoundaries[safePage] ?? 0;
  const pageEnd = pageBoundaries[safePage + 1] ?? items.length;
  const pageItems = items.slice(pageStart, pageEnd);
  const hasPagination = totalPages > 1;

  const swatchSize = Math.max(8, activeFontSize - 2);

  const itemStyle: React.CSSProperties = isVertical
    ? {
        display: 'flex',
        alignItems: 'center',
        cursor: 'pointer',
        marginBottom: 6,
        userSelect: 'none',
      }
    : {
        display: 'inline-flex',
        alignItems: 'center',
        cursor: 'pointer',
        marginRight: 8,
        marginBottom: 4,
        userSelect: 'none',
        lineHeight: 1,
      };

  const textStyle: React.CSSProperties = isVertical
    ? {
        fontSize: activeFontSize,
        lineHeight: 1.2,
        flex: 1,
        minWidth: 0,
        overflow: 'hidden',
        ...(truncateLabels
          ? { whiteSpace: 'nowrap' as const, textOverflow: 'ellipsis' }
          : { whiteSpace: 'normal' as const, overflowWrap: 'normal' as const }),
      }
    : { fontSize: activeFontSize };

  const swatch = (item: CustomLegendItem): React.CSSProperties => ({
    width: swatchSize * (isVertical ? 2.1 : 1.8),
    height: swatchSize * (isVertical ? 1.3 : 1.1),
    borderRadius: '20%',
    backgroundColor: item.outline ? 'transparent' : item.color,
    border:
      item.outline || item.border
        ? `1px solid ${item.outline ? item.color : item.border}`
        : undefined,
    backgroundImage: item.hatch
      ? `repeating-linear-gradient(${item.hatch.angle}deg, ${
          item.hatch.color
        } 0 ${item.hatch.dash}px, transparent ${item.hatch.dash}px ${
          item.hatch.dash + item.hatch.gap
        }px)`
      : undefined,
    boxSizing: 'border-box',
    display: 'inline-block',
    marginRight: 4,
    marginBottom: 1,
    flexShrink: 0,
  });

  // Side padding facing the chart canvas
  const chartGapStyle: React.CSSProperties = isVertical
    ? orientation === 'right'
      ? { paddingLeft: CHART_GAP }
      : { paddingRight: CHART_GAP }
    : {};

  const pagerStyle: React.CSSProperties = isVertical
    ? {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 2,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        userSelect: 'none',
      }
    : {
        position: 'absolute',
        right: 0,
        top: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        userSelect: 'none',
      };

  const renderItem = (item: CustomLegendItem, interactive: boolean) => (
    <span
      key={item.name}
      {...(interactive
        ? {
            role: 'button',
            tabIndex: 0,
            title: truncateLabels
              ? item.label ?? getDisplayLabel(item.name)
              : undefined,
            onClick: () => onToggle(item.name),
            onMouseEnter: () => onHighlight(item.name),
            onMouseLeave: () => onDownplay(item.name),
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onToggle(item.name);
              }
            },
          }
        : {})}
      style={{
        ...itemStyle,
        ...(interactive ? { opacity: item.selected ? 1 : 0.4 } : {}),
      }}
    >
      <span style={swatch(item)} />
      <span style={textStyle}>{item.label ?? getDisplayLabel(item.name)}</span>
    </span>
  );

  return (
    <div
      aria-hidden={reserved ? 'true' : undefined}
      style={{
        position: 'relative',
        ...(isVertical
          ? { width: maxWidth, height: '100%' }
          : { width: '100%', height: maxHeight }),
        boxSizing: 'border-box',
        overflow: 'hidden',
        flexShrink: 0,
        ...(reserved
          ? { visibility: 'hidden', opacity: 0, pointerEvents: 'none' }
          : null),
      }}
    >
      {/*
       * Hidden measurement div — all items at activeFontSize. Top/bottom: flex
       * rows padded right for pagination controls; left/right: a column whose
       * text spans wrap within the fixed legend width. useLayoutEffect reads
       * getBoundingClientRect() to find row/item boundaries, then decides
       * whether to shrink the font, truncate, or paginate.
       */}
      <div
        ref={measureRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          visibility: 'hidden',
          pointerEvents: 'none',
          width: '100%',
          boxSizing: 'border-box',
          ...(isVertical
            ? chartGapStyle
            : {
                display: 'flex',
                flexWrap: 'wrap',
                paddingRight: PAGINATION_RIGHT_RESERVE,
              }),
        }}
      >
        {items.map(item => renderItem(item, false))}
      </div>

      {/* Visible items for the current page */}
      <div
        style={{
          boxSizing: 'border-box',
          width: '100%',
          ...(isVertical
            ? {
                ...chartGapStyle,
                paddingBottom: hasPagination ? PAGINATION_BOTTOM_RESERVE : 0,
              }
            : {
                display: 'flex',
                flexWrap: 'wrap',
                paddingRight: hasPagination ? PAGINATION_RIGHT_RESERVE : 0,
              }),
        }}
      >
        {pageItems.map(item => renderItem(item, true))}
      </div>

      {/* Pagination controls — top-right (top/bottom) or bottom-center (left/right) */}
      {hasPagination && !reserved && (
        <div style={pagerStyle}>
          <span
            style={{
              cursor: safePage > 0 ? 'pointer' : 'default',
              color: safePage > 0 ? '#333' : '#ccc',
              fontWeight: 'bold',
              fontSize: activeFontSize + 4,
              lineHeight: 1,
            }}
            onClick={() => safePage > 0 && setCurrentPage(p => p - 1)}
          >
            ‹
          </span>
          <span
            style={{ fontSize: activeFontSize, color: '#666', lineHeight: 1 }}
          >
            {safePage + 1}/{totalPages}
          </span>
          <span
            style={{
              cursor: safePage < totalPages - 1 ? 'pointer' : 'default',
              color: safePage < totalPages - 1 ? '#333' : '#ccc',
              fontWeight: 'bold',
              fontSize: activeFontSize + 4,
              lineHeight: 1,
            }}
            onClick={() =>
              safePage < totalPages - 1 && setCurrentPage(p => p + 1)
            }
          >
            ›
          </span>
        </div>
      )}
    </div>
  );
}
