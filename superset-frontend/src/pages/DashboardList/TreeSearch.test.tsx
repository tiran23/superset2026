/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import React from 'react';
import { SupersetClient } from '@superset-ui/core';
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from 'spec/helpers/testing-library';
import TreeSearch from './TreeSearch';
import { Book, DashboardInTree } from './DashboardTreeView';
import { DashboardFactsIndex, useDashboardFacts } from './useBooksTree';
import { OrdersInfo } from '../../types/Orders';

jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({
    externalCodesApplier: jest.fn(),
  }),
);

const makeDashboard = (
  id: number,
  title: string,
  slug?: string,
): DashboardInTree =>
  ({
    id,
    dashboard_title: title,
    slug: slug || null,
    url: `/superset/dashboard/${id}/`,
    published: true,
    display_order: id,
    changed_by_name: 'admin',
    changed_on_delta_humanized: '1 day ago',
    owners: [],
    roles: [],
    tags: [],
  }) as unknown as DashboardInTree;

const sampleBooks: Book[] = [
  {
    id: 1,
    name: 'Продажи книга',
    display_order: 1,
    chapters: [
      {
        id: 10,
        name: 'Продажи глава',
        display_order: 1,
        dashboards: [
          makeDashboard(101, 'Анализ выручки', 'revenue'),
          makeDashboard(102, 'Доля рынка'),
        ],
      },
    ],
  },
];

const sampleFactsIndex: DashboardFactsIndex = {
  facts: [
    { ext_code: 'V_CUR', sdesc_ru: 'Объём продаж в рублях' },
    {
      ext_code: 'LONG_RU_FACT',
      sdesc_ru:
        'Очень длинное наименование показателя эффективности продаж в натуральном выражении по дистрибьюторам',
    },
    { ext_code: 'NULL_DESC_CODE', sdesc_ru: null },
  ],
  dashboards: [
    { id: 101, facts: ['V_CUR', 'LONG_RU_FACT', 'NULL_DESC_CODE'] },
    { id: 102, facts: ['V_CUR'] },
  ],
};

