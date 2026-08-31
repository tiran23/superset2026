// Срез фактических данных графиков дашборда для ИИ-ассистента.
// Данные берутся из queriesResponse (то, что реально отрисовано: после
// buildQuery плагина, фильтров дашборда и подмен фактов), поэтому ответы
// ассистента совпадают с экраном. Лимиты защищают payload запроса.
const MAX_ROWS_PER_CHART = 50;
const MAX_CHARTS = 30;
const MAX_PAYLOAD_CHARS = 300_000;

export interface AiChartData {
  chart_id: number;
  slice_name?: string;
  viz_type?: string;
  colnames: string[];
  rows: Record<string, unknown>[];
  total_rows: number;
  truncated: boolean;
  filters_applied: boolean;
}

export default function getAiChartsData(
  charts: Record<string, any>,
  slices: Record<string, any>,
): AiChartData[] {
  const out: AiChartData[] = [];
  Object.values(charts || {}).forEach((chart: any) => {
    if (out.length >= MAX_CHARTS) return;
    const query = chart?.queriesResponse?.[0];
    const rows = query?.data;
    if (!Array.isArray(rows) || rows.length === 0) return;
    out.push({
      chart_id: chart.id,
      slice_name: slices?.[chart.id]?.slice_name,
      viz_type: chart.latestQueryFormData?.viz_type,
      colnames: query.colnames || Object.keys(rows[0] || {}),
      rows: rows.slice(0, MAX_ROWS_PER_CHART),
      total_rows: rows.length,
      truncated: rows.length > MAX_ROWS_PER_CHART,
      filters_applied: (query.applied_filters || []).length > 0,
    });
  });
  // общий бюджет: срезаем строки у самых тяжёлых чартов, пока не влезем
  let payload = JSON.stringify(out);
  while (payload.length > MAX_PAYLOAD_CHARS) {
    const heaviest = out.reduce((a, b) =>
      JSON.stringify(a.rows).length >= JSON.stringify(b.rows).length ? a : b,
    );
    if (heaviest.rows.length <= 5) break;
    heaviest.rows = heaviest.rows.slice(0, Math.floor(heaviest.rows.length / 2));
    heaviest.truncated = true;
    payload = JSON.stringify(out);
  }
  return out;
}
