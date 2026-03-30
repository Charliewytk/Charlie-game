'use strict';

const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const cors       = require('cors');
const compression= require('compression');
const helmet     = require('helmet');
const path       = require('path');
const { GameManager } = require('./game/GameManager');

const PORT = process.env.PORT || 3000;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : ['http://localhost:3000', 'capacitor://localhost', 'ionic://localhost'];

// ─── Express ────────────────────────────────────────────────────────────────

const app = express();

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'", "'unsafe-inline'", 'pagead2.googlesyndication.com',
                   'adservice.google.com', 'www.googletagservices.com',
                   'partner.googleadservices.com', 'tpc.googlesyndication.com'],
      frameSrc:   ["'self'", 'googleads.g.doubleclick.net', 'tpc.googlesyndication.com'],
      connectSrc: ["'self'", 'ws:', 'wss:'],
      imgSrc:     ["'self'", 'data:', '*.googlesyndication.com', '*.doubleclick.net'],
      styleSrc:   ["'self'", "'unsafe-inline'"],
      fontSrc:    ["'self'", 'data:'],
    }
  }
}));

app.use(compression());
app.use(cors({ origin: ALLOWED_ORIGINS }));
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: '1d',
  etag: true
}));

// Health check for load balancer / uptime monitors
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    rooms:   gm.getRoomCount(),
    players: gm.getPlayerCount(),
    uptime:  process.uptime()
  });
});

// Serve game on all HTML routes (SPA style)
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
  if (req.path === '/game' || req.path === '/game.html') {
    return res.sendFile(path.join(__dirname, '..', 'public', 'game.html'));
  }
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// ─── Socket.IO ──────────────────────────────────────────────────────────────

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: ALLOWED_ORIGINS, methods: ['GET', 'POST'] },
  pingTimeout: 20000,
  pingInterval: 10000,
  transports: ['websocket', 'polling']
});

const gm = new GameManager(io);

// Rate limiter: max 5 join attempts per IP per minute
const joinAttempts = new Map();
setInterval(() => joinAttempts.clear(), 60000);

io.on('connection', (socket) => {
  const ip = socket.handshake.headers['x-forwarded-for'] || socket.handshake.address;

  socket.on('join_game', ({ name }) => {
    // Rate limit
    const attempts = (joinAttempts.get(ip) || 0) + 1;
    joinAttempts.set(ip, attempts);
    if (attempts > 10) {
      socket.emit('error', { message: 'Too many join attempts. Please wait.' });
      return;
    }

    if (typeof name !== 'string') name = 'Player';
    gm.joinGame(socket, name);
  });

  socket.on('disconnect', () => {
    gm.playerDisconnected(socket.id);
  });
});

// ─── Start ──────────────────────────────────────────────────────────────────

server.listen(PORT, () => {
  console.log(`\n  FrontLine game server running on http://localhost:${PORT}`);
  console.log(`  Press Ctrl+C to stop.\n`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});