describe('TreeSearch facts search', () => {
  it('finds facts by Russian name, long suffix, and null sdesc_ru fallback without duplicate code', () => {
    render(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={sampleFactsIndex}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }}
      />,
    );

    const input = screen.getByPlaceholderText('Введите значение');

    // Match by long Russian name suffix (>60 chars) verifying ignoreLocation: true
    fireEvent.change(input, { target: { value: 'дистрибьюторам' } });
    expect(screen.getByText('LONG_RU_FACT')).toBeInTheDocument();

    // Expand fact to reveal linked dashboard
    fireEvent.click(screen.getByText('LONG_RU_FACT'));
    expect(screen.getByText('Анализ выручки')).toBeInTheDocument();

    // Match fact with sdesc_ru: null -> falls back to ext_code ONCE (no duplicate .fact-code)
    fireEvent.change(input, { target: { value: 'NULL_DESC_CODE' } });
    expect(screen.getByText('NULL_DESC_CODE')).toBeInTheDocument();
  });

  it('shows order hint when no order is selected and allows collapsing the Facts group header', () => {
    render(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={null}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 0 }}
      />,
    );

    const input = screen.getByPlaceholderText('Введите значение');
    fireEvent.change(input, { target: { value: 'неизвестный' } });

    const hint = screen.getByText('Выберите ордер, чтобы искать по фактам');
    expect(hint).toBeInTheDocument();
    expect(hint.parentElement).not.toHaveStyle('max-height: 0');

    const factsHeader = screen.getByText('Факты').closest('[role="button"]');
    expect(factsHeader).not.toBeNull();
    expect(factsHeader).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(factsHeader as HTMLElement);
    expect(factsHeader).toHaveAttribute('aria-expanded', 'false');
    expect(hint.parentElement).toHaveStyle('max-height: 0');

    fireEvent.click(factsHeader as HTMLElement);
    expect(factsHeader).toHaveAttribute('aria-expanded', 'true');
    expect(hint.parentElement).not.toHaveStyle('max-height: 0');
  });

  it('collapses Facts when >=2 non-fact groups match and preserves manual toggle on rerender or async facts arrival', () => {
    const { rerender } = render(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={null}
        outsideDashboards={[]}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }}
      />,
    );

    const input = screen.getByPlaceholderText('Введите значение');
    // Matches both book ("Продажи книга") and chapter ("Продажи глава")
    fireEvent.change(input, { target: { value: 'Продажи' } });

    const booksHeader = screen.getByText('Книги').closest('[role="button"]');
    fireEvent.click(booksHeader as HTMLElement);
    expect(screen.getByText('Продажи книга')).toBeInTheDocument();

    // Parent rerender with fresh outsideDashboards=[] AND async dashboardFacts arrival
    rerender(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={sampleFactsIndex}
        outsideDashboards={[]}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }}
      />,
    );

    // Manually expanded Books stays open; Facts stays collapsed because groupsCount >= 2
    expect(screen.getByText('Факты')).toBeInTheDocument();
    expect(screen.queryByTestId('tree-search-fact')).not.toBeInTheDocument();

    // Manually expand Facts, then rerender with fresh outsideDashboards=[] -> must stay open
    const factsHeader = screen.getByText('Факты').closest('[role="button"]');
    fireEvent.click(factsHeader as HTMLElement);
    expect(screen.getAllByTestId('tree-search-fact').length).toBeGreaterThan(0);

    rerender(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={sampleFactsIndex}
        outsideDashboards={[]}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }}
      />,
    );
    expect(screen.getAllByTestId('tree-search-fact').length).toBeGreaterThan(0);
  });

  it('ignores whitespace-only queries, trims dashboard/fact queries consistently, shows loading, and resets expanded facts on order change', () => {
    const { rerender } = render(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={null}
        dashboardFactsLoading
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }}
      />,
    );

    const input = screen.getByPlaceholderText('Введите значение');
    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.queryByText('No results found')).not.toBeInTheDocument();
    expect(screen.queryByText('Факты')).not.toBeInTheDocument();

    // Loading state renders loading hint instead of "No results found"
    fireEvent.change(input, { target: { value: 'V_CUR' } });
    expect(screen.getByText('Загрузка фактов...')).toBeInTheDocument();

    // Loaded facts + padded query finds BOTH dashboard and fact
    rerender(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={sampleFactsIndex}
        dashboardFactsLoading={false}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }}
      />,
    );
    fireEvent.change(input, { target: { value: '   Анализ   ' } });
    expect(screen.getByText('Анализ выручки')).toBeInTheDocument();

    // Expand fact on order 42, switch to order 99 -> expandedFacts resets
    fireEvent.change(input, { target: { value: 'объем' } });
    fireEvent.click(screen.getByText('V_CUR'));
    expect(screen.getByText('Анализ выручки')).toBeInTheDocument();

    rerender(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={sampleFactsIndex}
        dashboardFactsLoading={false}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 99 }}
      />,
    );
    expect(screen.queryByText('Анализ выручки')).not.toBeInTheDocument();
  });

  it('ranks 1-typo fuzzy facts by Fuse score above noisy matches and matches ё/е in Fuse index', () => {
    const noisyFacts: DashboardFactsIndex = {
      facts: [
        ...Array.from({ length: 35 }, (_, idx) => ({
          ext_code: `NOISE_${idx}`,
          sdesc_ru: `Прирост к прошлому году сегмент ${idx}`,
        })),
        { ext_code: 'V_CUR', sdesc_ru: 'Объём продаж в рублях' },
        { ext_code: 'ICE_FACT', sdesc_ru: 'Лёд' },
      ],
      dashboards: [
        {
          id: 101,
          facts: [
            ...Array.from({ length: 35 }, (_, idx) => `NOISE_${idx}`),
            'V_CUR',
            'ICE_FACT',
          ],
        },
      ],
    };

    render(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={noisyFacts}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }}
      />,
    );

    const input = screen.getByPlaceholderText('Введите значение');

    // 1-typo query "продаш" matches both Books & Chapters so Facts starts collapsed;
    // expanding Facts must show V_CUR inside top 30 (not truncated behind 35 noisy matches)
    fireEvent.change(input, { target: { value: 'продаш' } });
    fireEvent.click(
      screen.getByText('Факты').closest('[role="button"]') as HTMLElement,
    );
    expect(screen.getByText('V_CUR')).toBeInTheDocument();

    // Short ё word and 1-typo "обьем" match via normalized Fuse index
    fireEvent.change(input, { target: { value: 'лед' } });
    expect(screen.getByText('ICE_FACT')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'обьем' } });
    expect(screen.getByText('V_CUR')).toBeInTheDocument();
  });

  it('activates lazy facts fetch on focus, renders error state, and closes dropdown on Escape', () => {
    const onActivate = jest.fn();
    render(
      <TreeSearch
        books={sampleBooks}
        onSelect={jest.fn()}
        dashboardFacts={null}
        dashboardFactsError
        onDashboardFactsActivate={onActivate}
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 1 }}
      />,
    );

    const input = screen.getByPlaceholderText('Введите значение');
    fireEvent.focus(input);
    expect(onActivate).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: 'объем' } });
    expect(screen.getByText('Не удалось загрузить факты')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByText('Не удалось загрузить факты'),
    ).not.toBeInTheDocument();
  });
});

