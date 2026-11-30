import React, { useState } from 'react';
import { render, screen } from 'spec/helpers/testing-library';
import userEvent from '@testing-library/user-event';
import { ProductDictOption } from 'src/dashboard/features/selectors/types';
import ProductTree from './ProductTree';

// without this mock @superset-ui/core fails to load: import cycle through query/index.ts
jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({ externalCodesApplier: jest.fn() }),
);
// preamble reconfigures translations with an empty language pack and t() throws
jest.mock('src/preamble', () => ({ theme: {} }));

const products = [
  { key: 'x', title: 'Product X' },
  { key: 'y', title: 'Product Y' },
] as ProductDictOption[];

const Wrapper = ({
  maxQuantity = 10,
  isEditMode = false,
  initialChecked = [],
  searchQuery = '',
}: {
  maxQuantity?: number;
  isEditMode?: boolean;
  initialChecked?: ProductDictOption[];
  searchQuery?: string;
}) => {
  const [checkedData, setCheckedData] = useState(initialChecked);
  return (
    <ProductTree
      selectionInfo={{ maxQuantity, selectedDataCount: checkedData.length }}
      mode="advanced"
      formatTitle={value => value}
      treeData={products}
      setCurrentProductId={() => {}}
      checkedData={checkedData}
      setCheckedData={setCheckedData}
      chosenItems={[]}
      searchQuery={searchQuery}
      setSearchQuery={() => {}}
      isEditMode={isEditMode}
    />
  );
};

const rowCheckbox = (title: string) =>
  screen
    .getByText(title)
    .parentElement?.querySelector('input[type="checkbox"]') as HTMLInputElement;

test('clicking a product title checks it and clicking again unchecks it', () => {
  render(<Wrapper />);
  expect(screen.getByText('0/2')).toBeInTheDocument();
  expect(screen.getByText('Product Y')).toHaveStyle({ cursor: 'pointer' });

  userEvent.click(screen.getByText('Product Y'));
  expect(screen.getByText('1/2')).toBeInTheDocument();
  expect(rowCheckbox('Product Y')).toBeChecked();

  userEvent.click(screen.getByText('Product Y'));
  expect(screen.getByText('0/2')).toBeInTheDocument();
  expect(rowCheckbox('Product Y')).not.toBeChecked();
});

test('at the selection limit clicking a checked title unchecks it', () => {
  render(<Wrapper maxQuantity={1} initialChecked={[products[0]]} />);
  expect(screen.getByText('1/2')).toBeInTheDocument();

  userEvent.click(screen.getByText('Product X'));
  expect(screen.getByText('0/2')).toBeInTheDocument();
  expect(rowCheckbox('Product X')).not.toBeChecked();
});

test('at the selection limit clicking an unchecked title does nothing', () => {
  render(<Wrapper maxQuantity={1} initialChecked={[products[0]]} />);

  userEvent.click(screen.getByText('Product Y'));
  expect(screen.getByText('1/2')).toBeInTheDocument();
  expect(rowCheckbox('Product Y')).not.toBeChecked();
});

test('in edit mode clicking a title does nothing', () => {
  render(<Wrapper isEditMode />);
  expect(screen.getByText('Product Y')).not.toHaveStyle({ cursor: 'pointer' });

  userEvent.click(screen.getByText('Product Y'));
  expect(screen.getByText('0/2')).toBeInTheDocument();
  expect(rowCheckbox('Product Y')).not.toBeChecked();
});

// jsdom does not lay out widths, so the full-width title is checked via its flex style
test.each([false, true])(
  'the title stretches to the row end (edit mode: %s)',
  isEditMode => {
    render(<Wrapper isEditMode={isEditMode} />);
    expect(screen.getByText('Product Y')).toHaveStyle({ flex: '1' });
  },
);

test('clicking a checkbox toggles it exactly once', () => {
  render(<Wrapper />);

  userEvent.click(rowCheckbox('Product Y'));
  expect(screen.getByText('1/2')).toBeInTheDocument();
  expect(rowCheckbox('Product Y')).toBeChecked();
});

test('clicking the search-highlighted part of a title checks it', () => {
  render(<Wrapper searchQuery="Y" />);
  const highlighted = screen.getByText('Y');
  userEvent.click(highlighted);
  expect(screen.getByText('1/2')).toBeInTheDocument();
  expect(
    highlighted
      .closest('div')
      ?.parentElement?.querySelector('input[type="checkbox"]'),
  ).toBeChecked();
});
