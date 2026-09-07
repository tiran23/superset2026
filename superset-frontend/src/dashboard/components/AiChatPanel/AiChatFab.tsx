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
import { useDispatch, useSelector } from 'react-redux';
import { css, keyframes, styled, t } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import { RootState } from 'src/dashboard/types';
import { toggleAiChat } from 'src/dashboard/actions/aiChat';
import {
  useVisualViewport,
  zoomOutFor,
  ZOOM_OUT_VAR,
} from './useVisualViewport';

// Точка привязки — правый нижний угол ВИДИМОЙ области экрана (от visualViewport:
// vw/vh считаются от layout viewport, а он на телефоне больше экрана). Координаты
// остаются в layout-пикселях, поэтому масштаб устройства живёт на самой кнопке:
// zoom на позиционируемом элементе умножил бы и координаты.
const FabAnchor = styled.div`
  position: fixed;
  width: 0;
  height: 0;
  /* как у шторки — выше панели фильтров (101); вместе они не показываются */
  z-index: 102;
`;

const appear = keyframes`
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
`;

const FabButton = styled.button`
  ${({ theme }) => css`
    position: absolute;
    right: 16px;
    bottom: 16px;
    zoom: var(${ZOOM_OUT_VAR}, 1);
    display: flex;
    align-items: center;
    gap: 8px;
    height: 56px;
    padding: 0 20px;
    border: none;
    border-radius: 28px;
    /* белый по primary.base — контраст 2.9:1, для подписи мало */
    background-color: ${theme.colors.primary.dark2};
    color: ${theme.colors.grayscale.light5};
    font-size: ${theme.typography.sizes.l}px;
    font-weight: ${theme.typography.weights.bold};
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    box-shadow: 0 0 ${theme.gridUnit * 3}px ${theme.colors.grayscale.light1};

    &:active {
      background-color: ${theme.colors.primary.dark1};
    }
    &:focus-visible {
      outline: 2px solid ${theme.colors.primary.light1};
      outline-offset: 2px;
    }

    @media (prefers-reduced-motion: no-preference) {
      animation: ${appear} 180ms ease-out;
    }
  `}
`;

/**
 * Вход в чат на узком экране. Кнопка «Чат» в шапке дашборда на телефоне
 * занимает около 43×13 физических пикселей — пальцем в неё не попасть, поэтому
 * при закрытом чате внизу видимой области лежит крупная кнопка-«таблетка».
 */
export default function AiChatFab() {
  const dispatch = useDispatch();
  const open = useSelector<RootState, boolean>(state => state.aiChat.open);
  // за видимой областью следим, только пока кнопка на экране
  const { narrow, box } = useVisualViewport(!open);

  if (open || !narrow) {
    return null;
  }

  return (
    <FabAnchor
      style={
        {
          left: box.offsetLeft + box.width,
          top: box.offsetTop + box.height,
          [ZOOM_OUT_VAR]: zoomOutFor(box.scale).toFixed(2),
        } as React.CSSProperties
      }
    >
      <FabButton
        type="button"
        onClick={() => dispatch(toggleAiChat(true))}
        data-test="ai-chat-fab"
      >
        <Icons.Bolt iconSize="l" aria-hidden />
        {t('Ask AI')}
      </FabButton>
    </FabAnchor>
  );
}
