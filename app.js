const app = document.getElementById('app');

const STORAGE = {
  users: 'mafia_users',
  session: 'mafia_session',
  remember: 'mafia_remember',
  games: 'mafia_games'
};

const ROLES = {
  mafia: 'Мафия — ночью выбирает цель убийства.',
  doctor: 'Доктор — лечит одного игрока ночью.',
  commissar: 'Комиссар — проверяет роль или убивает цель ночью.',
  mistress: 'Любовница — блокирует игрока: днём он не пишет и не голосует.',
  bum: 'Бомж — видит, кто приходил ночью к выбранному игроку.',
  suicide: 'Самоубийца — побеждает, если его казнят днём.',
  civilian: 'Мирный житель — участвует в обсуждении и голосовании.'
};

let state = {
  users: load(STORAGE.users, []),
  session: load(STORAGE.session, null),
  rememberedUser: load(STORAGE.remember, null),
  games: load(STORAGE.games, []),
  currentGameId: null,
  ui: { authMode: 'login', showRole: false }
};

let timer = null;

boot();

function boot() {
  routeFromUrl();
  render();
  startTick();
}

window.addEventListener('hashchange', () => {
  routeFromUrl();
  render();
});

function routeFromUrl() {
  const hash = location.hash.replace('#', '');
  if (hash.startsWith('join/')) {
    state.currentGameId = hash.split('/')[1];
  }
}

function persist() {
  save(STORAGE.users, state.users);
  save(STORAGE.session, state.session);
  save(STORAGE.remember, state.rememberedUser);
  save(STORAGE.games, state.games);
}

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function uid() {
  return Math.random().toString(36).slice(2, 9);
}

function now() { return Date.now(); }

function currentUser() {
  if (!state.session) return null;
  return state.users.find(u => u.id === state.session.userId) || null;
}

function getGame(id = state.currentGameId) {
  return state.games.find(g => g.id === id);
}

function render() {
  const user = currentUser();
  if (!user) return renderAuth();

  const game = getGame();
  if (game && game.players.some(p => p.id === user.id)) return renderRoom(game, user);
  state.currentGameId = null;
  return renderLobby(user);
}

function renderAuth() {
  const remembered = state.rememberedUser ? state.users.find(u => u.id === state.rememberedUser) : null;
  app.innerHTML = `
  <div class="container">
    <div class="card" style="max-width:520px;margin:40px auto;">
      <h1>Мафия Онлайн</h1>
      <p>Войди или зарегистрируйся, чтобы играть.</p>
      <div class="row wrap" style="margin-bottom:8px;">
        <button class="${state.ui.authMode === 'login' ? 'primary' : 'ghost'}" onclick="setAuthMode('login')">Войти</button>
        <button class="${state.ui.authMode === 'register' ? 'primary' : 'ghost'}" onclick="setAuthMode('register')">Зарегистрироваться</button>
      </div>
      <label>Логин</label>
      <input id="login" value="${remembered?.login || ''}" placeholder="например, don_vito" />
      <label>Пароль</label>
      <input id="password" type="password" placeholder="••••••" />
      <div class="row" style="margin:12px 0;">
        <input id="remember" type="checkbox" style="width:auto" ${remembered ? 'checked' : ''} />
        <span>Запомнить меня</span>
      </div>
      <button class="primary" onclick="submitAuth()">${state.ui.authMode === 'login' ? 'Войти' : 'Создать аккаунт'}</button>
      <p class="small">Демо-версия хранит данные только в браузере (localStorage).</p>
    </div>
  </div>`;
}

