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
import { fireEvent, render, screen } from 'spec/helpers/testing-library';
import userEvent from '@testing-library/user-event';
import { Tree } from '.';

// without this mock @superset-ui/core fails to load: import cycle through query/index.ts
jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({ externalCodesApplier: jest.fn() }),
);

const data = [
  {
    key: 'folder',
    title: 'Folder',
    checkable: false,
    selectable: false,
    children: [{ key: 'fact', title: 'Fact one' }],
  },
  {
    key: 'parent',
    title: 'Market parent',
    children: [{ key: 'child', title: 'Market child' }],
  },
  { key: 'leaf', title: 'Market leaf' },
];

const renderTree = (props: Partial<React.ComponentProps<typeof Tree>> = {}) => {
  const handleCheck = jest.fn();
  const onNodeMenuSelect = jest.fn();
  const view = render(
    <Tree
      initialData={data as any}
      checkable
      checkStrictly
      checkedKeys={[]}
      handleCheck={handleCheck}
      onNodeMenuSelect={onNodeMenuSelect}
      {...props}
    />,
  );
  return { ...view, handleCheck, onNodeMenuSelect };
};

const checkInfo = (checked: boolean, key: string) =>
  expect.objectContaining({
    checked,
    node: expect.objectContaining({ key }),
  });

test('clicking a leaf title checks the leaf', () => {
  const { handleCheck } = renderTree();
  userEvent.click(screen.getByText('Market leaf'));
  expect(handleCheck).toHaveBeenCalledTimes(1);
  expect(handleCheck).toHaveBeenCalledWith(
    expect.anything(),
    checkInfo(true, 'leaf'),
  );
});

test('clicking the title of a checked leaf unchecks it', () => {
  const { handleCheck } = renderTree({ checkedKeys: ['leaf'] as any });
  userEvent.click(screen.getByText('Market leaf'));
  expect(handleCheck).toHaveBeenCalledTimes(1);
  expect(handleCheck).toHaveBeenCalledWith(
    expect.anything(),
    checkInfo(false, 'leaf'),
  );
});

test('clicking the row wrapper outside the text checks the node', () => {
  const { handleCheck } = renderTree();
  const wrapper = screen
    .getByText('Market leaf')
    .closest('.ant-tree-node-content-wrapper') as HTMLElement;
  userEvent.click(wrapper);
  expect(handleCheck).toHaveBeenCalledWith(
    expect.anything(),
    checkInfo(true, 'leaf'),
  );
});

test('a clicked row does not stay selected', () => {
  const { container } = renderTree();
  userEvent.click(screen.getByText('Market leaf'));
  expect(container.querySelector('.ant-tree-node-selected')).toBeNull();
});

test('clicking a parent title checks only the parent and does not expand it', () => {
  const { handleCheck } = renderTree();
  userEvent.click(screen.getByText('Market parent'));
  expect(handleCheck).toHaveBeenCalledTimes(1);
  expect(handleCheck).toHaveBeenCalledWith(
    expect.anything(),
    checkInfo(true, 'parent'),
  );
  expect(screen.queryByText('Market child')).not.toBeInTheDocument();
});

test('clicking a non-checkable folder does nothing', () => {
  const { handleCheck } = renderTree();
  userEvent.click(screen.getByText('Folder'));
  userEvent.click(
    screen
      .getByText('Folder')
      .closest('.ant-tree-node-content-wrapper') as HTMLElement,
  );
  expect(handleCheck).not.toHaveBeenCalled();
  expect(screen.queryByText('Fact one')).not.toBeInTheDocument();
});

test('clicking a checkbox checks the node exactly once', () => {
  const { container, handleCheck } = renderTree();
  const row = screen.getByText('Market leaf').closest('.ant-tree-treenode');
  userEvent.click(row?.querySelector('.ant-tree-checkbox') as HTMLElement);
  expect(handleCheck).toHaveBeenCalledTimes(1);
  expect(handleCheck).toHaveBeenCalledWith(
    expect.anything(),
    checkInfo(true, 'leaf'),
  );
  expect(container.querySelector('.ant-tree-node-selected')).toBeNull();
});

test('the node menu icon, its items and its edges do not check the node', () => {
  const { handleCheck, onNodeMenuSelect } = renderTree({
    withNodeMenu: true,
  });
  const leafRow = screen.getByText('Market leaf').closest('.ant-tree-treenode');
  userEvent.click(
    leafRow?.querySelector('[aria-label="more-horiz"]') as HTMLElement,
  );
  expect(handleCheck).not.toHaveBeenCalled();

  expect(document.querySelector('.ant-dropdown')).not.toHaveClass(
    'ant-dropdown-hidden',
  );
  fireEvent.click(document.querySelector('.ant-dropdown-menu') as HTMLElement);
  expect(handleCheck).not.toHaveBeenCalled();

  userEvent.click(screen.getByText('All at current level'));
  expect(onNodeMenuSelect).toHaveBeenCalledTimes(1);
  expect(handleCheck).not.toHaveBeenCalled();
});

// jsdom does not lay out widths, so the full-width row is checked via the class that stretches it
test('node rows are stretched to the full tree width', () => {
  const { container } = renderTree();
  expect(container.querySelector('.ant-tree')).toHaveClass(
    'ant-tree-block-node',
  );
});

test('clicking the search-highlighted part of a title checks the node', () => {
  const { handleCheck } = renderTree({ withSearch: true });
  userEvent.type(screen.getByPlaceholderText('Search'), 'leaf{enter}');
  const highlighted = screen.getByText('leaf');
  expect(highlighted).toHaveStyle({ fontWeight: 'bold' });
  userEvent.click(highlighted);
  expect(handleCheck).toHaveBeenCalledTimes(1);
  expect(handleCheck).toHaveBeenCalledWith(
    expect.anything(),
    checkInfo(true, 'leaf'),
  );
});
