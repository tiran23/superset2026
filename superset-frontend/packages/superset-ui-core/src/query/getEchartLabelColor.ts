import { hexToRgb, getContrastRatio, normalizeRgbColor } from '../color';

const LABEL_COLOR_OVERRIDES: Readonly<Record<string, string>> = {
  '4da6f8': 'ffffff',
  df5288: 'ffffff',
  '715fa3': 'ffffff',
};

const normalizeHexColor = (color: string) =>
  color.trim().toLowerCase().replace(/^#?/, '');

// upd: переделал функцию использовав
// upd: контраст по белому и черному цветам WCAG 2.0
// вынес функцию получения читаемого цвета сюда
function getReadableLabelColor(backgroundColor: string): string {
  const rgbString = hexToRgb(backgroundColor);
  const background = normalizeRgbColor(rgbString);

  if (!background) {
    return '#000000';
  }

  const blackContrast = getContrastRatio(background, {
    r: 0,
    g: 0,
    b: 0,
    a: 1,
  });
  const whiteContrast = getContrastRatio(background, {
    r: 255,
    g: 255,
    b: 255,
    a: 1,
  });

  return whiteContrast > blackContrast ? '#ffffff' : '#000000';
}

export const getEchartLabelColor = (echartBackgroundColor: string) => {
  const override =
    LABEL_COLOR_OVERRIDES[normalizeHexColor(echartBackgroundColor)];

  return override
    ? `#${override}`
    : getReadableLabelColor(echartBackgroundColor);
};
