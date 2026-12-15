/*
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

export default styled.div<{
  pinFirstCol?: boolean;
  pinFirstRow?: boolean;
  disableLineWrap?: boolean;
}>`
  ${({ theme, pinFirstCol, pinFirstRow, disableLineWrap }) => css`
    table {
      width: 100%;
      min-width: auto;
      max-width: none;
      margin: 0;
    }

    th,
    td {
      min-width: 4.3em;
    }

    tbody > tr {
      background: ${theme.colors.grayscale.light5};
    }

    thead > tr > th,
    .table > thead > tr > th {
      padding-right: 0;
      position: relative;
      background: ${theme.colors.grayscale.light5};
      text-align: left;
      vertical-align: top;
    }
    th svg {
      color: ${theme.colors.grayscale.light2};
      margin: ${theme.gridUnit / 2}px;
    }
    th.is-sorted svg {
      color: ${theme.colors.grayscale.base};
    }
    .table > tbody > tr:first-of-type > td,
    .table > tbody > tr:first-of-type > th {
      border-top: 0;
    }

    .table > tbody tr td {
      font-feature-settings: 'tnum' 1;
    }

    .dt-controls {
      padding-bottom: 0.65em;
    }
    .dt-metric {
      text-align: right;
    }
    .dt-totals {
      font-weight: ${theme.typography.weights.bold};
    }
    .dt-is-null {
      color: ${theme.colors.grayscale.light1};
    }
    td.dt-is-filter {
      cursor: pointer;
    }
    td.dt-is-filter:hover {
      background-color: ${theme.colors.secondary.light4};
    }
    td.dt-is-active-filter,
    td.dt-is-active-filter:hover {
      background-color: ${theme.colors.secondary.light3};
    }

    .dt-global-filter {
      float: right;
    }

    .dt-truncate-cell {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dt-truncate-cell:hover {
      overflow: visible;
      white-space: normal;
      height: auto;
    }

    th.dt-custom-width,
    td.dt-custom-width {
      padding-left: ${theme.gridUnit / 2}px;
      padding-right: ${theme.gridUnit / 2}px;
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: normal;
      vertical-align: top;
    }

    /* Ячейке ручной колонки снимаем общий минимум 4.3em: колонку держит
       min-width заголовка из inline-стиля, а он равен точной ширине. */
    td.dt-custom-width {
      min-width: 0 !important;
    }

    ${pinFirstCol &&
    css`
      thead > tr > :first-child,
      tbody > tr > :first-child,
      tfoot > tr > :first-child,
      .table > thead > tr > th:first-child,
      .table > tbody > tr > td:first-child,
      .table > tbody > tr > th:first-child,
      .table > tfoot > tr > td:first-child,
      .table > tfoot > tr > th:first-child {
        position: sticky;
        left: 0;
      }

      thead > tr > :first-child,
      .table > thead > tr > th:first-child {
        z-index: 3;
        background: ${theme.colors.grayscale.light5};
      }

      tbody > tr > :first-child,
      tfoot > tr > :first-child,
      .table > tbody > tr > :first-child,
      .table > tfoot > tr > :first-child {
        z-index: 2;
        background: inherit;
      }
    `}

    ${pinFirstRow &&
    css`
      tbody > tr:first-of-type {
        position: sticky;
        top: 0;
        z-index: 3;
      }
    `}

    .dt-pagination {
      text-align: right;
      /* use padding instead of margin so clientHeight can capture it */
      padding-top: 0.5em;
    }
    .dt-pagination .pagination {
      margin: 0;
    }

    .pagination > li > span.dt-pagination-ellipsis:focus,
    .pagination > li > span.dt-pagination-ellipsis:hover {
      background: ${theme.colors.grayscale.light5};
    }

    .dt-no-results {
      text-align: center;
      padding: 1em 0.6em;
    }

    ${disableLineWrap &&
    css`
      table {
        table-layout: fixed;
      }
      .dt-no-wrap-cell {
        display: block;
        max-width: 100%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      th .dt-no-wrap-cell {
        min-width: 0;
      }
    `}
  `}
`;
