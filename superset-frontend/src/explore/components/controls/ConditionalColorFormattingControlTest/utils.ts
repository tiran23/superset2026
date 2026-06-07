interface IRGB {
  r: number;
  g: number;
  b: number;
  a: number;
}

// функция преобразующая hex в rgba
const hexToRgb = (hexString: string): IRGB => {
  const cleanHex = hexString.replace(/^#/, '');
  const match = cleanHex.match(/.{2}/g);
  if (!match || match.length < 3) return { r: 0, g: 0, b: 0, a: 1 };
  const [r, g, b] = match.map(x => parseInt(x, 16));
  return { r, g, b, a: 1 };
};

// функция преобразующая rgb в hex
const rgbToHex = (rgb: IRGB): string =>
  `#${[rgb.r, rgb.g, rgb.b]
    .map(x => x.toString(16).padStart(2, '0'))
    .join('')}`;

// по какому порядку будут появляться дефолтные цвета
const colorPalette = [
  '#5ac189', // Зеленый
  '#fcc700', // Желтый
  '#e04355', // Красный
  '#1fa8c9', // Голубой
  '#ff7f44', // Оранжевый
];

export { hexToRgb, rgbToHex, colorPalette };
