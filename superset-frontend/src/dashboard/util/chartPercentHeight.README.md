# Chart / NativeFilter percent height

Высота чартов (и NativeFilterView) на дашборде может задаваться не только в grid-units (px), но и в **процентах видимой области дашборда** (viewport). Цель — стабильно заполнять один экран без ручного подгона px под разные мониторы.

Конфиг хранится в layout meta компонента (`position_json` / undoable layout): `heightMode`, `heightPercent`. Grid-высота `meta.height` остаётся для px-режима и как seed при переключении в `%`.

---

## Как пользоваться

1. Режим редактирования дашборда → навести на чарт.
2. В панели **HEIGHT** выбрать `%` или `px (grid)`.
3. В `%` задать число (например `25`, `50`, `100`). Badge показывает и `N%`, и рассчитанные px.
4. Сохранить дашборд — meta уходит в layout вместе с остальными позициями.

То же для **NativeFilterView** (сноска/легенда селекторов): `%` = доля viewport + авто-уменьшение шрифта / ellipsis; `px` = высота по контенту (min 48px).

---

## Что считается «viewport»

Источник: `useDashboardViewportHeight` → `measureViewportHeight()`.

```
viewportHeight = floor(window.innerHeight − top)
```

где `top` — верх якоря области чартов:

1. `.grid-container` (предпочтительно)
2. иначе `.dashboard-content`
3. иначе обёртка `.dashboard` / `[data-test="dashboard-content-wrapper"]`
4. если якоря нет → fallback на весь `window.innerHeight` (завышает высоту)

Дополнительно: если внутри грида есть вкладки дашборда, `top` поднимается до низа `.ant-tabs-nav`.

**Важно для prod/VM:** некоторые сборки **вырезают `data-test`**. Нельзя опираться только на `[data-test="dashboard-content-wrapper"]` — поэтому якорь ищется по классам `.grid-container` / `.dashboard-content`. Хуки также:

- слушают `resize` окна;
- `ResizeObserver` на header / content / grid / tab-nav;
- краткий `MutationObserver`, пока грид не появился в DOM (поздний mount на медленных машинах).

### Быстрая диагностика в Console

```js
(() => {
  const grid = document.querySelector('.grid-container');
  const content = document.querySelector('.dashboard-content');
  const wrapper = document.querySelector(
    '[data-test="dashboard-content-wrapper"]',
  );
  const top = (grid ?? content)?.getBoundingClientRect().top ?? 0;
  console.table({
    hasDataTestWrapper: !!wrapper,
    hasGrid: !!grid,
    hasContent: !!content,
    innerHeight: window.innerHeight,
    gridTop: grid?.getBoundingClientRect().top,
    computedViewport: Math.max(Math.floor(window.innerHeight - top), 0),
  });
})();
```

Если `hasDataTestWrapper === false`, но `hasGrid === true`, а `computedViewport === innerHeight` — старая сборка без class-fallback (нужен актуальный `useDashboardViewportHeight`).

---

## Алгоритм раскладки (%-стек)

Вертикальные родители (`DashboardGrid`, `Column`) оборачивают детей в `PercentHeightStack`.

1. **Участие в стеке** — `getStackChildFlexGrow`:
   - CHART в `%` → его `heightPercent`;
   - ROW → max `heightPercent` среди прямых chart-детей (для членства в стеке / подсчёта gaps);
   - иначе `0` (NativeFilterView в px, markdown, …) — остаются вне %-сегмента (`partitionPercentStackChildren`).
2. **Высота слота** — `getStackChildHeightPx` (не путать с flex-grow):
   - CHART в `%` → `heightPercent` от `(viewport − chrome − gaps)`;
   - ROW → **max** реальных высот детей (`%` или `meta.height × 8` для px), чтобы высокий px-сосед раздвинул ряд, а не перекрыл нижний.
3. **Собственная высота чарта** — в `ChartHolder` считается из **своего** `heightPercent`, не из высоты слота ряда. Соседи в одном ряду могут быть 25% и 50% независимо.
4. CSS ряда внутри стека: `align-items: flex-start`, без принудительного `height: 100%` у siblings — иначе все растягивались бы до max.

Формула px для одного %-элемента (`getPercentStackItemHeightPx`):

```
available = viewportHeight − CHART_VIEW_GAP_SIZE − (unitCount − 1) × gap
heightPx  = floor(available × heightPercent / 100)
```

`unitCount` = число вертикальных %-участников у stacking parent (COLUMN или GRID/TAB).

---

## Режимы высоты (meta)

| Поле            | Значения                        | Смысл                                     |
| --------------- | ------------------------------- | ----------------------------------------- |
| `heightMode`    | `'grid'` (default), `'percent'` | Режим                                     |
| `heightPercent` | number ≥ 1                      | Доля viewport при `percent`               |
| `height`        | grid units                      | Px-режим: `height × GRID_BASE_UNIT` (8px) |

