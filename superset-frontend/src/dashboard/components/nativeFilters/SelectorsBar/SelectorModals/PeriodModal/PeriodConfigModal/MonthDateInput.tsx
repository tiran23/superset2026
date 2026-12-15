import React, { useEffect, useState } from 'react';
import { DatePicker } from 'src/components/DatePicker';
import { PickerLocale } from 'antd/lib/date-picker/generatePicker';
import { t } from '@superset-ui/core';
import { Theme } from '@emotion/react';
import moment, { Moment } from 'moment';
import { getNearestAvailableYear, getYearBounds } from './yearUtils';

interface Props {
  title: string;
  subTitle?: string;
  inputValue: Date | null;
  onChange: (value: Date) => void;
  disableDate: (current: any) => boolean;
  theme: Theme;
  locale: PickerLocale;
  currentYear?: number;
  availableYears: Set<number>;
}

function MonthDateInput({
  title,
  subTitle,
  inputValue,
  onChange,
  disableDate,
  theme,
  locale,
  currentYear = moment().isoWeekYear(),
  availableYears,
}: Props) {
  const [viewDate, setViewDate] = useState<Moment>(moment().year(currentYear));
  const [panelMode, setPanelMode] = useState<'month' | 'year' | 'decade'>(
    'month',
  );

  useEffect(() => {
    setViewDate(prev =>
      prev.year() === currentYear ? prev : moment().year(currentYear),
    );
  }, [currentYear]);

  const { minYear, maxYear } = getYearBounds(availableYears, viewDate.year());

  const handlePickerValueChange = (next: Moment) => {
    const targetYear = next.year();
    if (availableYears.has(targetYear)) {
      setViewDate(next);
      return;
    }
    const direction = targetYear > viewDate.year() ? 1 : -1;
    const snapped = getNearestAvailableYear(
      availableYears,
      viewDate.year(),
      direction,
    );
    if (snapped !== null) {
      setViewDate(next.clone().year(snapped));
    }
  };

  const year = viewDate.year();
  let windowStart = year;
  let windowEnd = year;
  if (panelMode === 'year') {
    windowStart = Math.floor(year / 10) * 10;
    windowEnd = windowStart + 9;
  } else if (panelMode === 'decade') {
    windowStart = Math.floor(year / 100) * 100;
    windowEnd = windowStart + 99;
  }

  const panelClassName = [
    'period-month-panel',
    minYear < windowStart ? '' : 'hide-super-prev',
    maxYear > windowEnd ? '' : 'hide-super-next',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <label
        htmlFor={`${title}Picker`}
        style={{
          fontSize: `${theme.typography.sizes.m}px`,
          color: `${theme.colors.grayscale.dark1}`,
        }}
      >
        {subTitle ? `${t(title)} (${t(subTitle)})` : `${t(title)}`}
      </label>
      <DatePicker
        id={`${title}Picker`}
        style={{ width: `${theme.gridUnit * 60}px` }}
        picker="month"
        locale={locale}
        value={inputValue}
        onChange={value => onChange(value)}
        format="MMMM YYYY"
        disabledDate={disableDate}
        onPanelChange={(_, mode) =>
          setPanelMode(mode as 'month' | 'year' | 'decade')
        }
        panelRender={node => (
          <div className={panelClassName}>
            {React.cloneElement(node as React.ReactElement, {
              pickerValue: viewDate,
              onPickerValueChange: handlePickerValueChange,
            })}
          </div>
        )}
      />
    </div>
  );
}

export default React.memo(MonthDateInput);