function renderLobby(user) {
  const publicGames = state.games.filter(g => g.type === 'public' && g.phase === 'lobby' && g.players.length < g.maxPlayers);
  app.innerHTML = `
  <div class="container grid">
    <div class="justify">
      <h2>Главное меню — доступные игры</h2>
      <div class="row" style="width:auto;">
        <button class="primary" style="width:auto;" onclick="toggleCreate()">Создать игру</button>
        <button class="ghost" style="width:auto;" onclick="logout()">Выйти</button>
      </div>
    </div>

    <div id="createBox" class="card" style="display:none;">
      <h3>Новая игра</h3>
      <div class="grid two">
        <div>
          <label>Название</label>
          <input id="gameName" placeholder="Вечерняя мафия" />
        </div>
        <div>
          <label>Тип</label>
          <select id="gameType">
            <option value="public">Публичная</option>
            <option value="private">Приватная</option>
          </select>
        </div>
      </div>
      <button class="good" style="margin-top:10px;" onclick="createGame()">Создать</button>
    </div>

    <div class="card">
      <h3>Публичные лобби</h3>
      <div class="list">
        ${publicGames.length ? publicGames.map(g => `
          <div class="lobby-item">
            <div class="justify">
              <div>
                <strong>${escapeHtml(g.name)}</strong>
                <div class="small">${g.players.length}/${g.maxPlayers} игроков · старт через ${left(g.startAt)}</div>
              </div>
              <button style="width:auto" onclick="joinGame('${g.id}')">Войти</button>
            </div>
          </div>`).join('') : '<p>Пока нет открытых публичных игр.</p>'}
      </div>
    </div>

    <div class="card small">Ты вошёл как <b>${escapeHtml(user.login)}</b>.</div>
  </div>`;
}

function renderRoom(game, user) {
  const me = game.players.find(p => p.id === user.id);
  const isHost = game.hostId === user.id;
  const privateUrl = `${location.origin}${location.pathname}#join/${game.id}`;
  const canStart = game.players.length >= game.minPlayers;
  const chatLocked = game.phase === 'night';
  const blocked = game.blockedToday?.includes(user.id);
  const canTalk = !chatLocked && !blocked && !me.dead;
  const canVote = game.phase === 'vote' && !blocked && !me.dead;

  app.innerHTML = `
  <div class="container grid">
    <div class="card">
      <div class="justify">
        <div>
          <h2>${escapeHtml(game.name)}</h2>
          <div class="row wrap">
            <span class="badge">${game.type === 'public' ? 'Публичная' : 'Приватная'}</span>
            <span class="badge">Фаза: ${phaseLabel(game.phase)}</span>
            <span class="badge">Игроков: ${game.players.length}/${game.maxPlayers}</span>
          </div>
        </div>
        <button style="width:auto" onclick="leaveGame()">В меню</button>
      </div>

      ${game.type === 'private' ? `<p class="small">Ссылка для друзей: <span class="code">${privateUrl}</span></p>` : ''}

      ${game.phase === 'lobby' ? `
      <p>До старта: <b>${left(game.startAt)}</b>. Нужно минимум ${game.minPlayers} игрока.</p>
      <div class="row wrap">
        ${isHost ? `<button style="width:auto" onclick="extendLobby()">Продлить регистрацию +30с</button>
        <button class="good" style="width:auto" onclick="forceStart()" ${!canStart ? 'disabled' : ''}>Начать игру сейчас</button>
        <button class="ghost" style="width:auto" onclick="addBots()">Добавить ботов</button>` : ''}
      </div>` : ''}
    </div>

    <div class="grid two">
      <div class="card">
        <h3>Игроки</h3>
        <div class="list">
          ${game.players.map(p => `<div class="role-card">${p.dead ? '☠️ ' : '🙂 '}@${escapeHtml(p.login)} ${p.id === game.hostId ? '👑' : ''}</div>`).join('')}
        </div>
      </div>

      <div class="card">
        <h3>Чат</h3>
        <div class="chat" id="chatBox">${game.chat.map(m => `<p class="${m.kind || ''}">${escapeHtml(m.text)}</p>`).join('')}</div>
        <div class="row" style="margin-top:10px;">
          <input id="chatInput" placeholder="Сообщение" ${canTalk ? '' : 'disabled'} />
          <button style="width:auto" onclick="sendChat()" ${canTalk ? '' : 'disabled'}>Отправить</button>
        </div>
        <p class="small">${chatLocked ? 'Ночь: общий чат закрыт.' : blocked ? 'Тебя заблокировала любовница: чат и голосование недоступны.' : 'Чат открыт.'}</p>
      </div>
    </div>

    ${renderActions(game, me, canVote)}
  </div>

  <div id="roleOverlay" class="overlay ${state.ui.showRole ? '' : 'hidden'}" onclick="toggleRoleOverlay()">
    <div class="box">
      <h1>Ваша роль: ${roleName(me.role)}</h1>
      <p>${ROLES[me.role]}</p>
      <p class="small">Нажмите, чтобы скрыть</p>
    </div>
  </div>`;

  const chatBox = document.getElementById('chatBox');
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
}

