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

import { css, styled } from '@superset-ui/core';

export const Styles = styled.div`
  ${({ theme, isDashboardEditMode, disableLineWrap }) => css`
    table.pvtTable {
      position: ${isDashboardEditMode ? 'inherit' : 'relative'};
      width: calc(100% - ${theme.gridUnit}px);
      font-size: ${theme.typography.sizes.s}px;
      text-align: left;
      margin: ${theme.gridUnit}px;
      border-collapse: separate;
      font-family: ${theme.typography.families.sansSerif};
      line-height: 1.4;
    }

    table.pvtTable th.pvtColAxisLabel {
      /* width:0 + nowrap forces column to content size under table shrink */
      width: 0;
      white-space: nowrap;
      vertical-align: top;
    }

    table.pvtTable th.pvtColAxisLabel .pvtColAxisLabelInner {
      display: inline-block;
      white-space: nowrap;
      min-width: max-content;
    }

    table.pvtTable th.pvtColAxisLabel .toggle-wrapper,
    table.pvtTable th.pvtColAxisLabel .toggle-wrapper > .toggle-val {
      white-space: nowrap;
      overflow-wrap: normal;
      word-break: normal;
    }

    table thead {
      z-index: 6;
    }

    table tbody {
      z-index: 2;
    }

    table tbody tr {
      font-feature-settings: 'tnum' 1;
    }

    table.pvtTable thead tr th.pvtColLabel {
      position: ${isDashboardEditMode ? 'relative' : 'sticky'};
    }

    table.pvtTable thead tr th,
    table.pvtTable tbody tr th {
      background-color: ${theme.colors.grayscale.light5};
      border-top: 1px solid ${theme.colors.grayscale.light2};
      border-left: 1px solid ${theme.colors.grayscale.light2};
      font-size: ${theme.typography.sizes.s}px;
      padding: ${theme.gridUnit}px;
      font-weight: ${theme.typography.weights.normal};
    }

    table.pvtTable thead tr th {
      font-weight: ${theme.typography.weights.bold};
      vertical-align: top;
      ${!isDashboardEditMode &&
      css`
        position: sticky;
        top: var(--header-row-top, 0px);
        z-index: 5;
      `}
    }

    table.pvtTable tbody tr.pvtRowTotals {
      position: ${isDashboardEditMode ? 'inherit' : 'sticky'};
      bottom: 0;
    }

    table.pvtTable thead tr:last-of-type th,
    table.pvtTable thead tr:first-of-type th.pvtTotalLabel,
    table.pvtTable thead tr:nth-last-of-type(2) th.pvtColLabel,
    table.pvtTable thead th.pvtSubtotalLabel,
    table.pvtTable tbody tr:last-of-type th,
    table.pvtTable tbody tr:last-of-type td,
    table.pvtTable tbody tr th.pvtRowSpanEnd {
      border-bottom: 1px solid ${theme.colors.grayscale.light2};
    }

    table.pvtTable
      thead
      tr:last-of-type:not(:only-child)
      th.pvtAxisLabel
      ~ th.pvtColLabel,
    table.pvtTable tbody tr:first-of-type th,
    table.pvtTable tbody tr:first-of-type td {
      border-top: none;
    }

    table.pvtTable tbody tr td:last-of-type,
    table.pvtTable thead tr th:last-of-type:not(.pvtSubtotalLabel) {
      border-right: 1px solid ${theme.colors.grayscale.light2};
    }

    table.pvtTable
      thead
      tr:last-of-type:not(:only-child)
      th.pvtAxisLabel
      + .pvtTotalLabel {
      border-right: none;
    }

    table.pvtTable tr th.active {
      background-color: ${theme.colors.primary.light3};
    }

    table.pvtTable .pvtTotalLabel {
      text-align: right;
      font-weight: ${theme.typography.weights.bold};
    }

    table.pvtTable .pvtSubtotalLabel {
      font-weight: ${theme.typography.weights.bold};
    }

    table.pvtTable tbody tr td {
      color: ${theme.colors.primary.dark2};
      padding: ${theme.gridUnit}px;
      background-color: ${theme.colors.grayscale.light5};
      border-top: 1px solid ${theme.colors.grayscale.light2};
      border-left: 1px solid ${theme.colors.grayscale.light2};
      vertical-align: top;
      text-align: right;
    }

    table.pvtTable tbody tr th.pvtRowLabel {
      vertical-align: baseline;
    }

    table.pvtTable tbody tr.pvtRowOdd th,
    table.pvtTable tbody tr.pvtRowOdd td {
      background-color: ${theme.colors.grayscale.light5};
    }

    table.pvtTable tbody tr.pvtRowEven th,
    table.pvtTable tbody tr.pvtRowEven td {
      background-color: ${theme.colors.grayscale.light6};
    }

    .pvtTotal,
    .pvtGrandTotal {
      font-weight: ${theme.typography.weights.bold};
    }

    table.pvtTable tbody tr td.pvtRowTotal {
      vertical-align: middle;
    }

    /* display задаётся здесь, а не inline-стилем: без переноса строк
       обёртка в tbody становится flex, иначе многоточие не работает */
    .toggle-wrapper {
      display: block;
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    .toggle-wrapper > .toggle-val {
      white-space: normal;
    }

    .toggle {
      padding-right: ${theme.gridUnit}px;
      cursor: pointer;
    }

    .pvtSortIcon {
      display: inline-flex;
      flex-direction: column;
      gap: 1px;
      color: ${theme.colors.grayscale.light1};
      font-size: ${theme.typography.sizes.s}px;
      line-height: 1;
      margin-left: 0;
      opacity: 0.5;
    }

    .pvtSortIcon .anticon {
      margin-bottom: -6px;
      color: ${theme.colors.grayscale.light2};
    }

    .pvtSortIcon .active {
      color: ${theme.colors.grayscale.dark1};
    }

    .hoverable:hover {
      background-color: ${theme.colors.primary.light4};
      cursor: pointer;
    }

    .vertical-header {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      max-height: 120px;
    }

    .horizontal-header {
    }

    .header-cell {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8px 4px;
      min-height: var(--pivot-header-height, 64px);
      width: fit-content;
      margin: 0 auto;
    }

    .pivot-header-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      width: 100%;
    }

    .pivot-rotated-header {
      position: static;
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      white-space: pre-line;
      overflow: hidden;
      text-overflow: ellipsis;
      width: auto;
      text-align: center;
      max-height: var(--pivot-header-height, 120px);
    }

    ${disableLineWrap &&
    css`
      table.pvtTable tbody th,
      table.pvtTable tbody td {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 0;
      }
      table.pvtTable tbody .toggle-wrapper {
        display: flex;
        align-items: center;
        min-width: 0;
        white-space: nowrap;
        overflow-wrap: normal;
        word-break: normal;
        gap: 4px;
      }
      table.pvtTable tbody .toggle-wrapper > .toggle-val {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
        flex: 1;
      }
      table.pvtTable tbody .toggle {
        flex: none;
      }
    `}
  `}
`;