Константы: `CHART_HEIGHT_MODE_*`, `CHART_HEIGHT_PERCENT_DEFAULT` (50), `CHART_VIEW_GAP_SIZE` в `util/constants.ts`.

---

## NativeFilterView (сноска)

При `heightMode === 'percent'`:

1. Слот фиксируется как у чартов.
2. `useFootnoteFontFit` уменьшает шрифт `14 → 8`.
3. Если всё ещё не влезает — `-webkit-line-clamp` + ellipsis.
4. `maxHeightPx = ceil(lineClamp × lineHeight)` (cap ≤ slot), чтобы:
   - не торчала половина следующей строки;
   - троеточие было на **последней** видимой строке (не на предпоследней из‑за `floor`).

В px-режиме блок растёт по контенту (`NATIVE_FILTER_VIEW_MIN_HEIGHT_PX = 48`).

---

## Структура файлов

### Ядро расчёта

| Файл                                 | Зачем                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| `util/getChartPercentHeight.ts`      | `isPercentHeightMode`, flex-grow / slot px, partition стека, стили сегментов |
| `util/getChartPercentHeight.test.ts` | Юнит-тесты (в т.ч. ряд с разными % / px)                                     |
| `util/useDashboardViewportHeight.ts` | Измерение viewport; class-якоря; observers                                   |
| `util/constants.ts`                  | Режимы, gap, лимиты шрифта NativeFilterView                                  |
| `util/chartPercentHeight.README.md`  | Эта инструкция                                                               |

### Раскладка / UI

| Файл                                               | Зачем                                                  |
| -------------------------------------------------- | ------------------------------------------------------ |
| `components/gridComponents/PercentHeightStack.tsx` | Вертикальный стек слотов; CSS fill vs row flex-start   |
| `components/DashboardGrid.jsx`                     | Grid → `PercentHeightStack` + droptargets              |
| `components/gridComponents/Column.jsx`             | Column → тот же стек                                   |
| `components/gridComponents/ChartHolder.tsx`        | Своя высота из %; `ChartHeightModeControls`; Resizable |
| `components/gridComponents/DynamicComponent.tsx`   | NativeFilterView: % / content-sized px                 |
| `components/menu/ChartHeightModeControls.tsx`      | Селектор режима + input %                              |
| `components/resizable/ResizableContainer.jsx`      | `height: 'auto'` вне fixed size (переход % → px)       |
| `components/dnd/DragDroppable.jsx`                 | Класс content-sized для NativeFilterView в px          |

### NativeFilterView

| Файл                                                                 | Зачем                          |
| -------------------------------------------------------------------- | ------------------------------ |
| `visualizations/.../NativeFilterView/NativeFilterView.tsx`           | Рендер + пропсы fit            |
| `visualizations/.../NativeFilterView/useFootnoteFontFit.ts`          | Шрифт + line-clamp + maxHeight |
| `visualizations/.../NativeFilterView/NativeFilterViewHeight.test.ts` | Константы / % формула          |

### Типы

| Файл                  | Зачем                                   |
| --------------------- | --------------------------------------- |
| `dashboard/types.ts`  | `meta.heightMode`, `meta.heightPercent` |
| `util/propShapes.jsx` | PropTypes для layout items              |

---

## Поток данных (кратко)

```
layout meta (heightMode / heightPercent)
        │
        ▼
useDashboardViewportHeight()  ──►  viewport px
        │
        ▼
PercentHeightStack
  partition → %-segment | other
  getStackChildHeightPx → slot style
        │
        ▼
ChartHolder / DynamicComponent
  own % → containerHeight / chartHeight
  (ряд: siblings независимо; слот = max)
```

---

## Известные нюансы / грабли

1. **Ряд с разными %** — слот = max, каждый чарт рисуется в свой % (`flex-start`). Нельзя мерить высоту чарта как `100%` слота ряда.
2. **Px выше %-соседей в том же ряду** — слот растёт до max(px, %); иначе overflow на следующий ряд.
3. **Viewport без якоря** — высота = `innerHeight`, чарты «больше экрана». См. диагностику выше.
4. **Не мерить viewport через `clientHeight` контента** — петля ResizeObserver (контент растёт → viewport растёт → …). Только `innerHeight − top`.
5. **Edit vs view** — контролы и resize в edit; формула % одинаковая. В edit у grid остаются droptargets по краям.
6. **Сумма % > 100** — допускается: стек просто выше одного экрана (скролл).

---

## Тесты

```bash
cd superset-4.0.2/superset-frontend
./node_modules/.bin/jest src/dashboard/util/getChartPercentHeight.test.ts --no-coverage
./node_modules/.bin/jest src/visualizations/dashboardComponents/NativeFilterView/NativeFilterViewHeight.test.ts --no-coverage
```