function renderActions(game, me, canVote) {
  const aliveTargets = game.players.filter(p => !p.dead && p.id !== me.id);
  if (me.dead) return '<div class="card"><p>Ты мёртв и наблюдаешь за игрой.</p></div>';

  if (game.phase === 'night') {
    if (['civilian', 'suicide'].includes(me.role)) return '<div class="card"><p>Ночью у тебя нет действия.</p></div>';
    return `<div class="card">
      <h3>Ночное действие</h3>
      <p>${ROLES[me.role]}</p>
      <div class="vote-grid">
      ${aliveTargets.map(p => `<button onclick="nightAction('${p.id}')">${actionLabel(me.role)} @${escapeHtml(p.login)}</button>`).join('')}
      </div>
      <p class="small">Себя выбирать нельзя.</p>
    </div>`;
  }

  if (game.phase === 'discussion') return '<div class="card"><p>Обсуждение: 1 минута.</p></div>';

  if (game.phase === 'vote') {
    return `<div class="card">
      <h3>Кого выкинешь ты?</h3>
      <div class="vote-grid">
      ${aliveTargets.map(p => `<button onclick="castVote('${p.id}')" ${canVote ? '' : 'disabled'}>Голос за @${escapeHtml(p.login)}</button>`).join('')}
      </div>
    </div>`;
  }

  if (game.phase === 'confirm') {
    return `<div class="card"><h3>Вы точно хотите кикнуть @${escapeHtml(game.confirmTargetLogin)}?</h3>
      <div class="row">
        <button class="danger" onclick="confirmKick(true)" ${me.dead ? 'disabled':''}>Да</button>
        <button class="ghost" onclick="confirmKick(false)" ${me.dead ? 'disabled':''}>Нет</button>
      </div>
    </div>`;
  }

  return '';
}

function phaseLabel(p) {
  return ({ lobby:'подбор', night:'ночь', day:'день', discussion:'обсуждение', vote:'голосование', confirm:'подтверждение' })[p] || p;
}

function actionLabel(role) {
  return ({ mafia:'Убить', doctor:'Лечить', commissar:'Проверить/ударить', mistress:'Заблокировать', bum:'Посетить' })[role] || 'Выбрать';
}

function roleName(role) {
  return ({ mafia:'Мафия', doctor:'Доктор', commissar:'Комиссар', mistress:'Любовница', bum:'Бомж', suicide:'Самоубийца', civilian:'Мирный житель' })[role];
}

function submitAuth() {
  const login = document.getElementById('login').value.trim();
  const password = document.getElementById('password').value.trim();
  const remember = document.getElementById('remember').checked;
  if (!login || !password) return alert('Введи логин и пароль');

  if (state.ui.authMode === 'register') {
    if (state.users.some(u => u.login === login)) return alert('Логин уже занят');
    const user = { id: uid(), login, password };
    state.users.push(user);
    state.session = { userId: user.id };
    state.rememberedUser = remember ? user.id : null;
  } else {
    const user = state.users.find(u => u.login === login && u.password === password);
    if (!user) return alert('Неверный логин или пароль');
    state.session = { userId: user.id };
    state.rememberedUser = remember ? user.id : null;
  }

  persist();
  render();
}

