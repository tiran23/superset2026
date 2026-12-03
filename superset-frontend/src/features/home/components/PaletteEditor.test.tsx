import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import {
  SupersetClient,
  ThemeProvider,
  supersetTheme,
} from '@superset-ui/core';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/extend-expect';
import ordersReducer, {
  getCompanyPalettes,
  OrdersStateType,
  selectActiveCompanyPalette,
} from 'src/dashboard/reducers/ordersSlice';
import { CompanyPalette, OptionType } from 'src/features/user/types';
import { PaletteEditor } from './PaletteEditor';

const TEST_DEFAULT_PALETTE = [
  '#1FA8C9',
  '#454E7C',
  '#5AC189',
  '#FF7F44',
  '#666666',
  '#E04355',
  '#FCC700',
  '#A868B7',
];

jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({}),
);

const mockCompany: OptionType = {
  id: 10,
  value: 10,
  label: 'Acme Corp',
};

const myPaletteFixture: CompanyPalette = {
  id: 101,
  company_id: 10,
  owner_id: 1,
  owner_name: 'Текущий пользователь',
  name: 'Фирменная',
  colors: ['#112233', '#445566', '#778899'],
  is_shared: true,
  updated_at: '2026-12-01T10:00:00Z',
};

const colleaguePaletteFixture: CompanyPalette = {
  id: 202,
  company_id: 10,
  owner_id: 2,
  owner_name: 'Иван Петров',
  name: 'Маркетинг',
  colors: ['#FF0000', '#00FF00', '#0000FF'],
  is_shared: true,
  updated_at: '2026-12-01T12:00:00Z',
};

function createTestStore(
  paletteOverrides: Partial<OrdersStateType['companyPalettes']> = {},
  companyId = 10,
) {
  const preloadedState: { orders: OrdersStateType } = {
    orders: {
      orders: {
        filteredOptions: [],
        allOptions: [],
        selectedValue: null,
        loaded: true,
        favoritesOnly: false,
      },
      companies: {
        filteredOptions: [mockCompany],
        allOptions: [mockCompany],
        selectedValue: { ...mockCompany, id: companyId, value: companyId },
        loaded: true,
        favoritesOnly: false,
      },
      companyPalettes: {
        companyId,
        myPalette: myPaletteFixture,
        sharedPalettes: [colleaguePaletteFixture],
        activePaletteId: 101,
        appliedSignature: JSON.stringify({
          colors: myPaletteFixture.colors,
          label: myPaletteFixture.name,
        }),
        loaded: true,
        error: false,
        loading: false,
        saving: false,
        latestGetRequestId: null,
        version: 0,
        ...paletteOverrides,
      },
    },
  };

  return configureStore({
    reducer: {
      orders: ordersReducer,
    },
    preloadedState,
  });
}

function mockBackgroundGet(
  myPalette: CompanyPalette | null = myPaletteFixture,
  sharedPalettes: CompanyPalette[] = [colleaguePaletteFixture],
  activePaletteId: number | null = 101,
) {
  return jest.spyOn(SupersetClient, 'get').mockResolvedValue({
    json: {
      result: {
        my_palette: myPalette,
        shared_palettes: sharedPalettes,
        active_palette_id: activePaletteId,
      },
    },
  } as any);
}

function renderEditor(store = createTestStore()) {
  return {
    store,
    ...render(
      <Provider store={store}>
        <ThemeProvider theme={supersetTheme}>
          <PaletteEditor company={mockCompany} />
        </ThemeProvider>
      </Provider>,
    ),
  };
}

