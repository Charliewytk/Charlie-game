'use strict';

const MAP_WIDTH = 128;
const MAP_HEIGHT = 128;
const MAP_SIZE = MAP_WIDTH * MAP_HEIGHT;
const GROWTH_RATE = 0.06;          // troops per owned cell per tick (10 TPS → 0.6/sec)
const MAX_TROOPS_PER_CELL = 300;
const INITIAL_TERRITORY_RADIUS = 4; // initial spawn circle radius
const INITIAL_TROOPS = 40;
const MAX_PLAYERS = 20;
const GAME_DURATION_TICKS = 3000;  // 300 seconds at 10 TPS

const PLAYER_COLORS = [
  '#FF3333', '#3377FF', '#33CC44', '#FF9900',
  '#9933FF', '#00CCCC', '#FF3399', '#CCCC00',
  '#FF6600', '#00CC66', '#6600CC', '#FF0066',
  '#33CCFF', '#99FF00', '#FF3366', '#00FFCC',
  '#CC6600', '#6633FF', '#00CC33', '#FF6633'
];

// Precompute RGB values for each player color + neutral
const COLOR_RGB = PLAYER_COLORS.map(hex => ({
  r: parseInt(hex.slice(1, 3), 16),
  g: parseInt(hex.slice(3, 5), 16),
  b: parseInt(hex.slice(5, 7), 16)
}));

class GameState {
  constructor() {
    this.width = MAP_WIDTH;
    this.height = MAP_HEIGHT;
    this.size = MAP_SIZE;

    // Flat typed arrays for maximum performance
    this.owners = new Uint8Array(MAP_SIZE);       // 0=neutral, 1–20=player index
    this.troops = new Float32Array(MAP_SIZE);     // float for smooth accumulation

    this.players = new Map();                     // socketId → player object
    this.playersByIndex = new Array(MAX_PLAYERS + 1).fill(null);
    this.nextPlayerIndex = 1;

    this.tick = 0;
    this.gameTimer = 0;
    this.maxGameTicks = GAME_DURATION_TICKS;
    this.phase = 'waiting';  // waiting | countdown | playing | ended

    this.changedCells = new Set();
    this.territoryCounts = new Int32Array(MAX_PLAYERS + 1);
    this.totalTroops    = new Float32Array(MAX_PLAYERS + 1);

    this.winner = null;
    this.endReason = null;

    // Elimination events emitted to room on next tick read
    this.pendingEliminations = [];
  }

  // ─── Player management ───────────────────────────────────────────────────