function setAuthMode(mode) { state.ui.authMode = mode; render(); }
function toggleCreate() {
  const box = document.getElementById('createBox');
  if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
}
function logout() { state.session = null; persist(); render(); }

function createGame() {
  const user = currentUser();
  const name = document.getElementById('gameName').value.trim();
  const type = document.getElementById('gameType').value;
  if (!name) return alert('Укажи название игры');

  const game = {
    id: uid(),
    name,
    type,
    hostId: user.id,
    minPlayers: 4,
    maxPlayers: 20,
    createdAt: now(),
    startAt: now() + 120000,
    phase: 'lobby',
    phaseEndAt: null,
    players: [{ id: user.id, login: user.login, role: null, dead: false }],
    chat: [{ text: `Комната создана @${user.login}`, kind:'system' }],
    nightActions: {},
    blockedToday: [],
    votes: {},
    confirmVotes: {}
  };
  state.games.unshift(game);
  state.currentGameId = game.id;
  if (type === 'private') location.hash = `join/${game.id}`;
  persist(); render();
}

function joinGame(id) {
  const game = getGame(id);
  const user = currentUser();
  if (!game) return alert('Игра не найдена');
  if (game.players.some(p => p.id === user.id)) { state.currentGameId = id; return render(); }
  if (game.players.length >= game.maxPlayers) return alert('Комната заполнена');
  if (game.phase !== 'lobby') return alert('Игра уже началась');
  game.players.push({ id:user.id, login:user.login, role:null, dead:false });
  game.chat.push({ text:`@${user.login} присоединился к игре`, kind:'system' });
  state.currentGameId = id;
  persist(); render();
}

function leaveGame() {
  state.currentGameId = null;
  location.hash = '';
  render();
}

function extendLobby() {
  const game = getGame();
  if (!game || game.phase !== 'lobby') return;
  game.startAt += 30000;
  game.chat.push({ text:'Создатель продлил регистрацию на 30 секунд', kind:'system' });
  persist(); render();
}

function addBots() {
  const game = getGame();
  if (!game || game.phase !== 'lobby') return;
  const need = Math.max(0, game.minPlayers - game.players.length);
  for (let i=0;i<need;i++) game.players.push({ id:`bot_${uid()}`, login:`bot_${Math.floor(Math.random()*999)}`, role:null, dead:false, bot:true });
  game.chat.push({ text:`Добавлено ботов: ${need}`, kind:'system' });
  persist(); render();
}

function forceStart() {
  const game = getGame();
  if (!game || game.phase !== 'lobby') return;
  if (game.players.length < game.minPlayers) return alert('Недостаточно игроков');
  startGame(game);
  persist(); render();
}

function startGame(game) {
  const pool = buildRolePool(game.players.length);
  shuffle(pool);
  game.players.forEach((p, i) => { p.role = pool[i] || 'civilian'; p.dead = false; });
  game.phase = 'night';
  game.phaseEndAt = now() + 60000;
  game.chat.push({ text:'Игра началась! Первая фаза: ночь.', kind:'system' });
  game.nightActions = {};
  game.blockedToday = [];
  state.ui.showRole = true;
}

function buildRolePool(n) {
  const base = ['mafia','doctor','commissar','mistress','bum','suicide'];
  if (n >= 7) base.push('mafia');
  while (base.length < n) base.push('civilian');
  return base.slice(0, n);
}

function nightAction(targetId) {
  const game = getGame();
  const user = currentUser();
  if (!game || game.phase !== 'night') return;
  const me = game.players.find(p => p.id === user.id);
  if (!me || me.dead || targetId === me.id) return;
  game.nightActions[me.id] = targetId;
  game.chat.push({ text:`@${me.login} зафиксировал ночное действие`, kind:'system' });
  persist(); render();
}

