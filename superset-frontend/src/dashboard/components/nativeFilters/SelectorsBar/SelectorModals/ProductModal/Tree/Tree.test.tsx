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
import { render, screen } from 'spec/helpers/testing-library';
import userEvent from '@testing-library/user-event';
import { Tree } from '.';

// without this mock @superset-ui/core fails to load: import cycle through query/index.ts
jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({ externalCodesApplier: jest.fn() }),
);

const data = [
  {
    key: 'parent',
    title: 'Product parent',
    children: [{ key: 'child', title: 'Product child' }],
  },
  { key: 'leaf', title: 'Product leaf' },
];

test('clicking a node title checks the node', () => {
  const handleCheck = jest.fn();
  render(
    <Tree
      initialData={data as any}
      checkable
      checkStrictly
      checkedKeys={[]}
      handleCheck={handleCheck}
    />,
  );
  userEvent.click(screen.getByText('Product leaf'));
  expect(handleCheck).toHaveBeenCalledTimes(1);
  expect(handleCheck).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      checked: true,
      node: expect.objectContaining({ key: 'leaf' }),
    }),
  );
});

// jsdom does not lay out widths, so the full-width row is checked via the class that stretches it
test('node rows are stretched to the full tree width', () => {
  const { container } = render(
    <Tree initialData={data as any} checkable checkedKeys={[]} />,
  );
  expect(container.querySelector('.ant-tree')).toHaveClass(
    'ant-tree-block-node',
  );
});

test('clicking a node title does nothing when the tree is not checkable', () => {
  const handleCheck = jest.fn();
  render(
    <Tree
      initialData={data as any}
      checkable={false}
      checkStrictly
      checkedKeys={[]}
      handleCheck={handleCheck}
    />,
  );
  userEvent.click(screen.getByText('Product leaf'));
  expect(handleCheck).not.toHaveBeenCalled();
});

test('clicking the "Show more" row does not check anything', () => {
  const handleCheck = jest.fn();
  const manyLeaves = Array.from({ length: 201 }, (_, i) => ({
    key: `leaf-${i}`,
    title: `Product ${i}`,
  }));
  render(
    <Tree
      initialData={manyLeaves as any}
      checkable
      checkStrictly
      withPagination
      checkedKeys={[]}
      handleCheck={handleCheck}
    />,
  );
  const showMore = screen.getByText('Show more');
  userEvent.click(
    showMore.closest('.ant-tree-node-content-wrapper') as HTMLElement,
  );
  userEvent.click(showMore);
  expect(handleCheck).not.toHaveBeenCalled();
});
