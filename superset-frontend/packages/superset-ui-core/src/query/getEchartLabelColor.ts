const LABEL_COLOR_OVERRIDES: Readonly<Record<string, string>> = {
  '4DA6F8': 'ffffff',
  'DF5288': 'ffffff',
  '715FA3': 'ffffff',
  '675895': 'ffffff',
  '4697E2': 'ffffff',
  'CB4B7A': 'ffffff',
  '204188': 'ffffff',
  'F06E2D': 'ffffff',
  '03A577': 'ffffff',
  '3265D2': 'ffffff',
  'CA5113': 'ffffff',
  '0C644A': 'ffffff',
  'A082F3': 'ffffff',
  'B37F01': 'ffffff',
  '83304E': 'ffffff',
  '23A9B2': 'ffffff',
  '2B2F61': 'ffffff',
  '4D9300': 'ffffff',
  '5852CC': 'ffffff',
  'E75C4D': 'ffffff',
  'A0522D': 'ffffff',
  '6A8DDC': 'ffffff',
  '52BE55': 'ffffff',
  'C96AAB': 'ffffff',
  '307880': 'ffffff',
  'E5AEA2': '000000',
  '84D2CB': '000000',
  'E3C92D': '000000',
  'E093AF': '000000',
  '96CD8D': '000000',
  'B5D5F3': '000000',
  'BFBFBF': '000000',
  'FFB500': 'ffffff',
  'EA0B8C': '000000',
  '6C838E': '000000',
  '29ABE2': '000000',
  '33D9C1': '000000',
  '9DACB9': '000000',
  '7560AA': '000000',
  '2D5584': '000000',
  '831C4A': '000000',
  '333D47': '000000',
  'AC2077': '000000',
};

const normalizeHexColor = (color: string) =>
  color.trim().toUpperCase().replace(/^#?/, '');

export const isLabelColorListed = (echartBackgroundColor: string): boolean =>
  Object.hasOwn(
    LABEL_COLOR_OVERRIDES,
    normalizeHexColor(echartBackgroundColor),
  );

export const getEchartLabelColor = (echartBackgroundColor: string): string => {
  const override =
    LABEL_COLOR_OVERRIDES[normalizeHexColor(echartBackgroundColor)];

  return `#${override.toLowerCase()}`;
};
