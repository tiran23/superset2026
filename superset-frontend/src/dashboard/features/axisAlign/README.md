# Axis Align (выравнивание осей на дашборде)

Фича синхронизирует визуальную базу X-оси у группы чартов: подписи X, `grid.top`/`grid.bottom`, легенду сверху/снизу, header/subheader и нулевую линию value-оси. Ширина чарта (легенда left/right, `grid.left`/`grid.right`) не трогается.

Конфиг хранится в metadata дашборда (`selector_configuration`, type `axis_align`). Runtime — в Redux `customizeOptions`, не в `factsSlice`.

---

## Как пользоваться

1. Открыть настройки селекторов дашборда.
2. В блоке axis align создать группу и выбрать slice id чартов.
3. Сохранить дашборд — группы пишутся в metadata и подхватываются при загрузке.

Поддерживаемые viz (v1): `echarts_timeseries*`, `mixed_timeseries`, `bar-custom-stack`, `bubble-custom`, `echarts_timeseries_bar_multiple`. Горизонтальные ориентации пропускаются.

---

## Жизненный цикл runtime

```
idle → collecting → ready
                 ↘ fallback (таймаут / ошибки)
```

1. **collecting** — чарты группы показывают overlay; каждый после `transformProps` + `applyCustomSettings` репортит метрики из финальных `echartOptions`.
2. **ready** — считается worst-case `SharedAxisSettings`, на formData накладываются overrides. Компонент Echart измеряет нижний отступ по `grid.coordinateSystem.getRect()`, сообщает его через `reportAxisAlignLayout` и дополняет `grid.bottom` до максимума группы. Каждый пересчёт начинается с исходных options, поэтому поправка не накапливается. Изменение размера canvas повторяет измерение.
3. **fallback** — синхронизация отключается, чарты рисуются как обычно (таймаут 5с).

---

## Что синхронизируется

| Область | Как |
| --- | --- |
| X label rotate / fontSize / margin / truncate | max rotate, min fontSize, общие truncate-настройки |
| `grid.top` / `grid.bottom` | max `grid.top`; нижний отступ измеряется по готовой области построения ECharts после общих настроек. `containLabel` и локальные отступы Y сохраняются; поправка `grid.bottom` применяется в Echart после `setOption` |
| Header / subheader rows | max `headerRowLimit` / `subheaderRowLimit` (учитывается и контент `showInSubheader`, даже если limit = 0) |
| Legend вне canvas | reserved-space только для top/bottom (влияет на линию X). Left/right не трогаем |
| Value axis | только если в группе есть минус: общий `valueMinRatio = max(|min|/max)`; у каждого max свой, min = `-max * ratio`. Для **stacked** min/max — суммы сегментов по категории (не min/max отдельных кусков), иначе клип верхушки стека. Все положительные — Y без forced bounds |

---

## Структура файлов фичи

### Ядро: `src/dashboard/features/axisAlign/`

| Файл | Зачем |
| --- | --- |
| `types.ts` | Типы групп, метрик, shared settings, runtime status |
| `constants.ts` | Поддерживаемые viz, таймаут, `AXIS_ALIGN_SELECTOR_TYPE = 'axis_align'` |
| `utils.ts` | Извлечение метрик из formData/`echartOptions`, merge worst-case, overrides formData, правка `grid`, оценка строк subheader |
| `utils.test.ts` | Юнит-тесты merge / overrides / content-rows |
| `useAxisAlignCoordination.ts` | Хук: begin/report/fallback, composed `postTransformProps`, выдача aligned formData |
| `AxisAlignBridge.tsx` | Тонкий bridge: class-based `Chart.jsx` → хук |
| `debug.ts` | `localStorage.axis_align_debug = '1'` → логи + `window.__axisAlignDebug()` |
| `index.ts` | Публичные экспорты |
| `README.md` | Эта инструкция |

### UI конфига

| Файл | Зачем |
| --- | --- |
| `.../AxisAlignModal/AxisAlignModal.tsx` | Модалка: список групп, выбор чартов |
| `.../AxisAlignModal/AxisAlignConfigurationLink.tsx` | Ссылка/вход в модалку |
| `.../AxisAlignModal/index.ts` | Реэкспорт |
| `.../SelectorsConfigForm/SelectorsConfigForm.tsx` | Встраивает `AxisAlignConfigurationLink` в форму селекторов |

### Persistence / Redux

| Файл | Зачем |
| --- | --- |
| `reducers/customizeSlice.ts` | `axisAlignGroups` + `axisAlignRuntime`; actions: `setAxisAlignGroups`, `beginAxisAlignCollection`, `reportAxisAlignMetrics`, `markAxisAlignChartFailed`, `fallbackAxisAlignGroup`; finalize → `computeSharedAxisSettings` |
| `containers/DashboardPage.tsx` | Загрузка групп из metadata при открытии дашборда |
| `.../SelectorsConfigModal/SelectorsConfigModal.tsx` | Сохранение групп в `selector_configuration` при save |

