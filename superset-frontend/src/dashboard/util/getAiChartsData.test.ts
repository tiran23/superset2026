import getAiChartsData from './getAiChartsData';

const chartsState = {
  10: {
    id: 10,
    queriesResponse: [
      {
        data: [
          { name: 'A', cnt: 3 },
          { name: 'B', cnt: 1 },
        ],
        colnames: ['name', 'cnt'],
        applied_filters: [{ column: 'country' }],
      },
    ],
    latestQueryFormData: { viz_type: 'pie' },
  },
  11: { id: 11, queriesResponse: null, latestQueryFormData: {} },
};
const slices = { 10: { slice_name: 'Топ имён' }, 11: { slice_name: 'Пустой' } };

test('collects only charts with loaded data', () => {
  const out = getAiChartsData(chartsState, slices);
  expect(out).toHaveLength(1);
  expect(out[0]).toMatchObject({
    chart_id: 10,
    slice_name: 'Топ имён',
    viz_type: 'pie',
    colnames: ['name', 'cnt'],
    total_rows: 2,
    truncated: false,
    filters_applied: true,
  });
  expect(out[0].rows).toHaveLength(2);
});

test('truncates rows above the per-chart limit', () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({ i }));
  const state = {
    10: {
      id: 10,
      queriesResponse: [{ data: rows, colnames: ['i'], applied_filters: [] }],
      latestQueryFormData: { viz_type: 'table' },
    },
  };
  const out = getAiChartsData(state, { 10: { slice_name: 'T' } });
  expect(out[0].rows).toHaveLength(50);
  expect(out[0].truncated).toBe(true);
  expect(out[0].total_rows).toBe(120);
});
