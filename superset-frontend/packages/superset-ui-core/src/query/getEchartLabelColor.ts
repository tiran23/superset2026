const LABEL_COLOR_OVERRIDES: Readonly<Record<string, string>> = {
  '4da6f8': 'ffffff',
  df5288: 'ffffff',
  '715fa3': 'ffffff',
};

const normalizeHexColor = (color: string) =>
  color.trim().toLowerCase().replace(/^#?/, '');

export const getEchartLabelColor = (
  echartBackgroundColor: string,
  defaultColor = '#262626',
) => {
  const override =
    LABEL_COLOR_OVERRIDES[normalizeHexColor(echartBackgroundColor)];

  return override ? `#${override}` : defaultColor;
};