### Runtime wiring в чартах

| Файл | Зачем |
| --- | --- |
| `gridComponents/Chart.jsx` | Оборачивает header / subheader / chart в `AxisAlignBridge`; chrome берёт **aligned** formData; пересчёт высоты plot после появления резерва subheader (`shouldComponentUpdate` + `ResizeObserver`, без thrash на callback-ref `null`) |
| `components/Chart/ChartRenderer.jsx` | Ререндер при смене `formData.__axisAlignKey` (collecting → ready) |

Метрики/легенда/оси также зависят от уже существующего пайплайна `applyCustomSettings` / custom legend — координатор читает **пост**-результат через `postTransformProps`, а не сырой `queriesData`.

---

## Поток данных (кратко)

```
Dashboard metadata (axis_align)
        ↓
  setAxisAlignGroups (Redux)
        ↓
Chart.jsx → AxisAlignBridge → useAxisAlignCoordination
        ↓
  collecting: overlay + __axisAlignKey=collecting:N
        ↓
  postTransform → extractAxisMetrics(echartOptions) → reportAxisAlignMetrics
        ↓
  все чарты группы отчитались → shared settings → ready
        ↓
  applyAxisAlignOverrides(formData) + applySharedGridToEchartsOptions
        ↓
  Chart chrome (header/subheader) + SuperChart с общим grid
```

---

## Важные детали реализации

### Почему метрики из `echartOptions`, а не из query

После `applyCustomSettings` появляются Others, стеки, динамические bounds, `__customLegend`. Extent из сырых данных давал ложные min/max (в т.ч. от `axis.min/max`). Берём series-only extent из финальных options.

### Почему header/subheader внутри Bridge

Overrides раньше попадали только в `ChartContainer`. SliceHeader / ChartSubheader жили на исходном formData → рынки в подзаголовке сжимали один чарт, соседние место не резервировали. Chrome должен читать `alignedFormData`.

### Почему пересчёт высоты plot отдельный

`getChartHeight() = container − header − subheader − description`. При появлении reserved subheader у чартов без текста высота DOM меняется, а class `Chart` мог не ререндериться (обновлялся только Bridge) или `shouldComponentUpdate` игнорировал `subheaderHeight`. Плюс callback-ref даёт транзитный `null` — нельзя сбрасывать высоту в `0` на каждый ререндер (это ломало sync групп).

### Диапазон value-оси (Y)

По умолчанию — относительное выравнивание нуля. Если в группе включена галочка «Синхронизировать ось Y» (`syncYAxis`), вместо ratio всем чартам ставится один абсолютный диапазон основной оси: `min` = наименьший `dataMin` серии, `max` = наибольший `dataMax`. Вторичная ось Y (`yAxisBoundsSecondary`) не меняется. В extent попадают только серии основной оси (`yAxisIndex` 0).

Без галочки, только если в группе есть реальный минус. Считаем `ratio = |dataMin| / dataMax` **у чартов с минусом**, берём **max ratio по группе**. Потом у каждого чарта:

- `axisMax` = свой `dataMax`
- `axisMin` = `-dataMax * ratio` (не выше реального `dataMin`)
- оба значения округляются до 3 знаков после запятой (min вниз, max вверх), чтобы на оси не было длинных float

Если в группе нет отрицательных значений, min/max **не форсятся** — ось остаётся на авто-scale (как без axis-align). Пример с минусом: −5…10 и 50…100 → ratio 50% → оси `[-5, 10]`, `[-50, 100]`. Нуль на одной относительной высоте.

---

## Debug

```js
localStorage.setItem('axis_align_debug', '1');
// reload
window.__axisAlignDebug();
```

В консоли: статус групп, кто отчитался, diff метрик, применение shared grid/overrides.

---

## Ограничения v1

- Нет валидации «чарты в одном ряду» — группы произвольные.
- Dual-axis / полная синхронизация легенд по сериям — позже.
- Стиль подписей Y не трогаем.
- Неподдерживаемый / horizontal viz → `skipped`, в merge не участвует.
- Если группа не собралась за `AXIS_ALIGN_TIMEOUT_MS` → `fallback` без sync.

---

## Связанные куски вне папки (touch points)

При правках axis-align чаще всего затрагиваются:

1. `features/axisAlign/*` — логика
2. `customizeSlice.ts` — runtime state machine
3. `Chart.jsx` — chrome + высота
4. `ChartRenderer.jsx` — ключ ререндера
5. Selectors config modal/form + `DashboardPage` — save/load metadata
```