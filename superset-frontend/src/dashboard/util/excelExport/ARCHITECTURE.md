# Dashboard Excel Export

Выгрузка всех чартов дашборда в один Excel-файл.

## Что делает

Кнопка "Сохранить в Excel" в меню дашборда ("..." → "Сохранить") собирает payload для **каждого чарта** на дашборде (включая чарты внутри табов) и отправляет его на бэкенд единым запросом.

## Структура payload

```typescript
{
  payload: [
    {
      result_format: 'xlsx',
      result_type: 'full',
      korus_export_info: { dashboard, chart, company, order, selected_selectors },
      json: <данные чарта>,
      selectors: <метаданные селекторов для шапки Excel>,
      rls_restrictions: { column: 'order_id', value: 10 },
      form_data: <обогащённая formData>,
    },
    // ...для каждого чарта
  ],
  dashboard_name: 'Название дашборда',
}
```

Массив `payload` отсортирован в порядке отображения виджетов на дашборде (слева направо, сверху вниз, включая все табы).

## Файлы

| Файл | Что делает |
|------|-----------|
| `buildDashboardExcelPayload.ts` | Оркестрация: обход layout, обогащение formData, запросы данных, сборка payload |
| `extractSelectorValues.ts` | Извлечение значений селекторов (период, рынок, продукт и т.д.) из Redux state |
| `index.ts` | Реэкспорт |

Точка входа — компонент `DownloadMenuItems/DownloadAsExcel.tsx`.

## Зачем нужен extractSelectorValues

При обычном рендере чарта обогащение `formData` (добавление `selectedMarket`, `selectedPeriod` и т.д.) происходит в React-компонентах:

```
ChartHolder.tsx → вычисляет значения селекторов → передаёт пропсами
Chart.jsx (mapStateToProps) → добавляет rlsRestrictions, selectors, korusExportInfo
```

Эти данные **не сохраняются в Redux** — они живут только в пропсах компонента. Для неактивных табов компоненты вообще размонтированы.

Поэтому `extractSelectorValues` **повторяет ту же логику** императивно, читая напрямую из Redux store. Источники логики:

- **`ChartHolder.tsx`** (~строки 560-640) — период, рынок, продукт, фиксированные периоды
- **`Chart.jsx`** (`mapStateToProps`, ~строки 108-144) — selectors state, rls, korusExportInfo

### ⚠️ Важно

Если логика обогащения formData в `ChartHolder.tsx` или `Chart.jsx` изменится — нужно синхронизировать `extractSelectorValues.ts`.

## useFacts чарты

Некоторые чарты имеют флаг `useFacts: true`. Для них бэкенд отдаёт **сырые числовые колонки** (V_CUR, U_CUR, E_CUR, SGV_CUM, ...), а итоговые показатели — доли, индексы, динамики — **вычисляются на фронте** функцией `factsDataApplier`. Формулы для вычислений описаны в `customizeOptions.externalCodes` (например `V_CUR / V_CUR_TP * 100` для "Доля, деньги, %").

### Как это работает в нашем экспорте

**useFacts: true:**

```
1. Берём кэш из Redux (chart.queriesResponse)
   или делаем getChartDataRequest() если кэша нет
   → получаем сырые данные {V_CUR: 1000, U_CUR: 50, SGV_CUM: ...}

2. Оборачиваем в { result: [...] } (формат который ожидает factsDataApplier)

3. factsDataApplier(formData, json, stateForExcel, query)
   → применяет формулы из externalCodes
   → считает "Доля, %", "Изм. продаж, %", "Цена за упаковку" и т.д.
   → возвращает { result: [{data: [{Доля: 15.3, Изм.: -2.1}]}] }

4. Кладём посчитанные данные в payload.json
   → бэкенд просто форматирует в Excel, ничего не пересчитывает
```

**useFacts: false:**