describe('PaletteEditor', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders clean List View with Default subtitle, single title, colleagues, and refreshes on open', async () => {
    const getSpy = mockBackgroundGet();
    const { store } = renderEditor();

    expect(
      screen.getByTestId('company-palette-active-dot'),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: Фирменная/i }),
    );

    expect(screen.getByText('Палитра · Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('По умолчанию')).toBeInTheDocument();
    expect(screen.getByText('Цвета дашборда')).toBeInTheDocument();
    expect(screen.getByText('Фирменная')).toBeInTheDocument();
    expect(screen.getByText('Ваша')).toBeInTheDocument();
    expect(screen.queryByText('Моя палитра')).not.toBeInTheDocument();
    expect(screen.getByText('Коллеги · 1')).toBeInTheDocument();
    expect(screen.getByText('Маркетинг')).toBeInTheDocument();
    expect(screen.getByText('Иван Петров')).toBeInTheDocument();

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/me/companies/10/palettes/',
      });
    });
    expect(store.getState().orders.companyPalettes.version).toBe(0);
  });

  it('dispatches PUT /active/ when selecting a colleague palette or Default', async () => {
    mockBackgroundGet();
    const putSpy = jest
      .spyOn(SupersetClient, 'put')
      .mockResolvedValueOnce({
        json: { result: { active_palette_id: 202 } },
      } as any)
      .mockResolvedValueOnce({
        json: { result: { active_palette_id: null } },
      } as any);

    const { store } = renderEditor();

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: Фирменная/i }),
    );
    fireEvent.click(screen.getByRole('radio', { name: /Маркетинг/i }));

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/me/companies/10/palettes/active/',
        jsonPayload: { palette_id: 202 },
      });
    });
    expect(store.getState().orders.companyPalettes.activePaletteId).toBe(202);

    fireEvent.click(screen.getByRole('radio', { name: /По умолчанию/i }));

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/me/companies/10/palettes/active/',
        jsonPayload: { palette_id: null },
      });
    });
    expect(store.getState().orders.companyPalettes.activePaletteId).toBeNull();
  });

  it('opens colleague palette in read-only preview, inspects HEX, and applies it', async () => {
    mockBackgroundGet();
    const putSpy = jest.spyOn(SupersetClient, 'put').mockResolvedValue({
      json: { result: { active_palette_id: 202 } },
    } as any);

    const { store } = renderEditor();

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: Фирменная/i }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Посмотреть цвета: Маркетинг/i }),
    );

    expect(screen.getByText('Просмотр')).toBeInTheDocument();
    expect(screen.getByText('Автор: Иван Петров')).toBeInTheDocument();
    expect(screen.queryByLabelText('Название палитры')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Цвет 2: #00FF00' }));
    expect(screen.getByText('#00FF00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/me/companies/10/palettes/active/',
        jsonPayload: { palette_id: 202 },
      });
    });
    expect(store.getState().orders.companyPalettes.activePaletteId).toBe(202);
  });

  it('clones colleague palette from read-only preview into Editor View with overwrite warning', async () => {
    mockBackgroundGet();
    const savedPalette: CompanyPalette = {
      ...myPaletteFixture,
      colors: ['#FF0000', '#0000FF'],
    };
    const putSpy = jest.spyOn(SupersetClient, 'put').mockResolvedValue({
      json: {
        result: {
          my_palette: savedPalette,
          active_palette_id: 101,
        },
      },
    } as any);

    renderEditor();

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: Фирменная/i }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Посмотреть цвета: Маркетинг/i }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Взять за основу' }));

    expect(
      screen.getByText(/Сохранение заменит цвета вашей палитры «Фирменная»/i),
    ).toBeInTheDocument();
    expect(screen.getByText('3 / 20')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Стандартные цвета' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить цвет 2' }));
    expect(screen.getByText('2 / 20')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/me/companies/10/palettes/mine/',
        jsonPayload: {
          colors: ['#FF0000', '#0000FF'],
          is_shared: true,
          name: 'Фирменная',
          activate: true,
        },
      });
    });
  });

  it('creates my palette from Editor View with inline title and share switch via PUT /mine/', async () => {
    mockBackgroundGet(null, [colleaguePaletteFixture], null);
    const savedPalette: CompanyPalette = {
      id: 303,
      company_id: 10,
      owner_id: 1,
      owner_name: 'Текущий пользователь',
      name: 'Брендовая',
      colors: TEST_DEFAULT_PALETTE,
      is_shared: true,
      updated_at: '2026-12-02T00:00:00Z',
    };

    const putSpy = jest.spyOn(SupersetClient, 'put').mockResolvedValue({
      json: {
        result: {
          my_palette: savedPalette,
          active_palette_id: 303,
        },
      },
    } as any);

    const store = createTestStore({
      myPalette: null,
      activePaletteId: null,
      appliedSignature: null,
    });
    renderEditor(store);

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: По умолчанию/i }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Создать свою палитру/i }),
    );

    const nameInput = screen.getByLabelText('Название палитры');
    fireEvent.change(nameInput, { target: { value: 'Брендовая' } });

    const shareSwitch = screen.getByRole('switch', {
      name: 'Поделиться с коллегами',
    });
    fireEvent.click(shareSwitch);

    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/me/companies/10/palettes/mine/',
        jsonPayload: {
          colors: TEST_DEFAULT_PALETTE,
          is_shared: true,
          name: 'Брендовая',
          activate: true,
        },
      });
    });
    expect(store.getState().orders.companyPalettes.myPalette).toEqual(
      savedPalette,
    );
    expect(store.getState().orders.companyPalettes.activePaletteId).toBe(303);
  });

  it('warns when unsharing an already shared palette and activates on Save from Editor', async () => {
    mockBackgroundGet(myPaletteFixture, [colleaguePaletteFixture], 202);
    const updatedPalette: CompanyPalette = {
      ...myPaletteFixture,
      name: 'Личная',
      is_shared: false,
    };
    const putSpy = jest.spyOn(SupersetClient, 'put').mockResolvedValue({
      json: {
        result: {
          my_palette: updatedPalette,
          active_palette_id: 101,
        },
      },
    } as any);

    const store = createTestStore({
      myPalette: myPaletteFixture,
      activePaletteId: 202,
    });
    renderEditor(store);

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: Маркетинг/i }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Редактировать палитру' }),
    );

    const nameInput = screen.getByLabelText('Название палитры');
    fireEvent.change(nameInput, { target: { value: 'Личная' } });

    const shareSwitch = screen.getByRole('switch', {
      name: 'Поделиться с коллегами',
    });
    fireEvent.click(shareSwitch);
    expect(
      screen.getByText('Палитра пропадёт у коллег и сбросится на стандартную'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/me/companies/10/palettes/mine/',
        jsonPayload: {
          colors: myPaletteFixture.colors,
          is_shared: false,
          name: 'Личная',
          activate: true,
        },
      });
    });
    expect(store.getState().orders.companyPalettes.activePaletteId).toBe(101);
  });

  it('requires inline confirmation before deleting my palette via DELETE /mine/', async () => {
    mockBackgroundGet();
    const deleteSpy = jest.spyOn(SupersetClient, 'delete').mockResolvedValue({
      json: {
        result: {
          deleted: true,
          active_palette_id: null,
        },
      },
    } as any);

    const { store } = renderEditor();

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: Фирменная/i }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Редактировать палитру' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Удалить палитру' }));

    expect(deleteSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Удалить? Пропадёт у коллег')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith({
        endpoint: '/api/v1/me/companies/10/palettes/mine/',
      });
    });
    expect(store.getState().orders.companyPalettes.myPalette).toBeNull();
    expect(store.getState().orders.companyPalettes.activePaletteId).toBeNull();
  });

  it('blocks Create CTA and displays Retry banner when initial GET fails', async () => {
    jest
      .spyOn(SupersetClient, 'get')
      .mockRejectedValue(new Error('Network error'));
    const store = createTestStore({
      myPalette: null,
      sharedPalettes: [],
      activePaletteId: null,
      appliedSignature: null,
      loaded: false,
      error: true,
      loading: false,
    });
    renderEditor(store);

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: По умолчанию/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText('Не удалось загрузить палитры'),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: /Создать свою палитру/i }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Повторить' }),
    ).toBeInTheDocument();
  });

  it('ignores stale out-of-order getCompanyPalettes response for a previous company', async () => {
    jest.spyOn(SupersetClient, 'get').mockResolvedValue({
      json: {
        result: {
          my_palette: { ...myPaletteFixture, company_id: 99, id: 999 },
          shared_palettes: [],
          active_palette_id: 999,
        },
      },
    } as any);

    const store = createTestStore(
      { myPalette: null, sharedPalettes: [], activePaletteId: null },
      10,
    );

    await store.dispatch(getCompanyPalettes(99) as any);

    expect(store.getState().orders.companyPalettes.companyId).toBe(10);
    expect(store.getState().orders.companyPalettes.myPalette).toBeNull();
    expect(store.getState().orders.companyPalettes.activePaletteId).toBeNull();
  });

  it('disables create CTA and radio options while initial loading is in progress', () => {
    const putSpy = jest.spyOn(SupersetClient, 'put');
    mockBackgroundGet(null, [colleaguePaletteFixture], null);
    const store = createTestStore({
      myPalette: null,
      sharedPalettes: [colleaguePaletteFixture],
      activePaletteId: null,
      appliedSignature: null,
      loaded: false,
      loading: true,
    });
    renderEditor(store);

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: По умолчанию/i }),
    );

    expect(
      screen.getByRole('button', { name: /Создать свою палитру/i }),
    ).toBeDisabled();
    expect(screen.getByRole('radio', { name: /По умолчанию/i })).toBeDisabled();
    expect(putSpy).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent getCompanyPalettes dispatches for the same company', async () => {
    let resolveFetch!: (value: any) => void;
    const getSpy = jest.spyOn(SupersetClient, 'get').mockImplementation(
      () =>
        new Promise(resolve => {
          resolveFetch = resolve;
        }) as any,
    );

    const store = createTestStore(
      {
        companyId: null,
        myPalette: null,
        sharedPalettes: [],
        activePaletteId: null,
        appliedSignature: null,
        loaded: false,
        loading: false,
      },
      10,
    );

    const first = store.dispatch(getCompanyPalettes(10) as any);
    const second = store.dispatch(getCompanyPalettes(10) as any);

    expect(getSpy).toHaveBeenCalledTimes(1);

    resolveFetch({
      json: {
        result: {
          my_palette: myPaletteFixture,
          shared_palettes: [colleaguePaletteFixture],
          active_palette_id: 101,
        },
      },
    });

    await Promise.all([first, second]);
    expect(store.getState().orders.companyPalettes.loading).toBe(false);
    expect(store.getState().orders.companyPalettes.loaded).toBe(true);
    expect(store.getState().orders.companyPalettes.activePaletteId).toBe(101);
  });

  it('shows copied feedback only when clipboard copy succeeds', async () => {
    mockBackgroundGet(myPaletteFixture, [colleaguePaletteFixture], 101);
    const originalClipboard = navigator.clipboard;
    const originalExecCommand = document.execCommand;

    try {
      Object.defineProperty(navigator, 'clipboard', {
        value: undefined,
        configurable: true,
      });
      document.execCommand = jest.fn(() => false);

      const store = createTestStore({
        myPalette: myPaletteFixture,
        sharedPalettes: [colleaguePaletteFixture],
        activePaletteId: 101,
      });
      renderEditor(store);

      fireEvent.click(
        screen.getByRole('button', { name: /Палитра компании: Фирменная/i }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: /Посмотреть цвета: Маркетинг/i }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Цвет 1: #FF0000' }));

      await waitFor(() => {
        expect(screen.getByText('#FF0000')).toBeInTheDocument();
      });
      expect(screen.queryByText('Скопировано')).not.toBeInTheDocument();

      const writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });
      fireEvent.click(screen.getByRole('button', { name: 'Цвет 2: #00FF00' }));

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith('#00FF00');
        expect(screen.getByText('Скопировано')).toBeInTheDocument();
      });
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        configurable: true,
      });
      document.execCommand = originalExecCommand;
    }
  });

  it('shows disabled active button in preview, exits on Escape from document, and auto-exits when palette disappears', async () => {
    const getSpy = mockBackgroundGet(
      myPaletteFixture,
      [colleaguePaletteFixture],
      202,
    );
    const store = createTestStore({
      myPalette: myPaletteFixture,
      sharedPalettes: [colleaguePaletteFixture],
      activePaletteId: 202,
    });
    renderEditor(store);

    fireEvent.click(
      screen.getByRole('button', { name: /Палитра компании: Маркетинг/i }),
    );
    await waitFor(() => {
      expect(store.getState().orders.companyPalettes.loading).toBe(false);
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Посмотреть цвета: Маркетинг/i }),
    );

    expect(screen.getByRole('button', { name: 'Активна' })).toBeDisabled();

    // Escape works even when focus is on document.body
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Просмотр')).not.toBeInTheDocument();

    // Re-open preview, then simulate background refresh where colleague unshared the palette
    fireEvent.click(
      screen.getByRole('button', { name: /Посмотреть цвета: Маркетинг/i }),
    );
    expect(screen.getByText('Просмотр')).toBeInTheDocument();

    getSpy.mockResolvedValueOnce({
      json: {
        result: {
          my_palette: myPaletteFixture,
          shared_palettes: [],
          active_palette_id: null,
        },
      },
    } as any);
    await store.dispatch(getCompanyPalettes(10) as any);

    await waitFor(() => {
      expect(screen.queryByText('Просмотр')).not.toBeInTheDocument();
    });
  });

  it('ignores a slow getCompanyPalettes that resolves after a newer active palette PUT', async () => {
    let resolveSlowGet!: (value: any) => void;
    jest.spyOn(SupersetClient, 'get').mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveSlowGet = resolve;
        }) as any,
    );
    jest.spyOn(SupersetClient, 'put').mockResolvedValueOnce({
      json: {
        result: {
          active_palette_id: null,
        },
      },
    } as any);

    const store = createTestStore({
      myPalette: myPaletteFixture,
      sharedPalettes: [colleaguePaletteFixture],
      activePaletteId: 101,
    });

    const slowGetPromise = store.dispatch(getCompanyPalettes(10) as any);
    await store.dispatch(
      selectActiveCompanyPalette({ companyId: 10, paletteId: null }) as any,
    );
    expect(store.getState().orders.companyPalettes.activePaletteId).toBeNull();

    resolveSlowGet({
      json: {
        result: {
          my_palette: myPaletteFixture,
          shared_palettes: [colleaguePaletteFixture],
          active_palette_id: 101,
        },
      },
    });
    await slowGetPromise;

    expect(store.getState().orders.companyPalettes.activePaletteId).toBeNull();
  });
});
