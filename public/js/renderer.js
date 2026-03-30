/**
 * renderer.js – Canvas-based map renderer.
 *
 * Strategy:
 *   • An ImageData buffer (128×128 px) holds one pixel per map cell.
 *   • On each state delta only the changed pixels are updated.
 *   • The buffer is drawn to the main canvas scaled up (NN filter).
 *   • A viewport (pan + zoom) lets the player explore the map.
 *   • A separate 128×128 mini-map canvas mirrors the same ImageData.
 */
const Renderer = (() => {
  // ── Constants ─────────────────────────────────────────────────────────────
  const MAP_W = 128, MAP_H = 128;

  // Player colours as [r,g,b] arrays (index 0 = player 1)
  const PLAYER_RGB = [
    [255, 51,  51 ], [51,  119, 255], [51,  204,  68],
    [255, 153,  0 ], [153,  51, 255], [0,   204, 204],
    [255,  51, 153], [204, 204,   0], [255, 102,   0],
    [0,   204, 102], [102,   0, 204], [255,   0, 102],
    [51,  204, 255], [153, 255,   0], [255,  51, 102],
    [0,   255, 204], [204, 102,   0], [102,  51, 255],
    [0,   204,  51], [255, 102,  51 ]
  ];
  const NEUTRAL_R = 30, NEUTRAL_G = 30, NEUTRAL_B = 50;
  const GRID_DIM  = 0.85; // darken factor for grid-line feel

  // ── State ─────────────────────────────────────────────────────────────────
  let canvas, ctx, miniCanvas, miniCtx;
  let imgData, pixels;           // main 128×128 ImageData
  let miniImgData, miniPixels;   // mini-map ImageData

  // Cell data (mirrors server state)
  const owners = new Uint8Array(MAP_W * MAP_H);
  const troops  = new Int32Array(MAP_W * MAP_H);

  // Viewport
  let vpX = 0, vpY = 0;          // top-left cell (float)
  let zoom = 4;                  // px per cell
  const MIN_ZOOM = 2, MAX_ZOOM = 16;

  // My player index (for highlight border)
  let myIndex = 0;

  // ── Init ──────────────────────────────────────────────────────────────────
  function init(mainCanvas, miniMapCanvas) {
    canvas     = mainCanvas;
    miniCanvas = miniMapCanvas;

    ctx      = canvas.getContext('2d');
    miniCtx  = miniCanvas.getContext('2d');

    imgData      = ctx.createImageData(MAP_W, MAP_H);
    miniImgData  = miniCtx.createImageData(MAP_W, MAP_H);
    pixels       = imgData.data;
    miniPixels   = miniImgData.data;

    // Pre-fill alpha to 255
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
    for (let i = 3; i < miniPixels.length; i += 4) miniPixels[i] = 255;

    ctx.imageSmoothingEnabled     = false;
    miniCtx.imageSmoothingEnabled = false;

    resize();
  }

  function resize() {
    if (!canvas) return;
    canvas.width  = canvas.offsetWidth  || window.innerWidth;
    canvas.height = canvas.offsetHeight || window.innerHeight;
    ctx.imageSmoothingEnabled = false;
    centerViewport();
  }

  function centerViewport() {
    if (!canvas) return;
    vpX = MAP_W / 2 - (canvas.width  / zoom) / 2;
    vpY = MAP_H / 2 - (canvas.height / zoom) / 2;
  }

  // ── State update ──────────────────────────────────────────────────────────
  function applyFullState(state) {
    for (let i = 0; i < state.owners.length; i++) {
      owners[i] = state.owners[i];
      troops[i] = state.troops[i];
      _paintCell(i);
    }
    ctx.putImageData(imgData, 0, 0);
    miniCtx.putImageData(miniImgData, 0, 0);
  }

  function applyDelta(changes) {
    for (const c of changes) {
      owners[c.i] = c.o;
      troops[c.i] = c.t;
      _paintCell(c.i);
    }
  }

  // ── Cell painting ──────────────────────────────────────────────────────────
  function _paintCell(i) {
    const o = owners[i];
    let r, g, b;

    if (o === 0) {
      r = NEUTRAL_R; g = NEUTRAL_G; b = NEUTRAL_B;
    } else {
      const rgb = PLAYER_RGB[(o - 1) % PLAYER_RGB.length];
      // Brightness based on troops (darker = fewer troops)
      const t   = Math.min(troops[i], 300);
      const factor = 0.4 + (t / 300) * 0.6;
      r = (rgb[0] * factor) | 0;
      g = (rgb[1] * factor) | 0;
      b = (rgb[2] * factor) | 0;

      // Highlight cells belonging to "me"
      if (o === myIndex) {
        r = Math.min(255, r + 20);
        g = Math.min(255, g + 20);
        b = Math.min(255, b + 30);
      }
    }

    const pi = i * 4;
    pixels[pi]     = r;
    pixels[pi + 1] = g;
    pixels[pi + 2] = b;

    miniPixels[pi]     = r;
    miniPixels[pi + 1] = g;
    miniPixels[pi + 2] = b;
  }

  // ── Render frame ──────────────────────────────────────────────────────────
  function render(playerStats) {
    if (!canvas || !ctx) return;
    _drawViewport();       // scaled map section → main canvas
    _drawTroopNumbers();   // numbers overlay (only when zoomed in)
    _drawViewportRect();   // mini-map + viewport indicator
  }

  // Offscreen canvas: holds the 128×128 pixel map
  let _offscreen = null;
  let _offCtx    = null;

  function _ensureOffscreen() {
    if (_offscreen) return;
    _offscreen = document.createElement('canvas');
    _offscreen.width  = MAP_W;
    _offscreen.height = MAP_H;
    _offCtx = _offscreen.getContext('2d');
    _offCtx.imageSmoothingEnabled = false;
  }

  function _drawViewport() {
    _ensureOffscreen();
    // Push latest pixel data to offscreen canvas
    _offCtx.putImageData(imgData, 0, 0);

    // Draw the relevant region of the offscreen map scaled to fill the main canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      _offscreen,
      Math.max(0, vpX),                               // src x
      Math.max(0, vpY),                               // src y
      Math.min(MAP_W - Math.max(0, vpX), canvas.width  / zoom), // src w
      Math.min(MAP_H - Math.max(0, vpY), canvas.height / zoom), // src h
      0, 0,                                           // dst x, y
      canvas.width,                                   // dst w
      canvas.height                                   // dst h
    );
    ctx.restore();
  }

  // Draw troop numbers when sufficiently zoomed in
  function _drawTroopNumbers() {
    if (zoom < 10) return;
    ctx.save();
    ctx.font      = `bold ${Math.max(8, zoom * 0.45)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const startX = Math.max(0, Math.floor(vpX));
    const startY = Math.max(0, Math.floor(vpY));
    const endX   = Math.min(MAP_W, Math.ceil(vpX + canvas.width  / zoom) + 1);
    const endY   = Math.min(MAP_H, Math.ceil(vpY + canvas.height / zoom) + 1);

    for (let y = startY; y < endY; y++) {
      for (let x = startX; x < endX; x++) {
        const i = y * MAP_W + x;
        if (owners[i] === 0 || troops[i] < 5) continue;
        const screenX = (x - vpX + 0.5) * zoom;
        const screenY = (y - vpY + 0.5) * zoom;
        const t = troops[i];
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillText(t >= 1000 ? (t/1000).toFixed(1)+'k' : t, screenX + 1, screenY + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(t >= 1000 ? (t/1000).toFixed(1)+'k' : t, screenX, screenY);
      }
    }
    ctx.restore();
  }

  // Draw viewport indicator on mini-map
  function _drawViewportRect() {
    if (!miniCanvas) return;
    const mw = miniCanvas.offsetWidth  || 120;
    const mh = miniCanvas.offsetHeight || 120;
    const scaleX = mw / MAP_W;
    const scaleY = mh / MAP_H;

    miniCtx.clearRect(0, 0, mw, mh);
    miniCtx.putImageData(miniImgData, 0, 0);
    // Scale the minimap rendering if canvas size != 128
    if (mw !== MAP_W) {
      const tmp = miniCtx.getImageData(0, 0, MAP_W, MAP_H);
      miniCtx.clearRect(0, 0, mw, mh);
      const tCanvas = document.createElement('canvas');
      tCanvas.width = MAP_W; tCanvas.height = MAP_H;
      tCanvas.getContext('2d').putImageData(tmp, 0, 0);
      miniCtx.imageSmoothingEnabled = false;
      miniCtx.drawImage(tCanvas, 0, 0, mw, mh);
    }

    // Viewport rect
    miniCtx.strokeStyle = 'rgba(255,255,255,0.8)';
    miniCtx.lineWidth   = 1.5;
    miniCtx.strokeRect(
      vpX * scaleX,
      vpY * scaleY,
      (canvas.width  / zoom) * scaleX,
      (canvas.height / zoom) * scaleY
    );
  }

  // ── Viewport control ──────────────────────────────────────────────────────
  function pan(dx, dy) {
    vpX = clamp(vpX - dx / zoom, 0, MAP_W  - canvas.width  / zoom);
    vpY = clamp(vpY - dy / zoom, 0, MAP_H  - canvas.height / zoom);
  }

  function zoomAt(cx, cy, delta) {
    const oldZoom = zoom;
    zoom = clamp(zoom * (delta > 0 ? 1.15 : 0.87), MIN_ZOOM, MAX_ZOOM);
    // Keep the cursor point fixed
    vpX += cx / oldZoom - cx / zoom;
    vpY += cy / oldZoom - cy / zoom;
    _clampVp();
  }

  function _clampVp() {
    if (!canvas) return;
    vpX = clamp(vpX, 0, Math.max(0, MAP_W  - canvas.width  / zoom));
    vpY = clamp(vpY, 0, Math.max(0, MAP_H  - canvas.height / zoom));
  }

  /** Convert screen pixel → map cell coords */
  function screenToCell(sx, sy) {
    return {
      x: vpX + sx / zoom,
      y: vpY + sy / zoom
    };
  }

  function focusOnPlayer(playerIndex) {
    let sumX = 0, sumY = 0, n = 0;
    for (let i = 0; i < owners.length; i++) {
      if (owners[i] !== playerIndex) continue;
      sumX += i % MAP_W;
      sumY += (i / MAP_W) | 0;
      n++;
    }
    if (!n) return;
    const cx = sumX / n, cy = sumY / n;
    if (!canvas) return;
    vpX = cx - (canvas.width  / zoom) / 2;
    vpY = cy - (canvas.height / zoom) / 2;
    _clampVp();
  }

  function setMyIndex(idx) { myIndex = idx; }

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  return {
    init, resize, applyFullState, applyDelta, render,
    pan, zoomAt, screenToCell, focusOnPlayer, setMyIndex,
    get zoom() { return zoom; }
  };
})();