function sendChat() {
  const game = getGame();
  const user = currentUser();
  const input = document.getElementById('chatInput');
  const text = input?.value.trim();
  if (!text || !game) return;
  game.chat.push({ text:`@${user.login}: ${text}` });
  input.value = '';
  persist(); render();
}

function castVote(targetId) {
  const game = getGame();
  const user = currentUser();
  if (!game || game.phase !== 'vote') return;
  game.votes[user.id] = targetId;
  const voter = game.players.find(p => p.id === user.id);
  const target = game.players.find(p => p.id === targetId);
  game.chat.push({ text:`@${voter.login} голосует против @${target.login}`, kind:'warn' });
  persist(); render();
}

function confirmKick(yes) {
  const game = getGame();
  const user = currentUser();
  if (!game || game.phase !== 'confirm') return;
  game.confirmVotes[user.id] = yes;
  persist(); render();
}

function processPhase(game) {
  if (game.phase === 'lobby' && now() >= game.startAt && game.players.length >= game.minPlayers) {
    startGame(game); return;
  }
  if (!game.phaseEndAt || now() < game.phaseEndAt) return;

  if (game.phase === 'night') {
    resolveNight(game);
    game.phase = 'discussion';
    game.phaseEndAt = now() + 60000;
    return;
  }
  if (game.phase === 'discussion') {
    game.phase = 'vote';
    game.votes = {};
    game.phaseEndAt = now() + 60000;
    game.chat.push({ text:'Голосование началось: кого выкинешь ты?', kind:'system' });
    return;
  }
  if (game.phase === 'vote') {
    const top = tally(game.votes);
    if (!top) {
      game.chat.push({ text:'Никто не набрал голосов. Ночь снова.', kind:'system' });
      game.phase = 'night';
      game.phaseEndAt = now() + 60000;
      return;
    }
    const target = game.players.find(p => p.id === top);
    game.confirmTarget = top;
    game.confirmTargetLogin = target.login;
    game.confirmVotes = {};
    game.phase = 'confirm';
    game.phaseEndAt = now() + 25000;
    game.chat.push({ text:`Вы точно хотите кикнуть @${target.login}?`, kind:'system' });
    return;
  }
  if (game.phase === 'confirm') {
    const yes = Object.values(game.confirmVotes).filter(Boolean).length;
    const no = Object.values(game.confirmVotes).filter(v => v === false).length;
    if (yes > no) {
      const target = game.players.find(p => p.id === game.confirmTarget);
      if (target) target.dead = true;
      game.chat.push({ text:`@${target.login} изгнан голосованием`, kind:'warn' });
      if (target.role === 'suicide') game.chat.push({ text:'Самоубийца достиг цели и победил!', kind:'warn' });
    } else {
      game.chat.push({ text:'Мнения жителей разошлись, никого не выгнали', kind:'system' });
    }
    game.phase = 'night';
    game.phaseEndAt = now() + 60000;
    game.nightActions = {};
    game.blockedToday = [];
    checkWin(game);
  }
}