function HookProbe({
  ordersInfo,
  enabled = true,
}: {
  ordersInfo?: OrdersInfo;
  enabled?: boolean;
}) {
  const { data, loading, error } = useDashboardFacts(ordersInfo, enabled);
  return (
    <div data-test="facts-json">{JSON.stringify({ data, loading, error })}</div>
  );
}

describe('useDashboardFacts', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('skips request when lazy-disabled or without selectedOrderId, fetches on activate, and resets on clear', async () => {
    const getSpy = jest.spyOn(SupersetClient, 'get').mockResolvedValue({
      json: { result: sampleFactsIndex },
    } as any);

    const { rerender } = render(
      <HookProbe
        ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }}
        enabled={false}
      />,
    );
    expect(getSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('facts-json')).toHaveTextContent(
      '"data":null,"loading":false,"error":false',
    );

    rerender(
      <HookProbe ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 0 }} />,
    );
    expect(getSpy).not.toHaveBeenCalled();

    rerender(
      <HookProbe ordersInfo={{ isOrdersLoaded: false, selectedOrderId: 42 }} />,
    );
    expect(getSpy).not.toHaveBeenCalled();

    rerender(
      <HookProbe ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 42 }} />,
    );
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/books/dashboard_facts/?q=(order_id:42)',
      });
      expect(screen.getByTestId('facts-json')).toHaveTextContent('V_CUR');
      expect(screen.getByTestId('facts-json')).toHaveTextContent(
        '"loading":false,"error":false',
      );
    });

    rerender(
      <HookProbe ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 0 }} />,
    );
    expect(screen.getByTestId('facts-json')).toHaveTextContent(
      '"data":null,"loading":false,"error":false',
    );
  });

  it('ignores out-of-order response on rapid order switch and surfaces error on fetch failure', async () => {
    let resolveFirst!: (value: any) => void;
    let resolveSecond!: (value: any) => void;
    jest
      .spyOn(SupersetClient, 'get')
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveFirst = resolve;
          }) as any,
      )
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveSecond = resolve;
          }) as any,
      )
      .mockRejectedValueOnce(new Error('500'));

    const { rerender } = render(
      <HookProbe ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 1 }} />,
    );
    rerender(
      <HookProbe ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 2 }} />,
    );

    resolveSecond({
      json: {
        result: {
          facts: [{ ext_code: 'ORDER2_FACT', sdesc_ru: 'Заказ 2' }],
          dashboards: [{ id: 10, facts: ['ORDER2_FACT'] }],
        },
      },
    });
    await waitFor(() => {
      expect(screen.getByTestId('facts-json')).toHaveTextContent('ORDER2_FACT');
    });

    resolveFirst({
      json: {
        result: {
          facts: [{ ext_code: 'STALE_ORDER1', sdesc_ru: 'Заказ 1' }],
          dashboards: [{ id: 10, facts: ['STALE_ORDER1'] }],
        },
      },
    });
    await waitFor(() => {
      expect(screen.getByTestId('facts-json')).toHaveTextContent('ORDER2_FACT');
      expect(screen.getByTestId('facts-json')).not.toHaveTextContent(
        'STALE_ORDER1',
      );
    });

    rerender(
      <HookProbe ordersInfo={{ isOrdersLoaded: true, selectedOrderId: 3 }} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId('facts-json')).toHaveTextContent(
        '"data":null,"loading":false,"error":true',
      );
    });
  });
});
