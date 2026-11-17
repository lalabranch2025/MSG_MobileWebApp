import { useEffect, useLayoutEffect, useRef } from 'react';

export function usePointerLook(
  canvas: HTMLCanvasElement, enabled: boolean, onDrag: (dx: number, dy: number, pointerType: string) => void,
) {
  const callback = useRef(onDrag);
  useLayoutEffect(() => { callback.current = onDrag; }, [onDrag]);

  useEffect(() => {
    if (!enabled) return;
    const previousCursor = canvas.style.cursor;
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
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
      // The other thumb may already be holding a movement button.
      if (pointer !== null || event.button !== 0) return;
      suppressClick = false;
      canvas.setPointerCapture(event.pointerId);
      pointer = event.pointerId;
      x = event.clientX;
      y = event.clientY;
    }
    function move(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) { release(); return; }
      const dx = event.clientX - x, dy = event.clientY - y;
      // Leave a small dead zone for ordinary clicks. Once dragging, retain every pixel.
      if (!dragging && Math.hypot(dx, dy) < 3) return;
      dragging = true;
      canvas.style.cursor = 'grabbing';
      x = event.clientX;
      y = event.clientY;
      callback.current(dx, dy, event.pointerType);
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
    function contextMenu(event: PointerEvent) {
      // A long touch can bring up the browser menu before the user starts dragging.
      if (pointer !== null && event.pointerType === 'touch') event.preventDefault();
    }
    function touchMove(event: TouchEvent) {
      // Chrome can treat a quick look gesture as a fling and consume the next toolbar tap.
      if (dragging && event.cancelable) event.preventDefault();
    }
    function visibilityChanged() {
      if (document.hidden) release();
    }
    canvas.addEventListener('click', click, true);
    canvas.addEventListener('contextmenu', contextMenu);
    canvas.addEventListener('touchmove', touchMove, { passive: false });
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture', end);
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      canvas.removeEventListener('click', click, true);
      canvas.removeEventListener('contextmenu', contextMenu);
      canvas.removeEventListener('touchmove', touchMove);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('pointercancel', end);
      canvas.removeEventListener('lostpointercapture', end);
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', visibilityChanged);
      release();
      canvas.style.cursor = previousCursor;
      canvas.style.touchAction = previousTouchAction;
    };
  }, [canvas, enabled]);
}
