import { getReadableLabelColor } from '../color';

const LABEL_COLOR_OVERRIDES: Readonly<Record<string, string>> = {
  '4da6f8': 'ffffff',
  df5288: 'ffffff',
  '715fa3': 'ffffff',
};

const normalizeHexColor = (color: string) =>
  color.trim().toLowerCase().replace(/^#?/, '');

export const getEchartLabelColor = (echartBackgroundColor: string) => {
  const normalizedColor = normalizeHexColor(echartBackgroundColor);
  const colorOverrides = LABEL_COLOR_OVERRIDES[normalizedColor];
  if (colorOverrides) return `#${colorOverrides}`;
  return getReadableLabelColor(echartBackgroundColor);
};
