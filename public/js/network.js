/**
 * network.js – Socket.IO client wrapper.
 * Exposes a global `Network` object with typed event callbacks.
 */
const Network = (() => {
  let socket = null;
  const handlers = {};

  function on(event, fn) {
    handlers[event] = fn;
  }

  function emit(event, data) {
    if (socket && socket.connected) {
      socket.emit(event, data);
    }
  }

  function connect(serverUrl) {
    socket = io(serverUrl, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay:    1500,
      timeout: 10000
    });

    socket.on('connect', () => {
      console.log('[Network] Connected:', socket.id);
      if (handlers.connected) handlers.connected();
    });

    socket.on('disconnect', (reason) => {
      console.warn('[Network] Disconnected:', reason);
      if (handlers.disconnected) handlers.disconnected(reason);
    });

    socket.on('connect_error', (err) => {
      console.error('[Network] Connection error:', err.message);
      if (handlers.connectError) handlers.connectError(err);
    });

    // Game events
    const gameEvents = [
      'error', 'joined', 'room_update', 'countdown',
      'game_start', 'state_update', 'player_eliminated',
      'game_over', 'chat'
    ];
    for (const evt of gameEvents) {
      socket.on(evt, (data) => {
        if (handlers[evt]) handlers[evt](data);
      });
    }
  }

  function joinGame(name) {
    emit('join_game', { name });
  }

  function setTarget(x, y) {
    emit('set_target', { x, y });
  }

  function sendChat(text) {
    emit('chat', { text });
  }

  function requestRematch() {
    emit('request_rematch');
  }

  function isConnected() {
    return socket && socket.connected;
  }

  return { connect, on, emit, joinGame, setTarget, sendChat, requestRematch, isConnected };
})();
