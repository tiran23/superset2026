const PERIOD_SERIES_DIVIDER_NAME = '__period_series_divider';

// цвет пунктира
const DASH_COLOR = '#262626';

// ширина линии пунктира
const LINE_WIDTH = 1.5;

// Значение насколько часто пробел встречается в пунктире (тире - пробел)
const LINE_DASH = [30, 15];

// матчится
// R (regular month) или W (week)
// {(2 числа из 19 или 20) и в конце {2 цифры от 00 до 99}
// {если это W то число может от 1 до 52 и если это R от 1 до 12}
const DIVIDER_YEAR_REGEXP = /\b(19|20)\d{2}\b/;

// матчим найденный год с регуляркой
const getYear = (value: unknown): string | undefined => {
  const match = String(value ?? '').match(DIVIDER_YEAR_REGEXP);
  return match?.[0];
};

const getFirstAxis = (axis: any) => (Array.isArray(axis) ? axis[0] : axis);

export const getDividerCategories = (options: any, formData: any) => {
  const categoryAxis = getFirstAxis(
    formData.orientation === 'horizontal' ? options.yAxis : options.xAxis,
  );

  if (Array.isArray(categoryAxis?.data) && categoryAxis.data.length) {
    return categoryAxis.data;
  }

  const firstDataSeries = options.series?.find(
    (series: any) => Array.isArray(series?.data) && series.data.length,
  );

  return (firstDataSeries?.data || []).map((item: any) => {
    if (Array.isArray(item))
      return item[formData.orientation === 'horizontal' ? 1 : 0];
    if (Array.isArray(item?.value))
      return item.value[formData.orientation === 'horizontal' ? 1 : 0];
    return item?.name;
  });
};

// получаем индекс бара перед которым стоит другой год
const getDividerIndices = (seriesData?: unknown[]): number[] => {
  if (!seriesData?.length) return [];

  const indices: number[] = [];

  let previousYear = getYear(seriesData[0]);
  for (let index = 1; index < seriesData.length; index += 1) {
    const currentYear = getYear(seriesData[index]);

    if (previousYear && currentYear && currentYear !== previousYear) {
      indices.push(index);
    }

    previousYear = currentYear || previousYear;
  }

  return indices;
};

// добавляем разделители для всех мэтчей и спредим со всем паком,
// используя тип custom просчитывая расстояние
// между нужными барами при помощи пикселей
export const addDividerSeries = (
  series: any[] = [],
  categories: unknown[],
  isHorizontal: boolean,
) => {
  const dividerIndices = getDividerIndices(categories);

  if (dividerIndices === undefined || !dividerIndices.length) return series;

  const dividerSeriesList = dividerIndices.map((dividerIndex, idx) => {
    const previousCategory = categories[dividerIndex - 1];
    const currentCategory = categories[dividerIndex];
    if (previousCategory === undefined || currentCategory === undefined) {
      return null;
    }

    return {
      type: 'custom',
      name: `${PERIOD_SERIES_DIVIDER_NAME}_${idx}`,
      id: `${PERIOD_SERIES_DIVIDER_NAME}_${idx}`,
      coordinateSystem: 'cartesian2d',
      silent: true,
      animation: false,
      tooltip: { show: false },
      z: 100,
      renderItem: (params: any, api: any) => {
        const { coordSys } = params;
        if (!coordSys) return null;
        if (isHorizontal) {
          const [, previousY] = api.coord([0, previousCategory]);
          const [, currentY] = api.coord([0, currentCategory]);
          return {
            type: 'line',
            shape: {
              x1: coordSys.x,
              y1: (previousY + currentY) / 2,
              x2: coordSys.x + coordSys.width,
              y2: (previousY + currentY) / 2,
            },
            style: {
              stroke: DASH_COLOR,
              lineDash: LINE_DASH,
              lineWidth: LINE_WIDTH,
            },
          };
        }
        const [previousX] = api.coord([previousCategory, 0]);
        const [currentX] = api.coord([currentCategory, 0]);
        return {
          type: 'line',
          shape: {
            x1: (previousX + currentX) / 2,
            y1: coordSys.y,
            x2: (previousX + currentX) / 2,
            y2: coordSys.y + coordSys.height,
          },
          style: {
            stroke: DASH_COLOR,
            lineDash: LINE_DASH,
            lineWidth: LINE_WIDTH,
          },
        };
      },
      data: [[previousCategory, currentCategory]],
    };
  });

  return [...series, ...dividerSeriesList];
};