```
1. Берём кэш из Redux (chart.queriesResponse)
   или делаем getChartDataRequest() если кэша нет
   → данные уже готовые, бэкенд всё посчитал в SQL

2. Оборачиваем в { result: [...] }

3. factsDataApplier НЕ вызывается

4. Кладём данные в payload.json как есть
```

## Кэш vs запрос

Для каждого чарта:
1. Если есть `chart.queriesResponse` в Redux (чарт уже рендерился) — берём из кэша
2. Если нет (неактивный таб, не загружался) — делаем `getChartDataRequest` с `force: false` (серверный кэш)

Запросы выполняются **последовательно**, чтобы не перегружать бэкенд.

### Формат кэша

`queriesResponse` в Redux — распакованный массив `[{data, colnames, ...}]`, а `factsDataApplier` ожидает обёртку `{ result: [...] }`. Поэтому кэш оборачивается перед передачей.

## customChartSettings и сортировка (sortColumns)

Состояние сортировки таблиц хранится в Redux слайсе `customizeSlice` → `customChartSettings`. Каждый чарт получает только свои настройки (фильтрация по `sliceId` в `Chart.jsx` и `buildDashboardExcelPayload.ts`).

### Формат sortColumns

```typescript
interface SortColumnEntry {
  column: string;                // имя колонки/метрики
  order: 'asc' | 'desc';
  columnName?: string;           // только pivot: имя измерения
  columnValue?: string;          // только pivot: значение измерения
}

interface TableChartSettings {
  sortColumns?: SortColumnEntry[];
}
```

Единый массив `sortColumns` используется обоими типами таблиц:

- **Обычная таблица (`table`)** — мультисортировка через shift+click, массив из N элементов
- **Сводная таблица (`custom_pivot_table`)** — одна сортировка с доп. полями `columnName`/`columnValue`, массив из 1 элемента

### Как работает

**Обычная таблица:**
```
DataTable (useEffect на sortBy из react-table)
  → onSortChange callback
    → TableChart.handleSortChange
      → dispatch(setChartSetting({ sortColumns: [...] }))
```

**Сводная таблица:**
```
PivotTableChart.toggleFilter (клик по заголовку метрики)
  → computeNextSort
    → dispatch(setChartSetting({ sortColumns: [{ column, order, columnName, columnValue }] }))
```

### Примеры значений в Redux

Обычная таблица, клик по колонке:
```json
{ "sortColumns": [{ "column": "0", "order": "desc" }] }
```

Обычная таблица, shift+click (мультисортировка):
```json
{ "sortColumns": [{ "column": "0", "order": "desc" }, { "column": "2", "order": "asc" }] }
```

Сводная таблица:
```json
{ "sortColumns": [{ "column": "SUM(V_CUR)", "order": "desc", "columnName": "fulldesc", "columnValue": "OPH" }] }
```

Сброс сортировки (третий клик):
```json
{ "sortColumns": [] }
```

### Путь до экспорта

`customChartSettings` попадают в Excel-payload через `formData.customizeOptions.customChartSettings` — бэкенд использует `sortColumns` для применения сортировки при генерации Excel.

### Файлы

| Файл | Роль |
|------|------|
| `customizeSlice.ts` | Определение `SortColumnEntry`, `TableChartSettings`, reducer `setChartSetting` |
| `DataTable.tsx` | Проп `onSortChange`, `useEffect` на изменение `sortBy` из react-table |
| `TableChart.tsx` | `handleSortChange` — маппинг react-table sortBy → sortColumns, dispatch |
| `PivotTableChart.tsx` | dispatch sortColumns с `columnName`/`columnValue` при клике по заголовку |
| `transformProps.ts` (обе таблицы) | Прокидывают `sliceId`/`vizType` из `rawFormData` в компонент для dispatch |

## Возможные улучшения

- Вынести логику обогащения formData из `Chart.jsx` в общую утилиту, чтобы не дублировать