function resolveNight(game) {
  const alive = game.players.filter(p => !p.dead);
  const mafiaIds = alive.filter(p => p.role === 'mafia').map(p => p.id);
  const doctorId = alive.find(p => p.role === 'doctor')?.id;
  const mistressId = alive.find(p => p.role === 'mistress')?.id;
  const commissarId = alive.find(p => p.role === 'commissar')?.id;
  const bumId = alive.find(p => p.role === 'bum')?.id;

  const mafiaTargets = mafiaIds.map(id => game.nightActions[id]).filter(Boolean);
  const mafiaTarget = mafiaTargets.length ? mafiaTargets[Math.floor(Math.random() * mafiaTargets.length)] : null;
  const healTarget = doctorId ? game.nightActions[doctorId] : null;
  const blockTarget = mistressId ? game.nightActions[mistressId] : null;
  const commTarget = commissarId ? game.nightActions[commissarId] : null;
  const bumTarget = bumId ? game.nightActions[bumId] : null;

  game.blockedToday = blockTarget ? [blockTarget] : [];

  if (mafiaTarget) {
    const victim = game.players.find(p => p.id === mafiaTarget);
    if (healTarget === mafiaTarget) {
      game.chat.push({ text:`@${victim.login} умер, но доктор вылечил его!`, kind:'ok' });
      if (!victim.bot) announce('Ты умер, но доктор вылечил тебя!');
    } else {
      victim.dead = true;
      game.chat.push({ text:`Ночью был убит @${victim.login}`, kind:'warn' });
      if (!victim.bot) announce('Ты умер этой ночью');
    }
  }

  if (commTarget) {
    const target = game.players.find(p => p.id === commTarget);
    game.chat.push({ text:`[ЛИЧНО КОМИССАРУ] Роль @${target.login}: ${roleName(target.role)}`, kind:'system' });
  }
  if (bumTarget) {
    const visitors = [];
    for (const [actorId, targetId] of Object.entries(game.nightActions)) {
      if (targetId === bumTarget) {
        const actor = game.players.find(p => p.id === actorId);
        if (actor) visitors.push(actor.login);
      }
    }
    game.chat.push({ text:`[ЛИЧНО БОМЖУ] К @${(game.players.find(p => p.id === bumTarget)||{}).login || '?'} приходили: ${visitors.join(', ') || 'никто'}`, kind:'system' });
  }

  game.nightActions = {};
  game.chat.push({ text:'Наступил день. Обсуждение 1 минута.', kind:'system' });
  checkWin(game);
}

function announce(message) {
  const box = document.createElement('div');
  box.className = 'overlay';
  box.innerHTML = `<div class="box"><h1>${message}</h1><p>Нажми, чтобы закрыть</p></div>`;
  box.onclick = () => box.remove();
  document.body.appendChild(box);
}

function tally(votes) {
  const cnt = {};
  for (const t of Object.values(votes)) cnt[t] = (cnt[t] || 0) + 1;
  let best = null;
  for (const [id, v] of Object.entries(cnt)) {
    if (!best || v > best.v) best = { id, v };
  }
  return best?.id || null;
}

function checkWin(game) {
  const alive = game.players.filter(p => !p.dead);
  const mafia = alive.filter(p => p.role === 'mafia').length;
  const others = alive.length - mafia;
  if (mafia === 0) {
    game.phase = 'lobby';
    game.chat.push({ text:'Победа мирных! Игра перезапущена в режим лобби.', kind:'ok' });
    game.startAt = now() + 120000;
  } else if (mafia >= others) {
    game.phase = 'lobby';
    game.chat.push({ text:'Победа мафии! Игра перезапущена в режим лобби.', kind:'warn' });
    game.startAt = now() + 120000;
  }
}

function left(ts) {
  const sec = Math.max(0, Math.ceil((ts - now()) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

function escapeHtml(s = '') {
  return s.replace(/[&<>'"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

function startTick() {
  clearInterval(timer);
  timer = setInterval(() => {
    state.games.forEach(processPhase);
    persist();
    render();
  }, 1000);
}

window.submitAuth = submitAuth;
window.setAuthMode = setAuthMode;
window.toggleCreate = toggleCreate;
window.logout = logout;
window.createGame = createGame;
window.joinGame = joinGame;
window.leaveGame = leaveGame;
window.extendLobby = extendLobby;
window.forceStart = forceStart;
window.sendChat = sendChat;
window.castVote = castVote;
window.confirmKick = confirmKick;
window.nightAction = nightAction;
window.toggleRoleOverlay = () => { state.ui.showRole = !state.ui.showRole; render(); };
window.addBots = addBots;
