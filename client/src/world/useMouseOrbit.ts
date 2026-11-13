import { useEffect, useLayoutEffect, useRef } from 'react';

export function useMouseOrbit(
  canvas: HTMLCanvasElement, enabled: boolean, onDrag: (dx: number, dy: number) => void,
) {
  const callback = useRef(onDrag);
  useLayoutEffect(() => { callback.current = onDrag; }, [onDrag]);

  useEffect(() => {
    if (!enabled) return;
    const previousCursor = canvas.style.cursor;
    canvas.style.cursor = 'grab';
    let pointer: number | null = null;
    let x = 0, y = 0;
    let dragging = false;
    let suppressClick = false;

    function release() {
      const id = pointer;
      pointer = null;
      dragging = false;
      canvas.style.cursor = 'grab';
      if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    function down(event: PointerEvent) {
      if (pointer === null) suppressClick = false;
      if (event.pointerType !== 'mouse' || event.button !== 0 || pointer !== null) return;
      canvas.setPointerCapture(event.pointerId);
      pointer = event.pointerId;
      x = event.clientX;
      y = event.clientY;
    }
    function move(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      if ((event.buttons & 1) === 0) { release(); return; }
      const dx = event.clientX - x, dy = event.clientY - y;
      // Leave a small dead zone for ordinary clicks. Once dragging, retain every pixel.
      if (!dragging && Math.hypot(dx, dy) < 3) return;
      dragging = true;
      canvas.style.cursor = 'grabbing';
      x = event.clientX;
      y = event.clientY;
      callback.current(dx, dy);
    }
    function end(event: PointerEvent) {
      if (event.pointerId === pointer) {
        suppressClick = event.type === 'pointerup' && dragging;
        release();
      }
    }
    function click(event: MouseEvent) {
      // A drag can finish at its starting pixel; Fiber's click delta would then be zero.
      if (suppressClick && event.button === 0 && event.detail > 0) {
        suppressClick = false;
        event.stopImmediatePropagation();
      }
    }
    canvas.addEventListener('click', click, true);
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture', end);
    window.addEventListener('blur', release);
    return () => {
      canvas.removeEventListener('click', click, true);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('pointercancel', end);
      canvas.removeEventListener('lostpointercapture', end);
      window.removeEventListener('blur', release);
      release();
      canvas.style.cursor = previousCursor;
    };
  }, [canvas, enabled]);
}
