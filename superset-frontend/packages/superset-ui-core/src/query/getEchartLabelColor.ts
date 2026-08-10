import tinycolor from 'tinycolor2';

const LABEL_COLOR_OVERRIDES: Readonly<Record<string, string>> = {
  '4da6f8': 'ffffff',
  df5288: 'ffffff',
  '715fa3': 'ffffff',
};

const normalizeHexColor = (color: string) =>
  color.trim().toLowerCase().replace(/^#?/, '');

// вынес функцию получения читаемого цвета сюда
function getReadableLabelColor(
  backgroundColor: string,
  candidates: string[] = ['#000000', '#FFFFFF'],
): string {
  const color = tinycolor(backgroundColor);
  if (!color.isValid()) {
    return '#000000';
  }
  return tinycolor
    .mostReadable(color, candidates, { includeFallbackColors: false })
    .toHexString()
    .toUpperCase();
}

export const getEchartLabelColor = (echartBackgroundColor: string) => {
  const normalizedColor = normalizeHexColor(echartBackgroundColor);
  const colorOverrides = LABEL_COLOR_OVERRIDES[normalizedColor];
  if (colorOverrides) return `#${colorOverrides}`;
  return getReadableLabelColor(echartBackgroundColor);
};
