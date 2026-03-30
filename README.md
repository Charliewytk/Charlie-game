# ⚔ FrontLine — Multiplayer Territory Conquest

A full-stack, real-time multiplayer territory game inspired by territorial.io and opfront.io.
**Browser-ready**, **iOS App Store ready**, **Google Play Store ready**, and **ad-monetised**.

---

## Table of Contents

1. [Quick Start (Web)](#quick-start-web)
2. [Game Mechanics](#game-mechanics)
3. [Architecture](#architecture)
4. [Monetisation (Ads)](#monetisation-ads)
5. [Mobile Build — iOS](#mobile-build--ios)
6. [Mobile Build — Android](#mobile-build--android)
7. [Deploying to Production](#deploying-to-production)
8. [Common Issues Fixed vs territorial.io](#common-issues-fixed)
9. [Environment Variables](#environment-variables)

---

## Quick Start (Web)

```bash
# 1. Install server dependencies
cd server && npm install && cd ..

# 2. Start the server
npm start
# or for hot-reload during development:
npm run dev

# 3. Open http://localhost:3000
```

That's it. The Express server serves both the game client (public/) and the Socket.IO backend.

---

## Game Mechanics

| Mechanic | Detail |
|---|---|
| Map | 128 × 128 grid = 16,384 cells |
| Max players | 20 per room |
| Tick rate | 10 per second (100 ms) |
| Game duration | 5 minutes |
| Troop growth | 0.06 troops / cell / tick |
| Max troops / cell | 300 |
| Neutral capture | costs 1 troop |
| Enemy capture | costs enemy_troops + 1 |
| Spawn radius | 4-cell circle |
| Bots | Auto-fill rooms to 5 players |

**Spread rate:** `max(1, floor(territory * 0.04))` spread events per player per tick.
Larger empires spread faster but enemies become harder to stop.

**Direction:** Click / tap anywhere on the map. Your front-line border cells
nearest to that point will surge in that direction first.

---

## Architecture

```
/
├── server/              Node.js + Express + Socket.IO backend
│   ├── server.js        Entry point, HTTP + WS server
│   └── game/
│       ├── GameState.js  Core game logic (typed arrays, spread algo)
│       ├── GameRoom.js   Per-room game loop, socket events
│       └── GameManager.js Matchmaking, player → room mapping
│
├── public/              Static web client
│   ├── index.html       Landing page (SEO, AdSense, how-to-play)
│   ├── game.html        Full-screen game canvas
│   ├── css/
│   │   ├── main.css     Landing styles
│   │   └── game.css     Game / HUD styles
│   └── js/
│       ├── network.js   Socket.IO client wrapper
│       ├── renderer.js  Canvas renderer (ImageData + viewport)
│       ├── input.js     Mouse + touch + keyboard input
│       ├── ui.js        HUD, leaderboard, kill-feed, chat, screens
│       ├── ads.js       AdSense (web) + AdMob (Capacitor) management
│       ├── tutorial.js  First-time player tutorial
│       └── game.js      Main entry point — wires everything together
│
├── capacitor.config.json   Capacitor mobile config
├── package.json            Root (Capacitor deps + scripts)
├── android-config/         Android patch instructions
└── ios-config/             iOS patch instructions
```

---

## Monetisation (Ads)

### Web — Google AdSense

1. Sign up at [adsense.google.com](https://adsense.google.com) and add your site.
2. Replace **all** occurrences of `ca-pub-XXXXXXXXXXXXXXXX` in:
   - `public/index.html`
   - `public/game.html`
   with your real publisher ID.
3. Replace the slot IDs (`1111111111`, `2222222222`, etc.) with your actual ad slot IDs.

Ad placements (non-intrusive):
- **index.html**: top banner + bottom banner + desktop sidebar
- **game.html**: small 320×50 banner at bottom edge (hidden on tiny screens) + 300×250 rectangle on game-over screen

### Mobile — Google AdMob

1. Create an app in [AdMob console](https://admob.google.com).
2. Create ad units: one Banner, one Interstitial.
3. Fill in `public/js/ads.js` → `CONFIG` object with your real App IDs and Ad Unit IDs.
4. Fill in `capacitor.config.json` → `plugins.AdMob.appId`.
5. Follow platform-specific steps below.

**Use test IDs during development** (already in ads.js as comments) to avoid
policy violations.

---

## Mobile Build — iOS

### Prerequisites
- macOS with Xcode 14+
- Apple Developer account ($99/year)
- Node.js 18+

### Steps

```bash
# 1. Install all dependencies
npm install

# 2. Add iOS platform
npx cap add ios

# 3. Apply Info.plist patches (see ios-config/Info.plist.patch.xml)
#    Open ios/App/App/Info.plist and add:
#    - GADApplicationIdentifier  (AdMob App ID)
#    - NSUserTrackingUsageDescription  (ATT string)

# 4. Apply AppDelegate patch (see ios-config/AppDelegate.patch.swift)

# 5. Sync web assets
npx cap sync ios

# 6. Open in Xcode
npx cap open ios
```

### In Xcode
1. Select your team in **Signing & Capabilities**
2. Set **Bundle Identifier** to `com.frontlinegame.app` (or your own)
3. Set **Version** and **Build**
4. Product → Archive → Distribute App → App Store Connect
5. Fill in App Store Connect listing: screenshots, description, privacy URL

### App Store Connect checklist
- [ ] Privacy policy URL (e.g. `https://yoursite.com/privacy`)
- [ ] App Privacy questionnaire (data types: none / device identifiers for ads)
- [ ] Age rating: 4+ (no violence)
- [ ] Category: Games → Strategy
- [ ] Screenshots: 6.5", 5.5", iPad 12.9"

---

## Mobile Build — Android

### Prerequisites
- Android Studio (latest)
- JDK 17+
- Node.js 18+

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Add Android platform
npx cap add android

# 3. Patch AndroidManifest.xml (see android-config/AndroidManifest.patch.xml)
#    Add INTERNET permission + AdMob meta-data

# 4. Patch build.gradle if needed (see android-config/build.gradle.patch)

# 5. Sync
npx cap sync android

# 6. Open in Android Studio
npx cap open android
```

### In Android Studio
1. Build → Generate Signed Bundle / APK → Android App Bundle
2. Create or use an existing keystore (keep it safe!)
3. Upload `.aab` to Google Play Console

### Google Play Console checklist
- [ ] Privacy policy URL
- [ ] Content rating questionnaire (select "Everyone" / "Everyone 10+")
- [ ] App category: Game → Strategy
- [ ] Target API level: 33+
- [ ] Declare ad use in Data Safety section
- [ ] Screenshots: phone + 7" tablet

---

## Deploying to Production

### Option A — Single VPS (recommended for <1000 concurrent)

```bash
# On your server (Ubuntu/Debian):
apt install nodejs npm nginx
cd /var/www/frontline && git clone <repo> .
cd server && npm install --production

# PM2 for process management
npm i -g pm2
pm2 start server/server.js --name frontline
pm2 save && pm2 startup

# Nginx reverse proxy
# Point / to localhost:3000 with WebSocket upgrade support
```

Nginx config snippet:
```nginx
server {
    listen 80;
    server_name yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

Then add HTTPS with Certbot: `certbot --nginx -d yourdomain.com`

### Option B — Railway / Render / Fly.io (easiest)

```bash
# Railway: just push and it auto-deploys
railway up

# Render: connect GitHub repo, set start command to:
#   cd server && npm install && node server.js
```

Set environment variable: `PORT=3000` (most platforms set this automatically).

### Mobile app server URL

After deploying, update `public/js/game.js` line:
```js
? 'https://YOUR-SERVER-URL.com'   // ← replace before building app
```
Then re-run `npx cap sync` and rebuild.

---

## Common Issues Fixed

| territorial.io / opfront.io issue | How FrontLine fixes it |
|---|---|
| Lag / desync spikes | Authoritative server + client just renders latest known state; no prediction lag |
| Mobile controls unusable | Full touch support: tap to attack, 1-finger pan, pinch zoom |
| Bot flooding / cheaters | Server-side rate limiting (10 joins/min/IP), all game logic server-authoritative |
| Large map feels empty | Bots auto-fill rooms; matchmaking combines players into same room |
| No tutorial | Interactive 5-step tutorial shown to first-time players |
| Ads block gameplay | Thin 50px banner only; interstitial only between games |
| Troops grow too fast / too slow | Tunable `GROWTH_RATE` and `MAX_TROOPS_PER_CELL` constants in GameState.js |
| Camera hard to control | Smooth pan + zoom with mouse wheel, right-drag, pinch-zoom, mini-map click |

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP server port |
| `ALLOWED_ORIGINS` | `http://localhost:3000,...` | Comma-separated allowed CORS origins |

---

## Tuning Game Balance

Edit `server/game/GameState.js` constants at the top:

```js
const GROWTH_RATE            = 0.06;   // troops per cell per tick — increase for faster games
const MAX_TROOPS_PER_CELL    = 300;    // troop cap per cell
const INITIAL_TERRITORY_RADIUS = 4;   // spawn circle size
const INITIAL_TROOPS         = 40;    // starting troops per cell
const GAME_DURATION_TICKS    = 3000;  // 300 seconds at 10 TPS
```

Edit `server/game/GameRoom.js`:
```js
const MIN_PLAYERS   = 2;    // how many humans needed to start countdown
const COUNTDOWN_SECS = 10;  // seconds before game starts
```

---

## License

MIT — fork freely, build your empire.
