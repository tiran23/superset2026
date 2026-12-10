import { ECharts } from 'echarts';

export type AxisAlignLayout = {
  gridBottom: number;
  onMeasured?: (gridBottom: number) => void;
};

/** Выравниваем готовую геометрию, сохраняя расчёт подписей внутри ECharts. */
export const alignEchartsLayout = (
  chart: ECharts,
  layout?: AxisAlignLayout,
): void => {
  if (!layout || !Number.isFinite(layout.gridBottom)) return;
  const height = chart.getHeight();
  if (height <= 0) return;

  // getModel и coordinateSystem — внутренний API установленной версии ECharts.
  const grids: any[] = (chart as any)
    .getModel()
    .findComponents({ mainType: 'grid' });
  if (!grids.length) return;
  const readBottom = (grid: any): number => {
    const rect = grid.coordinateSystem?.getRect();
    return rect ? height - rect.y - rect.height : NaN;
  };
  const nativeBottoms = grids.map(readBottom);
  if (nativeBottoms.some(value => !Number.isFinite(value))) return;

  const nativeBottom = Math.ceil(Math.max(...nativeBottoms) - 1e-6);
  // Отчитываемся об исходной геометрии, до поправки. Повторный рендер не
  // должен прибавлять уже применённое выравнивание к общему отступу.
  queueMicrotask(() => layout.onMeasured?.(nativeBottom));

  const target = Math.max(layout.gridBottom, nativeBottom);
  const bottoms = grids.map(grid => {
    const raw = grid.get('bottom');
    return typeof raw === 'string' && raw.endsWith('%')
      ? (parseFloat(raw) * height) / 100
      : Number(raw) || 0;
  });

  // Изменение высоты может поменять деления Y, ширину их подписей и деления X.
  // Ограничиваем число уточнений и не создаём цепочку обновлений React/Redux.
  for (let pass = 0; pass < 3; pass += 1) {
    const deltas = grids.map(grid => target - readBottom(grid));
    if (deltas.every(delta => Math.abs(delta) <= 0.5)) return;
    const gridOptions = grids.map((grid, index) => {
      bottoms[index] = Math.max(0, bottoms[index] + deltas[index]);
      return { id: grid.id, bottom: bottoms[index] };
    });
    chart.setOption({ grid: gridOptions }, { silent: true });
  }
};
