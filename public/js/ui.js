/**
 * ui.js – HUD, leaderboard, kill-feed, chat, lobby, game-over screens.
 */
const UI = (() => {
  // ── DOM refs ──────────────────────────────────────────────────────────────
  const $ = id => document.getElementById(id);

  const els = {
    loading:     $('loadingScreen'),
    loadMsg:     $('loadingMsg'),
    lobby:       $('lobbyScreen'),
    lobbyStatus: $('lobbyStatus'),
    playerList:  $('playerList'),
    countdown:   $('countdownDisplay'),
    countdownNum:$('countdownNum'),
    gameContainer: $('gameContainer'),
    hudColorDot: $('hudColorDot'),
    hudName:     $('hudName'),
    hudTerritory:$('hudTerritory'),
    hudTroops:   $('hudTroops'),
    hudTimer:    $('hudTimer'),
    leaderboard: $('leaderboard'),
    killFeed:    $('killFeed'),
    chatBox:     $('chatBox'),
    chatMessages:$('chatMessages'),
    chatInput:   $('chatInput'),
    chatSend:    $('chatSend'),
    chatToggle:  $('chatToggle'),
    miniMap:     $('miniMap'),
    zoomHint:    $('zoomHint'),
    gameOver:    $('gameOverScreen'),
    goResult:    $('goResult'),
    goTitle:     $('goTitle'),
    goStats:     $('goStats'),
    rematchBtn:  $('rematchBtn'),
  };

  let myIndex  = 0;
  let myColor  = '#4f8eff';
  let myName   = 'Player';
  let chatOpen = false;
  let mmVisible= true;

  const cb = {};
  function on(evt, fn) { cb[evt] = fn; }

  // ── Screen switches ───────────────────────────────────────────────────────
  function showLoading(msg) {
    els.loading.style.display = 'flex';
    els.lobby.classList.add('hidden');
    els.gameContainer.classList.add('hidden');
    els.gameOver.classList.add('hidden');
    if (msg) els.loadMsg.textContent = msg;
  }

  function showLobby() {
    els.loading.style.display = 'none';
    els.lobby.classList.remove('hidden');
    els.gameContainer.classList.add('hidden');
  }

  function showGame() {
    els.loading.style.display = 'none';
    els.lobby.classList.add('hidden');
    els.gameOver.classList.add('hidden');
    els.gameContainer.classList.remove('hidden');
    // Brief zoom hint
    els.zoomHint.classList.remove('hidden');
    setTimeout(() => els.zoomHint.classList.add('hidden'), 6000);
  }

  function showGameOver(data) {
    els.gameOver.classList.remove('hidden');
    els.gameContainer.classList.add('hidden');

    if (data.winner) {
      if (data.winner.index === myIndex) {
        els.goResult.textContent = '🏆';
        els.goTitle.textContent  = 'You Won!';
        els.goTitle.style.color  = '#ffd700';
      } else {
        els.goResult.textContent = '💀';
        els.goTitle.textContent  = `${data.winner.name} Won!`;
        els.goTitle.style.color  = data.winner.color;
      }
    } else {
      els.goResult.textContent = '🤝';
      els.goTitle.textContent  = 'Draw!';
    }

    // Stats table
    const medals = ['🥇','🥈','🥉'];
    els.goStats.innerHTML = data.stats.slice(0, 8).map((p, i) => `
      <div class="go-stat-row">
        <span class="rank">${medals[i] || (i + 1)}</span>
        <span class="dot" style="background:${p.color}"></span>
        <span class="pname">${esc(p.name)}</span>
        <span class="pscore">${p.territory} cells</span>
      </div>`
    ).join('');
  }

  // ── Lobby ─────────────────────────────────────────────────────────────────
  function setLobbyStatus(msg) {
    els.lobbyStatus.textContent = msg;
  }

  function setLobbyPlayers(players) {
    els.playerList.innerHTML = players.map(p => `
      <div class="player-badge">
        <span class="dot" style="background:${p.color}"></span>
        <span>${esc(p.name)}</span>
      </div>`
    ).join('');
  }

  function showCountdown(secs) {
    els.countdown.classList.remove('hidden');
    els.countdownNum.textContent = secs;
    if (secs <= 0) els.countdown.classList.add('hidden');
  }

  // ── HUD ───────────────────────────────────────────────────────────────────
  function setMyPlayer(index, color, name) {
    myIndex = index; myColor = color; myName = name;
    els.hudColorDot.style.background = color;
    els.hudName.textContent = name;
  }

  function updateStats(territory, troops, gameTimerTicks, maxTicks) {
    els.hudTerritory.textContent = territory;
    els.hudTroops.textContent    = troops >= 1000 ? (troops/1000).toFixed(1)+'k' : troops;

    const remaining = Math.max(0, maxTicks - gameTimerTicks);
    const secs = Math.floor(remaining / 10); // 10 TPS
    const m = Math.floor(secs / 60);
    const s = (secs % 60).toString().padStart(2,'0');
    els.hudTimer.textContent = `${m}:${s}`;
    els.hudTimer.classList.toggle('urgent', secs < 30);
  }

  function updateLeaderboard(playerStats) {
    const sorted = [...playerStats].sort((a, b) => b.territory - a.territory);
    els.leaderboard.innerHTML =
      '<div class="leaderboard-title">Leaderboard</div>' +
      sorted.slice(0, 10).map((p, i) => `
        <div class="lb-row ${p.index === myIndex ? 'you' : ''} ${p.alive ? '' : 'dead'}">
          <span style="color:${p.color};font-weight:700;min-width:14px">${i+1}</span>
          <span class="dot" style="background:${p.color}"></span>
          <span class="name">${esc(p.name)}</span>
          <span class="territory">${p.territory}</span>
        </div>`
      ).join('');
  }

  // ── Kill feed ─────────────────────────────────────────────────────────────
  function addKillEntry(html) {
    const div = document.createElement('div');
    div.className = 'kill-entry';
    div.innerHTML = html;
    els.killFeed.appendChild(div);
    setTimeout(() => div.remove(), 4000);
    // Max 5 entries
    while (els.killFeed.children.length > 5) {
      els.killFeed.removeChild(els.killFeed.firstChild);
    }
  }

  function onPlayerEliminated(data, allPlayers) {
    const p = allPlayers.find(x => x.index === data.playerIndex);
    const name = p ? p.name : data.name || 'Unknown';
    const color = p ? p.color : '#888';
    addKillEntry(`<span style="color:${color}">☠ ${esc(name)}</span> was eliminated`);
  }

  // ── Chat ──────────────────────────────────────────────────────────────────
  function toggleChat() {
    chatOpen = !chatOpen;
    els.chatBox.classList.toggle('hidden', !chatOpen);
    if (chatOpen) {
      els.chatInput.focus();
    }
  }

  function addChatMessage(playerIndex, name, text, color) {
    const div = document.createElement('div');
    div.className = 'chat-msg';
    div.innerHTML = `<span class="author" style="color:${color||'#aaa'}">${esc(name)}</span>: ${esc(text)}`;
    els.chatMessages.appendChild(div);
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
    while (els.chatMessages.children.length > 50) {
      els.chatMessages.removeChild(els.chatMessages.firstChild);
    }
  }

  function toggleMinimap() {
    mmVisible = !mmVisible;
    els.miniMap.style.display = mmVisible ? '' : 'none';
  }

  // ── Bind internal events ──────────────────────────────────────────────────
  function bindEvents() {
    els.chatToggle.addEventListener('click', toggleChat);
    els.chatSend.addEventListener('click', _sendChat);
    els.chatInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { _sendChat(); e.stopPropagation(); }
      if (e.key === 'Escape') { toggleChat(); }
    });
    els.rematchBtn.addEventListener('click', () => {
      if (cb.rematch) cb.rematch();
    });
  }

  function _sendChat() {
    const text = els.chatInput.value.trim();
    if (text && cb.chat) {
      cb.chat(text);
      els.chatInput.value = '';
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  function esc(str) {
    return String(str)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  return {
    on, bindEvents,
    showLoading, showLobby, showGame, showGameOver,
    setLobbyStatus, setLobbyPlayers, showCountdown,
    setMyPlayer, updateStats, updateLeaderboard,
    onPlayerEliminated, addKillEntry,
    addChatMessage, toggleChat, toggleMinimap,
    get chatOpen() { return chatOpen; }
  };
})();
