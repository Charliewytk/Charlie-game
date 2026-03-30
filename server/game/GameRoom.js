'use strict';

const { GameState } = require('./GameState');
const { v4: uuidv4 } = require('uuid');

const TICK_RATE      = 100;   // ms per game tick (10 TPS)
const COUNTDOWN_SECS = 10;
const MIN_PLAYERS    = 2;     // start countdown once this many players are in
const BOT_NAMES = [
  'AlphaBot','BetaForce','CyberWolf','DeltaStorm','EchoBlast',
  'FoxTrot','GhostRider','HawkEye','IronFist','JetStream'
];

class GameRoom {
  constructor(io, roomId) {
    this.io     = io;
    this.roomId = roomId;
    this.state  = new GameState();

    this.tickInterval  = null;
    this.countdownTimer = null;
    this.countdownSecs  = 0;

    this.onEmpty = null;   // callback → GameManager removes the room
  }

  // ─── Public API ──────────────────────────────────────────────────────────

  /** Add a human player socket to this room */
  addPlayer(socket, name) {
    const player = this.state.addPlayer(socket.id, name);
    if (!player) {
      socket.emit('error', { message: 'Room is full.' });
      return false;
    }

    socket.join(this.roomId);

    // Send initial room state to the new player
    socket.emit('joined', {
      playerId:    socket.id,
      playerIndex: player.index,
      color:       player.color,
      roomId:      this.roomId
    });

    // If game is already running, spawn immediately and send full state
    if (this.state.phase === 'playing') {
      this.state.spawnPlayer(player);
      socket.emit('game_start', { state: this.state.getFullSnapshot() });
    } else {
      this._broadcastRoomUpdate();
      this._maybeStartCountdown();
    }

    // Wire up socket events
    this._bindSocket(socket);

    this._broadcastRoomUpdate();
    return true;
  }

  removePlayer(socketId) {
    this.state.removePlayer(socketId);
    this._broadcastRoomUpdate();

    if (this.state.players.size === 0) {
      this._stopLoop();
      if (this.onEmpty) this.onEmpty(this.roomId);
    }
  }

  isEmpty()   { return this.state.players.size === 0; }
  isFull()    { return this.state.players.size >= 20; }
  playerCount(){ return this.state.players.size; }

  // ─── Socket binding ──────────────────────────────────────────────────────

  _bindSocket(socket) {
    socket.on('set_target', ({ x, y }) => {
      if (typeof x === 'number' && typeof y === 'number') {
        this.state.setPlayerTarget(socket.id, x, y);
      }
    });

    socket.on('chat', ({ text }) => {
      if (typeof text !== 'string') return;
      const safe = text.slice(0, 120).replace(/[<>"']/g, c =>
        ({ '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
      const p = this.state.players.get(socket.id);
      if (!p) return;
      this.io.to(this.roomId).emit('chat', {
        playerIndex: p.index,
        name: p.name,
        text: safe
      });
    });

    socket.on('request_rematch', () => {
      // Handled at room level after game ends
    });
  }

  // ─── Countdown & game loop ───────────────────────────────────────────────

  _maybeStartCountdown() {
    if (this.state.phase !== 'waiting') return;
    if (this.state.players.size < MIN_PLAYERS) return;

    this.state.phase = 'countdown';
    this.countdownSecs = COUNTDOWN_SECS;
    this._broadcastCountdown(this.countdownSecs);

    this.countdownTimer = setInterval(() => {
      this.countdownSecs--;
      this._broadcastCountdown(this.countdownSecs);

      if (this.countdownSecs <= 0) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this._startGame();
      }
    }, 1000);
  }

  _startGame() {
    this.state.phase = 'playing';

    // Spawn all waiting players
    for (const [, p] of this.state.players) {
      this.state.spawnPlayer(p);
    }

    // Fill remaining slots with bots if < 5 humans
    const humanCount = [...this.state.players.values()].filter(p => !p.isBot).length;
    if (humanCount < 5) {
      const botCount = Math.min(5 - humanCount, 4);
      for (let i = 0; i < botCount; i++) {
        const bot = this.state.addPlayer('bot_' + uuidv4(), BOT_NAMES[i] + '_AI', true);
        if (bot) this.state.spawnPlayer(bot);
      }
    }

    const snapshot = this.state.getFullSnapshot();
    this.io.to(this.roomId).emit('game_start', { state: snapshot });

    // Start game tick loop
    this.tickInterval = setInterval(() => this._tick(), TICK_RATE);
  }

  _tick() {
    this.state.update();

    // Emit eliminations
    for (const elim of this.state.pendingEliminations) {
      this.io.to(this.roomId).emit('player_eliminated', elim);
    }

    // Broadcast delta
    const delta = this.state.getDelta();
    if (delta.changes.length > 0 || this.state.tick % 10 === 0) {
      this.io.to(this.roomId).emit('state_update', delta);
    }

    // Check game over
    if (this.state.phase === 'ended') {
      this._endGame();
    }
  }

  _endGame() {
    this._stopLoop();
    const { winner, endReason } = this.state;

    // Final stats
    const stats = [...this.state.players.values()]
      .filter(p => !p.isBot)
      .map(p => ({
        index:     p.index,
        name:      p.name,
        color:     p.color,
        territory: this.state.territoryCounts[p.index],
        kills:     p.kills
      }))
      .sort((a, b) => b.territory - a.territory);

    this.io.to(this.roomId).emit('game_over', {
      winner: winner ? {
        index: winner.index,
        name:  winner.name,
        color: winner.color
      } : null,
      reason: endReason,
      stats
    });

    // Reset room after 15 seconds for a rematch
    setTimeout(() => this._resetRoom(), 15000);
  }

  _resetRoom() {
    this._stopLoop();
    const humanPlayers = [...this.state.players.values()].filter(p => !p.isBot);

    // Rebuild state
    this.state = new GameState();
    for (const p of humanPlayers) {
      this.state.addPlayer(p.id, p.name);
    }
    this._broadcastRoomUpdate();
    this._maybeStartCountdown();
  }

  _stopLoop() {
    if (this.tickInterval)  { clearInterval(this.tickInterval);  this.tickInterval  = null; }
    if (this.countdownTimer){ clearInterval(this.countdownTimer); this.countdownTimer = null; }
  }

  // ─── Broadcasts ──────────────────────────────────────────────────────────

  _broadcastRoomUpdate() {
    const players = [...this.state.players.values()]
      .filter(p => !p.isBot)
      .map(p => ({ index: p.index, name: p.name, color: p.color }));
    this.io.to(this.roomId).emit('room_update', { players });
  }

  _broadcastCountdown(secs) {
    this.io.to(this.roomId).emit('countdown', { seconds: secs });
  }
}

module.exports = { GameRoom };
