import React, { useState, useRef, useLayoutEffect } from 'react';

const LEGEND_LABEL_SEPARATOR = '|<--|';
// Right-side reserve for pagination controls (‹ N/M ›).
const PAGINATION_RIGHT_RESERVE = 72;

function getDisplayLabel(name: string): string {
  const idx = name.indexOf(LEGEND_LABEL_SEPARATOR);
  const displayPart = idx >= 0 ? name.slice(0, idx) : name;
  // |-| replace with space for display.
  return displayPart.split('|-|').join(' ');
}

export type CustomLegendItem = {
  name: string;
  color: string;
  selected: boolean;
};

export type CustomLegendProps = {
  items: CustomLegendItem[];
  /** Exact pixel height the legend occupies (= chartHeight × legendMaxHeight%). */
  maxHeight: number;
  /** Initial (maximum) font size. Will be shrunk toward minFontSize if needed. */
  fontSize: number;
  minFontSize: number;
  orientation: 'top' | 'bottom';
  /** Chart pixel width — changing this triggers re-measurement. */
  width: number;
  onToggle: (name: string) => void;
  onHighlight: (name: string) => void;
  onDownplay: (name: string) => void;
};

export default function CustomLegend({
  items,
  maxHeight,
  fontSize,
  minFontSize,
  width,
  onToggle,
  onHighlight,
  onDownplay,
}: CustomLegendProps) {
  const [pageBoundaries, setPageBoundaries] = useState<number[]>([
    0,
    items.length,
  ]);
  const [currentPage, setCurrentPage] = useState(0);
  // activeFontSize starts at fontSize and shrinks toward minFontSize as needed.
  // The parent passes key={legendKey:fontSize:minFontSize} so this component
  // remounts (resetting all state) whenever series or font-size settings change.
  const [activeFontSize, setActiveFontSize] = useState(fontSize);
  const measureRef = useRef<HTMLDivElement>(null);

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
  }, [items.length, maxHeight, width, activeFontSize, minFontSize]);

  const totalPages = Math.max(1, pageBoundaries.length - 1);
  const safePage = Math.min(currentPage, totalPages - 1);
  const pageStart = pageBoundaries[safePage] ?? 0;
  const pageEnd = pageBoundaries[safePage + 1] ?? items.length;
  const pageItems = items.slice(pageStart, pageEnd);
  const hasPagination = totalPages > 1;

  const swatchSize = Math.max(8, activeFontSize - 2);

  const itemStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    cursor: 'pointer',
    marginRight: 8,
    marginBottom: 4,
    userSelect: 'none',
    lineHeight: 1,
  };

  const swatch = (color: string): React.CSSProperties => ({
    width: swatchSize * 1.8,
    height: swatchSize * 1.1,
    borderRadius: '20%',
    background: color,
    display: 'inline-block',
    marginRight: 4,
    flexShrink: 0,
  });

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: maxHeight,
        boxSizing: 'border-box',
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {/*
       * Hidden measurement div — all items at activeFontSize, padded right for
       * pagination controls. The browser's flex layout packs items into rows;
       * useLayoutEffect reads getBoundingClientRect() to find row boundaries,
       * then decides whether to shrink the font or paginate.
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
          display: 'flex',
          flexWrap: 'wrap',
          width: '100%',
          boxSizing: 'border-box',
          paddingRight: PAGINATION_RIGHT_RESERVE,
        }}
      >
        {items.map(item => (
          <span key={item.name} style={itemStyle}>
            <span style={swatch(item.color)} />
            <span style={{ fontSize: activeFontSize }}>
              {getDisplayLabel(item.name)}
            </span>
          </span>
        ))}
      </div>

      {/* Visible items for the current page */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          boxSizing: 'border-box',
          width: '100%',
          paddingRight: hasPagination ? PAGINATION_RIGHT_RESERVE : 0,
        }}
      >
        {pageItems.map(item => (
          <span
            key={item.name}
            role="button"
            tabIndex={0}
            style={{ ...itemStyle, opacity: item.selected ? 1 : 0.4 }}
            onClick={() => onToggle(item.name)}
            onMouseEnter={() => onHighlight(item.name)}
            onMouseLeave={() => onDownplay(item.name)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onToggle(item.name);
              }
            }}
          >
            <span style={swatch(item.color)} />
            <span style={{ fontSize: activeFontSize }}>
              {getDisplayLabel(item.name)}
            </span>
          </span>
        ))}
      </div>

      {/* Pagination controls — absolutely positioned at the top-right */}
      {hasPagination && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 2,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            userSelect: 'none',
          }}
        >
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
