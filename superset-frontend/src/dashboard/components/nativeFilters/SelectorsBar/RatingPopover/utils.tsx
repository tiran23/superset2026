import { css, t } from '@superset-ui/core';
import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { MarketOption, ObjectRawOption, RawOption } from './types';
import { AntdSelect } from 'src/components';
import {
  AvailableMarketsType,
  MarketHierarchyType,
} from '../../FilterBar/types';

const BASIC_FACT_TYPE = 'Базовый';

const collator = new Intl.Collator('ru', {
  numeric: true,
  sensitivity: 'base',
});

// Порядок из справочника: сначала факты с display_order_rating по возрастанию,
// затем незаполненные. Внутри одинакового номера и внутри незаполненных — алфавит.
export const prepareRatingFacts = (facts: ExternalCode[]): ObjectRawOption[] =>
  facts
    .filter(fact => fact.fact_type === BASIC_FACT_TYPE && fact.name_rating)
    .sort((a, b) => {
      const byName = collator.compare(a.name_rating ?? '', b.name_rating ?? '');
      const orderA = a.display_order_rating;
      const orderB = b.display_order_rating;
      if (orderA == null && orderB == null) return byName;
      if (orderA == null) return 1;
      if (orderB == null) return -1;
      return orderA - orderB || byName;
    })
    .map(fact => ({
      label: fact.name_rating as string,
      value: fact.ext_code,
    }));

export const transformToOpts = (arr: Array<RawOption>): ObjectRawOption[] =>
  arr.map(el =>
    typeof el === 'object'
      ? {
          label: t(el.label.toString()),
          value: el.value,
          full_label: el.full_label
            ? t(el.full_label.toString())
            : t(el.label.toString()),
        }
      : { label: t(el.toString()), value: el },
  );

const transformToSelectOpts = (arr: ObjectRawOption[]) =>
  arr.map(el => (
    <AntdSelect.Option title={el.full_label} value={el.value}>
      {el.label}
    </AntdSelect.Option>
  ));

export const prepareOptionsForSelector = (arr: Array<RawOption>) =>
  transformToSelectOpts(transformToOpts(arr));

export const prepareTreeItems = (
  markets: MarketOption[],
  titleName = 'title',
  keyName = 'key',
  parentLabel?: string,
): ObjectRawOption[] =>
  markets
    .map(market => [
      {
        full_label: parentLabel
          ? `${parentLabel}/${market.title}`
          : market.title,
        label: market.title,
        value: market.key,
      },
      ...prepareTreeItems(
        market.children || [],
        titleName,
        keyName,
        parentLabel ? `${parentLabel}/${market.title}` : market.title,
      ),
    ])
    .flat();
