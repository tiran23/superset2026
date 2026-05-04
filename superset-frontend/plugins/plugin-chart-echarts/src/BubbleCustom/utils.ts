import { ScatterSeriesOption } from 'echarts';

export const sortBubbles = (
  nodes: ScatterSeriesOption[],
  sortOrder?: string,
): ScatterSeriesOption[] => {
  if (!sortOrder || sortOrder === 'standard') {
    return nodes;
  }

  return nodes.sort((a, b) => {
    const sizeA = a.data![0][2] as number; // [0][2] это измеряемая величина (деньги и т.д.)
    const sizeB = b.data![0][2] as number;
    if (sortOrder === 'size_desc') return sizeB - sizeA;
    if (sortOrder === 'size_asc') return sizeA - sizeB;
    return 0;
  });
};