  addPlayer(socketId, name, isBot = false) {
    if (this.players.size >= MAX_PLAYERS) return null;
    const playerIndex = this.nextPlayerIndex++;
    const color = PLAYER_COLORS[playerIndex - 1];
    const player = {
      id: socketId,
      index: playerIndex,
      name: (name || 'Player').slice(0, 20).replace(/[<>"'&]/g, ''),
      color,
      alive: true,
      kills: 0,
      target: null,
      isBot
    };
    this.players.set(socketId, player);
    this.playersByIndex[playerIndex] = player;
    return player;
  }

  removePlayer(socketId) {
    const player = this.players.get(socketId);
    if (!player) return;
    // Cells revert to neutral
    for (let i = 0; i < this.size; i++) {
      if (this.owners[i] === player.index) {
        this.owners[i] = 0;
        this.troops[i] = 0;
        this.changedCells.add(i);
      }
    }
    this.playersByIndex[player.index] = null;
    this.players.delete(socketId);
    this._updateTerritoryCounts();
  }

  spawnPlayer(player) {
    const pos = this._findSpawnPosition();
    if (!pos) return false;
    const { x, y } = pos;
    const r = INITIAL_TERRITORY_RADIUS;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= this.width || ny < 0 || ny >= this.height) continue;
        const idx = ny * this.width + nx;
        if (this.owners[idx] === 0) {
          this.owners[idx] = player.index;
          this.troops[idx] = INITIAL_TROOPS;
          this.changedCells.add(idx);
        }
      }
    }
    this._updateTerritoryCounts();
    return true;
  }

  _findSpawnPosition() {
    const margin = 15;
    const minDist = 35;
    const occupied = [];
    for (const [, p] of this.players) {
      const c = this._playerCenter(p.index);
      if (c) occupied.push(c);
    }
    for (let attempt = 0; attempt < 150; attempt++) {
      const x = margin + Math.floor(Math.random() * (this.width  - margin * 2));
      const y = margin + Math.floor(Math.random() * (this.height - margin * 2));
      let ok = true;
      for (const c of occupied) {
        if ((x - c.x) ** 2 + (y - c.y) ** 2 < minDist * minDist) { ok = false; break; }
      }
      if (ok) return { x, y };
    }
    // Fallback – just pick something
    return {
      x: margin + Math.floor(Math.random() * (this.width  - margin * 2)),
      y: margin + Math.floor(Math.random() * (this.height - margin * 2))
    };
  }

  // ─── Game loop ───────────────────────────────────────────────────────────

  update() {
    if (this.phase !== 'playing') return;

    this.changedCells.clear();
    this.pendingEliminations = [];
    this.tick++;
    this.gameTimer++;

    this._growTroops();
    this._updateBotTargets();
    this._processSpread();
    this._updateTerritoryCounts();
    this._checkEliminations();
    this._checkWinCondition();
  }

  _growTroops() {
    for (let i = 0; i < this.size; i++) {
      if (this.owners[i] === 0) continue;
      const prev = this.troops[i];
      this.troops[i] = Math.min(prev + GROWTH_RATE, MAX_TROOPS_PER_CELL);
      if (Math.floor(this.troops[i]) !== Math.floor(prev)) {
        this.changedCells.add(i);
      }
    }
  }

  _processSpread() {
    for (const [, player] of this.players) {
      if (!player.alive) continue;
      const territory = this.territoryCounts[player.index];
      if (territory === 0) continue;

      // How many spread actions allowed this tick (scales with territory)
      const maxSpreads = Math.max(1, Math.floor(territory * 0.04));

      const borderCells = this._getBorderCells(player.index, player.target, maxSpreads * 4);
      let spreadsUsed = 0;

      for (const fromIdx of borderCells) {
        if (spreadsUsed >= maxSpreads) break;
        const myTroops = Math.floor(this.troops[fromIdx]);
        if (myTroops < 2) continue;

        const target = this._pickSpreadTarget(fromIdx, player);
        if (target === -1) continue;

        const targetOwner  = this.owners[target];
        const targetTroops = Math.floor(this.troops[target]);

        if (targetOwner === 0) {
          // Neutral capture
          this.troops[fromIdx] -= 1;
          this.owners[target] = player.index;
          this.troops[target] = 1;
          this.changedCells.add(fromIdx);
          this.changedCells.add(target);
          spreadsUsed++;
        } else if (targetOwner !== player.index) {
          // Enemy attack – need strictly more troops than defender
          if (myTroops > targetTroops + 1) {
            const remaining = myTroops - targetTroops - 1;
            this.troops[fromIdx] = remaining;
            this.owners[target]  = player.index;
            this.troops[target]  = Math.max(1, Math.floor(remaining * 0.3));
            this.changedCells.add(fromIdx);
            this.changedCells.add(target);
            spreadsUsed++;

            // Credit kill if this took last cell
            // (checked in _checkEliminations)
          }
        }
      }
    }
  }

  _getBorderCells(playerIndex, target, limit) {
    const borders = [];
    for (let i = 0; i < this.size; i++) {
      if (this.owners[i] !== playerIndex) continue;
      if (this.troops[i] < 2) continue;
      const x = i % this.width;
      const y = (i / this.width) | 0;
      // Quick border check
      const hasAdj =
        (x > 0              && this.owners[i - 1] !== playerIndex) ||
        (x < this.width - 1 && this.owners[i + 1] !== playerIndex) ||
        (y > 0              && this.owners[i - this.width] !== playerIndex) ||
        (y < this.height - 1&& this.owners[i + this.width] !== playerIndex);
      if (hasAdj) borders.push(i);
    }

    // Sort: cells nearest to target come first, which focuses the attack
    if (target && borders.length > 0) {
      borders.sort((a, b) => {
        const ax = a % this.width,  ay = (a / this.width) | 0;
        const bx = b % this.width,  by = (b / this.width) | 0;
        return ((ax - target.x) ** 2 + (ay - target.y) ** 2) -
               ((bx - target.x) ** 2 + (by - target.y) ** 2);
      });
    }

    return borders.slice(0, limit);
  }

  _pickSpreadTarget(fromIdx, player) {
    const x = fromIdx % this.width;
    const y = (fromIdx / this.width) | 0;
    const pi = player.index;

    // 4-direction neighbours
    const dirs = [
      x > 0              ? fromIdx - 1           : -1,
      x < this.width - 1 ? fromIdx + 1           : -1,
      y > 0              ? fromIdx - this.width   : -1,
      y < this.height - 1? fromIdx + this.width   : -1
    ].filter(n => n !== -1 && this.owners[n] !== pi);

    if (dirs.length === 0) return -1;

    const target = player.target;
    if (!target) {
      // Prefer neutral, else weakest enemy
      dirs.sort((a, b) => {
        const ao = this.owners[a], bo = this.owners[b];
        if (ao === 0 && bo !== 0) return -1;
        if (bo === 0 && ao !== 0) return  1;
        return this.troops[a] - this.troops[b];
      });
      return dirs[0];
    }

    // Direction toward player's target
    dirs.sort((a, b) => {
      const ao = this.owners[a], bo = this.owners[b];
      // Prefer neutral first
      if (ao === 0 && bo !== 0) return -1;
      if (bo === 0 && ao !== 0) return  1;
      // Then closer to target
      const ax = a % this.width, ay = (a / this.width) | 0;
      const bx = b % this.width, by = (b / this.width) | 0;
      const da = (ax - target.x) ** 2 + (ay - target.y) ** 2;
      const db = (bx - target.x) ** 2 + (by - target.y) ** 2;
      return da - db;
    });
    return dirs[0];
  }

  // ─── Bot AI ──────────────────────────────────────────────────────────────

  _updateBotTargets() {
    for (const [, p] of this.players) {
      if (!p.isBot || !p.alive) continue;
      // Update bot target ~3× per second
      if (this.tick % 3 !== 0) continue;

      const center = this._playerCenter(p.index);
      if (!center) continue;

      // If territory is small, expand randomly; otherwise attack weakest neighbour
      if (this.territoryCounts[p.index] < 200) {
        p.target = {
          x: center.x + (Math.random() - 0.5) * 50,
          y: center.y + (Math.random() - 0.5) * 50
        };
      } else {
        // Find enemy to attack
        let bestEnemy = null, bestScore = Infinity;
        for (const [, other] of this.players) {
          if (other.index === p.index || !other.alive) continue;
          const oc = this._playerCenter(other.index);
          if (!oc) continue;
          const dist = (center.x - oc.x) ** 2 + (center.y - oc.y) ** 2;
          const score = dist / (this.territoryCounts[other.index] + 1);
          if (score < bestScore) { bestScore = score; bestEnemy = oc; }
        }
        p.target = bestEnemy || {
          x: center.x + (Math.random() - 0.5) * 50,
          y: center.y + (Math.random() - 0.5) * 50
        };
      }
    }
  }

  _playerCenter(playerIndex) {
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < this.size; i++) {
      if (this.owners[i] !== playerIndex) continue;
      sx += i % this.width;
      sy += (i / this.width) | 0;
      n++;
    }
    return n ? { x: sx / n, y: sy / n } : null;
  }

  // ─── Win / elimination ───────────────────────────────────────────────────

  _updateTerritoryCounts() {
    this.territoryCounts.fill(0);
    this.totalTroops.fill(0);
    for (let i = 0; i < this.size; i++) {
      const o = this.owners[i];
      if (o > 0) {
        this.territoryCounts[o]++;
        this.totalTroops[o] += this.troops[i];
      }
    }
  }

  _checkEliminations() {
    for (const [, p] of this.players) {
      if (!p.alive) continue;
      if (this.territoryCounts[p.index] === 0) {
        p.alive = false;
        this.pendingEliminations.push({ playerIndex: p.index, name: p.name });
      }
    }
  }

  _checkWinCondition() {
    if (this.gameTimer >= this.maxGameTicks) {
      // Time up – most territory wins
      let best = -1, winner = null;
      for (const [, p] of this.players) {
        if (p.alive && this.territoryCounts[p.index] > best) {
          best = this.territoryCounts[p.index];
          winner = p;
        }
      }
      this.winner = winner;
      this.endReason = 'time';
      this.phase = 'ended';
      return;
    }
    const alive = [...this.players.values()].filter(p => p.alive);
    if (alive.length <= 1) {
      this.winner = alive[0] || null;
      this.endReason = 'conquest';
      this.phase = 'ended';
    }
  }

  // ─── Serialisation ───────────────────────────────────────────────────────

  setPlayerTarget(socketId, x, y) {
    const p = this.players.get(socketId);
    if (p && p.alive) {
      p.target = {
        x: Math.max(0, Math.min(this.width  - 1, x)),
        y: Math.max(0, Math.min(this.height - 1, y))
      };
    }
  }

  getFullSnapshot() {
    return {
      width:  this.width,
      height: this.height,
      owners: Array.from(this.owners),
      troops: Array.from(this.troops).map(Math.floor),
      players: this._playerList(),
      tick:         this.tick,
      gameTimer:    this.gameTimer,
      maxGameTicks: this.maxGameTicks,
      phase: this.phase
    };
  }

  getDelta() {
    const changes = [];
    for (const i of this.changedCells) {
      changes.push({ i, o: this.owners[i], t: Math.floor(this.troops[i]) });
    }
    return {
      tick:      this.tick,
      gameTimer: this.gameTimer,
      changes,
      playerStats: this._playerList()
    };
  }

  _playerList() {
    return [...this.players.values()].map(p => ({
      id:        p.id,
      index:     p.index,
      name:      p.name,
      color:     p.color,
      alive:     p.alive,
      kills:     p.kills,
      territory: this.territoryCounts[p.index],
      troops:    Math.floor(this.totalTroops[p.index])
    }));
  }
}

module.exports = { GameState, PLAYER_COLORS, COLOR_RGB, MAP_WIDTH, MAP_HEIGHT };
