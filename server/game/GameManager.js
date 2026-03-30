'use strict';

const { GameRoom } = require('./GameRoom');
const { v4: uuidv4 } = require('uuid');

class GameManager {
  constructor(io) {
    this.io    = io;
    this.rooms = new Map();   // roomId → GameRoom
    this.playerRoom = new Map(); // socketId → roomId
  }

  // ─── Matchmaking ─────────────────────────────────────────────────────────

  joinGame(socket, name) {
    // Find a non-full room in the waiting/countdown phase, or create one
    let room = this._findOpenRoom();
    if (!room) {
      room = this._createRoom();
    }

    room.addPlayer(socket, name);
    this.playerRoom.set(socket.id, room.roomId);
  }

  playerDisconnected(socketId) {
    const roomId = this.playerRoom.get(socketId);
    if (!roomId) return;
    const room = this.rooms.get(roomId);
    if (room) {
      room.removePlayer(socketId);
    }
    this.playerRoom.delete(socketId);
  }

  // ─── Private helpers ─────────────────────────────────────────────────────

  _findOpenRoom() {
    for (const [, room] of this.rooms) {
      const phase = room.state.phase;
      if (!room.isFull() && (phase === 'waiting' || phase === 'countdown')) {
        return room;
      }
    }
    return null;
  }

  _createRoom() {
    const roomId = uuidv4();
    const room = new GameRoom(this.io, roomId);
    room.onEmpty = (id) => {
      this.rooms.delete(id);
    };
    this.rooms.set(roomId, room);
    return room;
  }

  getRoomCount()   { return this.rooms.size; }
  getPlayerCount() { return this.playerRoom.size; }
}

module.exports = { GameManager };
