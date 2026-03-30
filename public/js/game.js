/**
 * game.js – Main game client entry point.
 * Coordinates Network, Renderer, Input, UI, Tutorial, and Ads.
 */
(async () => {
  'use strict';

  // ── Config ──────────────────────────────────────────────────────────────
  // For Capacitor mobile builds, set window.GAME_SERVER_URL in a generated
  // config file (see README). For web, use the current origin.
  const SERVER_URL = window.GAME_SERVER_URL ||
    (window.Capacitor && window.Capacitor.isNative
      ? 'https://YOUR-SERVER-URL.com'   // ← replace before building app
      : window.location.origin);

  // ── State ────────────────────────────────────────────────────────────────
  let myPlayerId  = null;
  let myIndex     = 0;
  let myColor     = '#4f8eff';
  let myName      = 'Player';
  let allPlayers  = [];
  let gameActive  = false;
  let gameTimer   = 0;
  let maxTicks    = 3000;
  let animFrameId = null;
  let lastRenderTs= 0;

  // ── DOM elements ─────────────────────────────────────────────────────────
  const canvas  = document.getElementById('gameCanvas');
  const miniMap = document.getElementById('miniMap');

  // ── Init sequence ────────────────────────────────────────────────────────
  UI.showLoading('Connecting to server…');
  UI.bindEvents();
  await Ads.init();

  // Get name from sessionStorage (set by main.js on landing page)
  myName = sessionStorage.getItem('fl_playerName') || 'Player';

  // Renderer
  Renderer.init(canvas, miniMap);
  window.addEventListener('resize', () => {
    Renderer.resize();
    renderFrame(performance.now());
  });

  // Input
  Input.init(canvas);

  Input.on('target', (sx, sy) => {
    if (!gameActive) return;
    const cell = Renderer.screenToCell(sx, sy);
    Network.setTarget(cell.x | 0, cell.y | 0);
  });

  Input.on('pan',  (dx, dy) => { Renderer.pan(dx, dy); });
  Input.on('zoom', (cx, cy, d) => { Renderer.zoomAt(cx, cy, d); });
  Input.on('toggleMinimap', () => UI.toggleMinimap());
  Input.on('focusPlayer',   () => { if (myIndex) Renderer.focusOnPlayer(myIndex); });
  Input.on('toggleChat',    () => UI.toggleChat());

  // Mini-map click → pan to that position
  miniMap.addEventListener('click', (e) => {
    const rect = miniMap.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top)  / rect.height;
    const cx = rx * 128, cy = ry * 128;
    Renderer.pan(
      -(cx - (canvas.width / Renderer.zoom / 2 + 0 /* vpX */)) * Renderer.zoom,
      0
    );
    // Simpler: just jump to that position
    _panTo(cx, cy);
  });

  function _panTo(cellX, cellY) {
    // We expose pan() which takes delta – compute delta from current center
    const centerX = canvas.width  / Renderer.zoom / 2;
    const centerY = canvas.height / Renderer.zoom / 2;
    Renderer.pan(
      (cellX - centerX) * Renderer.zoom,   // target - current center in screen space
      (cellY - centerY) * Renderer.zoom
    );
  }

  // Chat
  UI.on('chat',    text => Network.sendChat(text));
  UI.on('rematch', () => {
    sessionStorage.setItem('fl_playerName', myName);
    window.location.reload();
  });

  // ── Network events ───────────────────────────────────────────────────────
  Network.on('connected', () => {
    UI.showLoading('Joining game…');
    Network.joinGame(myName);
  });

  Network.on('connectError', () => {
    UI.showLoading('Connection failed. Retrying…');
  });

  Network.on('disconnected', () => {
    if (gameActive) {
      UI.showLoading('Connection lost. Reconnecting…');
      gameActive = false;
    }
  });

  Network.on('error', ({ message }) => {
    UI.showLoading('Error: ' + message);
  });

  Network.on('joined', (data) => {
    myPlayerId = data.playerId;
    myIndex    = data.playerIndex;
    myColor    = data.color;
    Renderer.setMyIndex(myIndex);
    UI.setMyPlayer(myIndex, myColor, myName);
    UI.showLobby();
    UI.setLobbyStatus('Waiting for players…');
  });

  Network.on('room_update', ({ players }) => {
    allPlayers = players;
    UI.setLobbyPlayers(players);
    UI.setLobbyStatus(`${players.length} player${players.length !== 1 ? 's' : ''} in lobby`);
  });

  Network.on('countdown', ({ seconds }) => {
    UI.showCountdown(seconds);
  });

  Network.on('game_start', ({ state }) => {
    allPlayers = state.players;
    maxTicks   = state.maxGameTicks;
    gameTimer  = state.gameTimer;
    gameActive = true;

    Renderer.applyFullState(state);
    Renderer.focusOnPlayer(myIndex);
    UI.showGame();
    Tutorial.init();

    // Start render loop
    if (animFrameId) cancelAnimationFrame(animFrameId);
    animFrameId = requestAnimationFrame(renderLoop);
  });

  Network.on('state_update', (delta) => {
    if (!gameActive) return;
    Renderer.applyDelta(delta.changes);
    gameTimer = delta.gameTimer;

    // Update my stats
    allPlayers = delta.playerStats;
    const me = delta.playerStats.find(p => p.index === myIndex);
    if (me) UI.updateStats(me.territory, me.troops, gameTimer, maxTicks);
    UI.updateLeaderboard(delta.playerStats);
  });

  Network.on('player_eliminated', (data) => {
    UI.onPlayerEliminated(data, allPlayers);
  });

  Network.on('game_over', async (data) => {
    gameActive = false;
    if (animFrameId) { cancelAnimationFrame(animFrameId); animFrameId = null; }
    UI.showGameOver(data);
    await Ads.showInterstitial();
  });

  Network.on('chat', ({ playerIndex, name, text }) => {
    const p = allPlayers.find(x => x.index === playerIndex);
    const color = p ? p.color : '#aaa';
    UI.addChatMessage(playerIndex, name, text, color);
  });

  // ── Render loop ──────────────────────────────────────────────────────────
  function renderLoop(ts) {
    animFrameId = requestAnimationFrame(renderLoop);
    renderFrame(ts);
  }

  function renderFrame(ts) {
    Renderer.render(allPlayers);
  }

  // ── Connect ──────────────────────────────────────────────────────────────
  Network.connect(SERVER_URL);

})();
