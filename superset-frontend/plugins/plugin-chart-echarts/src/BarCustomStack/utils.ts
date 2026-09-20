interface IGetNiceMaxProps {
  rawMax: number;
  targetSplits?: number;
}

export const getNiceMax = ({ rawMax, targetSplits = 5 }: IGetNiceMaxProps) => {
  if (rawMax <= 0) return { max: 10, interval: 2, splits: 5 };

  // приблизительный шаг при желаемых 5 делениях (в основном по тестам 5 было)
  const rawInterval = rawMax / targetSplits;

  // округляем ИМЕННО ШАГ до красивого числа (gpt)
  const exponent = Math.floor(Math.log10(rawInterval));
  const fraction = rawInterval / Math.pow(10, exponent);

  let niceFraction: number;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 1.5) niceFraction = 1.5;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;

  const interval = niceFraction * Math.pow(10, exponent);

  // сама либа echarts возьмет сколько ей нужно (4, 5 или 6 зон)
  const splits = Math.ceil(rawMax / interval);

  // максимум отдаем
  const max = interval * splits;

  return { max, interval, splits };
};

// безопасное приведение к числу из контроллера
export const safeNumber = (
  value: unknown,
  fallback: number,
  min = -Infinity,
  max = +Infinity,
): number => {
  const num = Number(value);
  if (
    value === undefined ||
    value === null ||
    value === '' ||
    !Number.isFinite(num)
  )
    return fallback;
  return Math.min(max, Math.max(min, num));
};

// приблизительное измерение (virtual containLabel: true)
export const estimateYAxisReservePx = ({
  min,
  max,
  formatter,
  fontSize = 12,
  fontFamily = 'Inter, sans-serif',
  axisLabelMargin = 8,
  axisTickLength = 5,
}: {
  min: number;
  max: number;
  formatter: (value: number) => string;
  fontSize?: number;
  fontFamily?: string;
  axisLabelMargin?: number;
  axisTickLength?: number;
}) => {
  if (typeof document === 'undefined') return 70;

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');

  if (!context) return 70;

  context.font = `${fontSize}px ${fontFamily}`;

  // либа ичарт обычно строит около 5 интервалов.
  // max/min/0 гарантируют, что крупная подпись будет учтена.
  const values = [min, max, 0, 1, 2, 3, 4].map(
    value => min + ((max - min) * value) / 4,
  );

  const maxLabelWidth = Math.max(
    ...values.map(value =>
      Math.max(
        ...String(formatter(value))
          .split('\n')
          .map(line => context.measureText(line).width),
      ),
    ),
  );

  return Math.ceil(maxLabelWidth + axisLabelMargin + axisTickLength);
};

// измеряем реальную ширину текста в px как это делает containLabel: true в echarts
// откатываемся на грубую оценку по количеству символов.
let _measureCanvas: HTMLCanvasElement | undefined;

export const measureTextWidthPx = (
  text: string,
  fontSizePx: number,
): number => {
  if (typeof document === 'undefined') {
    return text.length * fontSizePx * 0.6; // фоллбэк примерный
  }

  _measureCanvas = _measureCanvas ?? document.createElement('canvas');
  const ctx = _measureCanvas.getContext('2d');
  if (!ctx) return text.length * fontSizePx * 0.6;
  ctx.font = `${fontSizePx}px`;
  return ctx.measureText(text).width;
};

// сколько занимает одна строка высоты
// 0 градусов — это просто высота строки (~1.2×fontSize).
// 90 градусов — это вся длина текста (вертикаль).
export const estimateRotatedLabelHeightPx = (
  text: string,
  fontSizePx: number,
  rotationDeg: number,
): number => {
  const angleRad = (Math.abs(rotationDeg) * Math.PI) / 180;
  const textWidth = measureTextWidthPx(text, fontSizePx);
  const textHeight = fontSizePx * 1.2; // стандартный line-height ~1.2
  return (
    Math.abs(textWidth * Math.sin(angleRad)) +
    Math.abs(textHeight * Math.cos(angleRad))
  );
};

// bottomPx под две строки compact-оси (1-ый и 2-ой уровни).
export const estimateCompactBottomPx = (params: {
  productLabels?: string[];
  marketLabels?: string[];
  fontSizePx: number;
  rotationDeg: number;
  marketRowOffsetPx?: number;
  gapPx?: number; // запас между строками или до края
}): number => {
  const {
    productLabels,
    marketLabels,
    fontSizePx,
    rotationDeg,
    marketRowOffsetPx = 30,
    gapPx = 12,
  } = params;

  const productRowHeight = Math.max(
    0,
    ...productLabels.map(t =>
      estimateRotatedLabelHeightPx(String(t ?? ''), fontSizePx, rotationDeg),
    ),
  );
  const marketRowHeight = Math.max(
    0,
    ...marketLabels.map(t =>
      estimateRotatedLabelHeightPx(String(t ?? ''), fontSizePx, 0),
    ),
  );

  return (
    Math.max(productRowHeight, marketRowOffsetPx + marketRowHeight) + gapPx
  );
};
