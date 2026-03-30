/**
 * input.js – Unified mouse + touch input handler.
 * Fires callbacks via the `Input` object.
 */
const Input = (() => {
  const cb = {};

  let isPanning     = false;
  let panStartX     = 0, panStartY     = 0;
  let lastPanX      = 0, lastPanY      = 0;
  let isRightDrag   = false;
  let pinchDist     = 0;
  let lastTapTime   = 0;
  let targetThrottle = 0;
  const TARGET_INTERVAL = 80; // ms between target updates while dragging

  function on(event, fn) { cb[event] = fn; }

  function init(canvas) {
    // Mouse
    canvas.addEventListener('mousedown',  onMouseDown,  { passive: false });
    canvas.addEventListener('mousemove',  onMouseMove,  { passive: false });
    canvas.addEventListener('mouseup',    onMouseUp,    { passive: false });
    canvas.addEventListener('contextmenu',e => e.preventDefault());
    canvas.addEventListener('wheel',      onWheel,      { passive: false });

    // Touch
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove',  onTouchMove,  { passive: false });
    canvas.addEventListener('touchend',   onTouchEnd,   { passive: false });

    // Keyboard
    window.addEventListener('keydown', onKeyDown);
  }

  // ── Mouse ─────────────────────────────────────────────────────────────────
  function onMouseDown(e) {
    e.preventDefault();
    if (e.button === 2 || e.button === 1) {
      isRightDrag = true;
      panStartX = lastPanX = e.clientX;
      panStartY = lastPanY = e.clientY;
    } else if (e.button === 0) {
      isPanning = false;
      panStartX = e.clientX;
      panStartY = e.clientY;
      _emitTarget(e.clientX, e.clientY);
    }
  }

  function onMouseMove(e) {
    e.preventDefault();
    if (isRightDrag) {
      const dx = e.clientX - lastPanX;
      const dy = e.clientY - lastPanY;
      lastPanX = e.clientX; lastPanY = e.clientY;
      if (cb.pan) cb.pan(dx, dy);
      return;
    }
    if (e.buttons === 1) {
      const dist = Math.hypot(e.clientX - panStartX, e.clientY - panStartY);
      if (dist > 5) isPanning = true;
      if (isPanning) {
        const now = Date.now();
        if (now - targetThrottle > TARGET_INTERVAL) {
          targetThrottle = now;
          _emitTarget(e.clientX, e.clientY);
        }
      }
    }
  }

  function onMouseUp(e) {
    if (e.button === 2 || e.button === 1) {
      isRightDrag = false;
      return;
    }
    if (!isPanning) {
      _emitTarget(e.clientX, e.clientY);
    }
    isPanning = false;
  }

  function onWheel(e) {
    e.preventDefault();
    if (cb.zoom) cb.zoom(e.clientX, e.clientY, -e.deltaY);
  }

  // ── Touch ─────────────────────────────────────────────────────────────────
  function onTouchStart(e) {
    e.preventDefault();
    if (e.touches.length === 2) {
      pinchDist = _getPinchDist(e.touches);
      isRightDrag = false;
      isPanning   = false;
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      panStartX = lastPanX = t.clientX;
      panStartY = lastPanY = t.clientY;
      isPanning = false;
    }
  }

  function onTouchMove(e) {
    e.preventDefault();
    if (e.touches.length === 2) {
      const newDist = _getPinchDist(e.touches);
      const delta   = newDist - pinchDist;
      pinchDist     = newDist;
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      if (cb.zoom) cb.zoom(midX, midY, delta * 2);

      // Two-finger pan
      if (cb.pan) {
        const cx = midX, cy = midY;
        if (cb._lastTwoX !== undefined) {
          cb.pan(cx - cb._lastTwoX, cy - cb._lastTwoY);
        }
        cb._lastTwoX = cx; cb._lastTwoY = cy;
      }
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - lastPanX;
      const dy = t.clientY - lastPanY;
      const dist = Math.hypot(t.clientX - panStartX, t.clientY - panStartY);

      if (dist > 8) isPanning = true;

      if (isPanning) {
        // One-finger drag = pan camera
        if (cb.pan) cb.pan(dx, dy);
        lastPanX = t.clientX; lastPanY = t.clientY;
      }
    }
  }

  function onTouchEnd(e) {
    e.preventDefault();
    cb._lastTwoX = undefined; cb._lastTwoY = undefined;

    if (e.changedTouches.length === 1 && !isPanning) {
      const t = e.changedTouches[0];
      const now = Date.now();
      // Double-tap detection (not needed but nice)
      lastTapTime = now;
      _emitTarget(t.clientX, t.clientY);
    }
    if (e.touches.length < 2) pinchDist = 0;
    if (e.touches.length === 0) isPanning = false;
  }

  function _getPinchDist(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  }

  // ── Keyboard ──────────────────────────────────────────────────────────────
  function onKeyDown(e) {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'm' || e.key === 'M') { if (cb.toggleMinimap) cb.toggleMinimap(); }
    if (e.key === 'f' || e.key === 'F') { if (cb.focusPlayer) cb.focusPlayer(); }
    if (e.key === 'Enter')              { if (cb.toggleChat) cb.toggleChat(); }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  function _emitTarget(sx, sy) {
    if (cb.target) cb.target(sx, sy);
  }

  return { init, on };
})();
