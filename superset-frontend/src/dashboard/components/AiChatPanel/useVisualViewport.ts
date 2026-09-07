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
import { useLayoutEffect, useState } from 'react';
import isNarrowScreen from 'src/dashboard/util/isNarrowScreen';

// защита от абсурдного множителя, если браузер отдаст масштаб около нуля
const MAX_ZOOM_OUT = 4;

/** масштаб устройства для содержимого мобильных элементов ИИ-чата */
export const ZOOM_OUT_VAR = '--ai-chat-zoom-out';

export type VisualBox = {
  width: number;
  height: number;
  offsetLeft: number;
  offsetTop: number;
  scale: number;
};

// Видимая область экрана. visualViewport знает про зум и открытую клавиатуру,
// а vw/vh считаются от layout viewport: без viewport-меты телефон верстает
// страницу в 980px и показывает её в масштабе ~0.4, поэтому «100vw» — это не
// ширина экрана, и элемент, натянутый на vw/vh, вылезает за видимую область.
function readVisualBox(): VisualBox {
  const vv = window.visualViewport;
  if (!vv) {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    };
  }
  return {
    width: vv.width,
    height: vv.height,
    offsetLeft: vv.offsetLeft,
    offsetTop: vv.offsetTop,
    scale: vv.scale || 1,
  };
}

// во сколько раз браузер ужал страницу: в этом же масштабе нарисованы её
// элементы, поэтому на него домножается всё, что должно читаться на телефоне
export function zoomOutFor(scale: number): number {
  return Math.min(Math.max(1 / scale, 1), MAX_ZOOM_OUT);
}

/**
 * Видимая область экрана и признак узкого экрана — для элементов, которые
 * позиционируются по экрану, а не по раскладке страницы.
 *
 * Пока `active` ложно, подписки нет: следить не за чем, а геометрия всё равно
 * читается заново, когда элемент возвращается на экран.
 */
export function useVisualViewport(active: boolean): {
  narrow: boolean;
  box: VisualBox;
} {
  const [narrow, setNarrow] = useState(isNarrowScreen);
  const [box, setBox] = useState(readVisualBox);

  // видимая область меняется от зума, поворота экрана и открытия клавиатуры;
  // scroll — это панорамирование увеличенной страницы (меняются offset'ы).
  // layout-эффект: геометрия считается до отрисовки, иначе первый кадр после
  // возврата элемента на экран рисуется по устаревшим размерам
  useLayoutEffect(() => {
    if (!active) return undefined;
    let frame: number | null = null;
    const sync = () => {
      frame = null;
      setNarrow(isNarrowScreen());
      setBox(prev => {
        const next = readVisualBox();
        return prev.width === next.width &&
          prev.height === next.height &&
          prev.offsetLeft === next.offsetLeft &&
          prev.offsetTop === next.offsetTop &&
          prev.scale === next.scale
          ? prev
          : next;
      });
    };
    // события зума и панорамирования сыплются чаще кадра, а перерисовка
    // чаще кадра всё равно не видна
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(sync);
    };
    sync();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [active]);

  return { narrow, box };
}
