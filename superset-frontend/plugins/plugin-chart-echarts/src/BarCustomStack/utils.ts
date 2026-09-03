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
