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

const renderTree = () => {
  const handleCheck = jest.fn();
  render(
    <Tree
      initialData={
        [{ key: 'fact', title: 'Fact one', tooltip: 'Full fact name' }] as any
      }
      checkable
      checkStrictly
      checkedKeys={[]}
      handleCheck={handleCheck}
    />,
  );
  return handleCheck;
};

const getNodeWrapper = () =>
  screen
    .getByText('Fact one')
    .closest('.ant-tree-node-content-wrapper') as HTMLElement;

const showTooltip = async () => {
  userEvent.hover(screen.getByText('Fact one'));
  return screen.findByText('Full fact name', {}, { timeout: 3000 });
};

test('click inside the tooltip popup does not reach the tree node', async () => {
  const handleCheck = renderTree();
  const tooltipText = await showTooltip();

  // checked after each click: a second click would toggle the selection back
  userEvent.click(tooltipText);
  expect(getNodeWrapper()).not.toHaveClass('ant-tree-node-selected');

  userEvent.click(document.querySelector('.ant-tooltip-inner') as HTMLElement);
  expect(getNodeWrapper()).not.toHaveClass('ant-tree-node-selected');

  expect(handleCheck).not.toHaveBeenCalled();
});

test('click on the title with a tooltip still reaches the tree node', async () => {
  const handleCheck = renderTree();
  await showTooltip();

  userEvent.click(screen.getByText('Fact one'));

  // a selectable tree selects the node on a title click, a non-selectable one toggles its check
  const selected = getNodeWrapper().classList.contains(
    'ant-tree-node-selected',
  );
  expect(selected || handleCheck.mock.calls.length > 0).toBe(true);
});
