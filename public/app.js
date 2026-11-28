const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').replace(/\bthe\b/g, '').replace(/\s+/g, ' ').trim();

const findGame = (name) => window.MPU.matchGame(window.GAMES, name);

// --- Gemeinsame Notizen (Rulesheet/Strategie je Geraet) ---
let notes = {};
let notesInfo = { persistent: true, editable: true };
const { cleanName, gkey } = window.MPU;
// Nur exakte Treffer (Variante wie "(Pro)" egal): unscharfer Abgleich hat fremde Geraete
// zusammengelegt, z. B. "Black Knight: Swords of Rage" mit "Black Knight".
const pinEntry = (name) => {
  const c = cleanName(name);
  if (!c) return null;
  return window.PINSIDE.find((p) => norm(p.name) === norm(c)) || window.PINSIDE.find((p) => norm(p.name) === gkey(c)) || null;
};
const noteKey = (name) => { const p = pinEntry(name); return norm(p ? p.name : cleanName(name)); };
// Alter Schluessel mit Kuerzel (z. B. "s dolly parton") bleibt lesbar.
const getNote = (name) => notes[noteKey(name)] || notes[norm(name)];
const hasNote = (name) => { const n = getNote(name); return !!(n && (n.rules || n.strategy)); };
const rich = (t) => esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener" style="color:#facc15">${u}</a>`);

function notesHtml(name, editing) {
  const n = getNote(name) || {};
  const head = '<h3>Majo Strategie</h3>';
  if (editing) {
    return `${head}<label class="muted">Rulesheet (Text oder Link)</label><textarea id="nRules" rows="4">${esc(n.rules || '')}</textarea>
      <label class="muted">Strategie</label><textarea id="nStrat" rows="8">${esc(n.strategy || '')}</textarea>
      <div><button data-save="1">Speichern</button> <button data-cancel="1" class="alt">Abbrechen</button> <span id="nMsg" class="muted"></span></div>`;
  }
  return `${head}<p><b>Rulesheet:</b></p><div class="note">${n.rules ? rich(n.rules) : '<span class="muted">noch nichts eingetragen</span>'}</div>
    <p><b>Strategie:</b></p><div class="note">${n.strategy ? rich(n.strategy) : '<span class="muted">noch nichts eingetragen</span>'}</div>
    ${n.updated ? `<div class="muted">Zuletzt geändert: ${esc(new Date(n.updated).toLocaleString('de-DE'))}</div>` : ''}
    <button data-edit="1" class="alt">✎ Bearbeiten</button>`;
}

function proHtml(name) {
  const P = window.PRO_TIPS;
  if (!P) return '';
  const n = norm(name);
  const items = [];
  P.players.forEach((p) => Object.keys(p.machines || {}).forEach((m) => { if (norm(m) === n) items.push(...p.machines[m]); }));
  // Allgemeines "Profi-Mindset" wird bewusst nicht angezeigt (Majos Wunsch), nur geraetespezifische Tipps.
  return items.length ? '<h3>Profi-Tipps (dieses Gerät)</h3><ul>' + items.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>' : '';
}

function kiHtml(name) {
  const k = window.MPU.matchGame(window.KI_RESEARCH, name);
  if (!k) return '';
  const ul = (a) => '<ul>' + a.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>';
  return `<h3>KI Recherche</h3><p><b>Rulesheet:</b></p>${ul(k.rules)}<p><b>Strategie:</b></p>${ul(k.strategy)}<p class="muted">Quelle: ${rich(k.source)}</p>`;
}

function gameBody(name, tag = 'h2') {
  const g = findGame(name);
  const list = (a) => '<ul>' + a.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>';
  return `<${tag}>${esc(g ? g.name : cleanName(name))}</${tag}>
    <div class="muted">${g ? esc(g.maker + ' · ' + g.year) : ''}</div>
    <div id="notes" data-name="${esc(name)}">${notesHtml(name)}</div>
    ${kiHtml(name)}
    ${g ? `<h3>Tipps</h3>${list(g.tips)}<h3>Turnierstrategie</h3>${list(g.strategy)}` : '<p class="warn">Für dieses Gerät sind noch keine recherchierten Tipps hinterlegt.</p>'}
    ${proHtml(g ? g.name : name)}
    ${g && g.sources.length ? '<p class="muted">Quellen: ' + g.sources.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener" style="color:#facc15">${esc(new URL(u).hostname)}</a>`).join(' · ') + '</p>' : ''}`;
}

function showGame(name, fromList) {
  const back = fromList ? '<button class="back" data-back="1">← Zurück zum Turnier</button>' : '';
  $('#detail').innerHTML = back + gameBody(name);
  $('#modal').hidden = false;
  $('#modal').scrollTop = 0;
}

async function saveNote(name) {
  let key = localStorage.getItem('editKey');
  if (!key) key = prompt('Bearbeitungs-Passwort (EDIT_KEY):');
  if (!key) return;
  $('#nMsg').textContent = 'Speichere …';
  try {
    const r = await fetch('/api/notes/' + encodeURIComponent(noteKey(name)), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-edit-key': key },
      body: JSON.stringify({ rules: $('#nRules').value, strategy: $('#nStrat').value }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 403) localStorage.removeItem('editKey');
    if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status);
    localStorage.setItem('editKey', key);
    notes = j.notes;
    $('#notes').innerHTML = notesHtml(name);
  } catch (e) { $('#nMsg').textContent = '⚠ ' + e.message; }
}

async function loadNotes() {
  const r = await fetch('/api/notes', { cache: 'no-store' });
  if (!r.ok) throw new Error('Notizen: Fehler ' + r.status);
  const j = await r.json();
  notes = j.notes || {};
  notesInfo = { persistent: j.persistent, editable: j.editable };
}

// --- Navigation: Zurueck-Taste geht in der App einen Schritt zurueck ---
let cur = history.state || { tab: 'tournaments' }; // nach Neuladen: vorherigen Bildschirm wiederherstellen
function applyState(s) {
  cur = s;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === s.tab));
  ['tournaments', 'games', 'majo'].forEach((id) => { $('#' + id).hidden = id !== s.tab; });
  if (!s.modal) { $('#modal').hidden = true; return; }
  if (s.modal === 'arenas') showArenas(s.tid, s.sub, s.who); else showGame(s.name, s.tid != null);
}
function nav(patch) {
  const s = { tab: cur.tab, ...patch };
  history.pushState(s, '');
  applyState(s);
}
window.addEventListener('popstate', (e) => applyState(e.state || { tab: 'tournaments' }));
history.replaceState(cur, '');

// --- Flipper-Liste ---
const byName = (a, b) => cleanName(a).localeCompare(cleanName(b), 'de', { sensitivity: 'base' });
function renderGames() {
  const q = norm($('#search').value);
  const items = window.GAMES.filter((g) => !q || norm(g.name + ' ' + g.aliases.join(' ')).includes(q)).sort((a, b) => byName(a.name, b.name));
  $('#gList').innerHTML = items.map((g) => `<div class="item click" data-g="${esc(g.name)}"><b>${esc(g.name)}</b> <span class="muted">${esc(g.maker)} · ${g.year}</span></div>`).join('')
    || '<p class="muted">Nichts gefunden.</p>';
}


// --- Matchplay ---
let selected = JSON.parse(localStorage.getItem('playerSel') || 'null');
let tournaments = [];
let completedLimit = 10;
let busy = false;
const detailCache = new Map(); // abgeschlossene Turniere aendern sich nicht mehr

const mpGet = async (p) => {
  const r = await fetch('/api/mp/' + p, { cache: 'no-store' });
  if (!r.ok) {
    if (r.status === 429) throw new Error('Matchplay ist gerade ausgelastet, die Daten werden gleich automatisch aktualisiert');
    const hint = r.status === 401 ? ' (Token ungueltig oder fehlt: MATCHPLAY_TOKEN am Server pruefen)' : '';
    throw new Error('Matchplay-Fehler ' + r.status + hint);
  }
  const j = await r.json();
  return j.data ?? j;
};

async function loadDetail(t, uid = selected && selected.userId) {
  const ck = t.tournamentId + ':' + uid; // Platzierung haengt vom Spieler ab
  const hit = detailCache.get(ck);
  if (hit) return hit;
  try {
    const [d, st] = await Promise.all([
      mpGet(`tournaments/${t.tournamentId}?includePlayers=true&includeArenas=true`),
      t._s === 'soon' ? null : mpGet(`tournaments/${t.tournamentId}/standings`).catch(() => null),
    ]);
    const full = { ...t, ...d, _s: t._s, _standings: st, _place: uid != null ? window.MPU.placement(st, d && d.players, uid) : null };
    // Ohne Standings (z. B. Matchplay-Limit) nicht merken, sonst fehlt die Platzierung dauerhaft.
    if (t._s === 'done' && !t._stale && st) detailCache.set(ck, full);
    return full;
  } catch { return t; }
}

const byStart = (dir) => (a, b) => dir * (new Date(a.startUtc || 0) - new Date(b.startUtc || 0));

async function loadTournaments() {
  const sel = selected;
  if (!sel) { tournaments = []; return; }
  const q = (s) => mpGet(`tournaments?played=${sel.userId}&status=${s}`);
  const [live, soon, done] = await Promise.all([q('started'), q('upcoming'), q('completed')]);
  const tag = (a, s) => (a || []).map((t) => ({ ...t, _s: s }));
  const now = Date.now();
  const isPast = (t) => t.startUtc && new Date(t.startUtc) < now;
  // Als "geplant" gefuehrte Turniere mit Startdatum in der Vergangenheit gelten als vergangen.
  const future = tag(soon, 'soon').filter((t) => !isPast(t));
  const stale = tag(soon, 'done').filter(isPast).map((t) => ({ ...t, _stale: true }));
  const past = [...tag(done, 'done'), ...stale].sort(byStart(-1));
  const list = [
    ...future.sort(byStart(1)).slice(0, 15),
    ...tag(live, 'live').sort(byStart(1)).slice(0, 15),
    ...past.slice(0, completedLimit),
  ];
  const detailed = await Promise.all(list.map((t) => loadDetail(t))); // nicht map(loadDetail): sonst wird der Index als Spieler-ID uebergeben
  if (sel !== selected) return false; // Spieler wurde inzwischen gewechselt: altes Ergebnis verwerfen
  tournaments = detailed.filter((t) => window.MPU.isPlayer(t.players, sel.userId));
}

const LABEL = { live: ['LIVE', 'live'], soon: ['geplant', ''], done: ['abgeschlossen', ''] };

const tcard = (t, who = selected && selected.userId) => {
  const [txt, cls] = t._stale ? ['nicht gestartet', ''] : LABEL[t._s];
  const place = t._place ? `<div><b class="${window.MPU.placeClass(t._place.position, t._place.total)}">${t._s === 'live' ? 'Aktuell ' : ''}Platz ${t._place.position}</b> <span class="muted">von ${t._place.total}</span></div>` : '';
  const n = (t.arenas || []).length;
  return `<div class="item click" data-t="${esc(t.tournamentId)}" data-who="${esc(who ?? '')}"><b>${esc(t.name)}</b> <span class="tag ${cls}">${txt}</span>
  <div class="muted">${esc(t.startUtc ? new Date(t.startUtc).toLocaleString('de-DE') : '')}</div>${place}
  <div class="muted">${n ? n + ' Flipper' : 'Keine Geräte hinterlegt'} – antippen für Details</div></div>`;
};

function renderTournaments() {
  const el = $('#tList');
  if (!selected) { el.innerHTML = '<p class="muted">Namen oder IFPA-Nummer eintippen und einen Vorschlag auswählen.</p>'; return; }
  if (!tournaments.length) { el.innerHTML = `<p class="muted">Keine Turniere für ${esc(selected.name)} gefunden.</p>`; return; }
  const doneCount = tournaments.filter((t) => t._s === 'done').length;
  const HEAD = { soon: 'Anstehende Turniere (nächstes zuerst)', live: 'Laufende Turniere', done: 'Vergangene Turniere (neueste zuerst)' };
  let last = null;
  el.innerHTML = `<p class="muted">Spieler: <b>${esc(selected.name)}</b></p>` + tournaments.map((t) => {
    const head = t._s !== last ? `<h2 class="sep">${HEAD[t._s]}</h2>` : '';
    last = t._s;
    return head + tcard(t);
  }).join('') + (doneCount >= completedLimit ? '<button id="more">Mehr abgeschlossene Turniere</button>' : '');
}

// --- Turnier-Detail mit Reitern ---
// Marcos laufende/geplante Turniere: Player, aktuelle Runde, Flipper. Abgeschlossene: Flipper, Standings.
const ifpaRank = new Map(); // userId -> Weltranglistenplatz (null = keiner), fehlt = noch nicht geladen
const roundData = new Map(); // tournamentId -> { rounds, games, standings, t }
let h2hData = null;
let h2hAt = 0;
const loading = new Set();

const isMajo = (who) => majoUser && String(who) === String(majoUser.userId);
const findTour = (id, who) => (isMajo(who) ? majoLive.concat(majoList, majoPast, tournaments) : tournaments.concat(majoLive, majoList, majoPast))
  .find((x) => String(x.tournamentId) === String(id));

// Laedt etwas im Hintergrund und zeichnet danach den offenen Reiter neu.
function bg(key, fn) {
  if (loading.has(key)) return;
  loading.add(key);
  fn().catch(() => {}).finally(() => { loading.delete(key); if (cur.modal === 'arenas' && !$('#nRules')) showArenas(cur.tid, cur.sub, cur.who, true); });
}

function needRanks(players) {
  const ids = players.map(window.MPU.pkey).filter((k) => k.startsWith('u:')).map((k) => k.slice(2)).filter((u) => !ifpaRank.has(u));
  if (!ids.length) return;
  bg('ranks', async () => {
    // Je 4 gleichzeitig; der Server merkt sich die Antworten 6 Stunden.
    for (let i = 0; i < ids.length; i += 4) {
      await Promise.all(ids.slice(i, i + 4).map(async (u) => {
        try { const j = await mpGet(`users/${u}?includeIfpa=1`); ifpaRank.set(u, (j && j.ifpa && j.ifpa.rank) || null); } catch { ifpaRank.set(u, null); }
      }));
    }
  });
}

function needH2h() {
  if (!majoUser || (h2hData && h2hData.ready && !h2hData.building && Date.now() - h2hAt < 60000)) return;
  if (h2hData && Date.now() - h2hAt < 10000) return;
  bg('h2h', async () => {
    const r = await fetch('/api/h2h/' + majoUser.userId, { cache: 'no-store' });
    if (r.ok) { h2hData = await r.json(); h2hAt = Date.now(); }
  });
}

const rankOf = (p) => { const k = window.MPU.pkey(p); return k.startsWith('u:') ? ifpaRank.get(k.slice(2)) : null; };
const rankTxt = (p) => { const k = window.MPU.pkey(p); const r = rankOf(p); return r ? `WR #${r}` : k.startsWith('u:') && !ifpaRank.has(k.slice(2)) ? 'WR …' : 'WR –'; };
function h2hTxt(p) {
  if (isMajo(window.MPU.pkey(p).slice(2))) return '';
  if (!h2hData) return '<span class="muted">Direkter Vergleich: lade …</span>';
  const r = h2hData.records && h2hData.records[window.MPU.pkey(p)];
  const wip = h2hData.ready ? '' : ` <span class="muted">(berechne, ${h2hData.tournaments} von ${h2hData.total ?? '?'} Turnieren)</span>`;
  if (!r) return `<span class="muted">Noch kein direktes Duell mit Marco</span>${wip}`;
  return `Marco ${r[0]} : ${r[1]}${r[2] ? ` <span class="muted">(${r[2]} unentschieden)</span>` : ''} <span class="muted">Siege : Niederlagen</span>${wip}`;
}

function playersTab(t) {
  const ps = (t.players || []).slice();
  if (!ps.length) return '<p class="muted">Keine Teilnehmer hinterlegt.</p>';
  needRanks(ps);
  needH2h();
  ps.sort((a, b) => (rankOf(a) || Infinity) - (rankOf(b) || Infinity) || byName(a.name, b.name));
  return `<div class="muted">${ps.length} Teilnehmer, sortiert nach Weltranglistenplatz (WR, IFPA)</div>` + ps.map((p) => {
    const me = isMajo(window.MPU.pkey(p).slice(2));
    return `<div class="item${me ? ' me' : ''}"><b>${esc(p.name)}</b> <span class="tag">${rankTxt(p)}</span><div>${h2hTxt(p)}</div></div>`;
  }).join('');
}

function roundTab(t, who) {
  if (t._s !== 'live') return '<p class="muted">Das Turnier hat noch nicht begonnen. Die aktuelle Runde erscheint hier, sobald es läuft.</p>';
  const d = roundData.get(String(t.tournamentId));
  if (!d || Date.now() - d.t > 10000) {
    bg('round:' + t.tournamentId, async () => {
      const [rounds, games, standings] = await Promise.all([mpGet(`tournaments/${t.tournamentId}/rounds`), mpGet(`tournaments/${t.tournamentId}/games`), mpGet(`tournaments/${t.tournamentId}/standings`).catch(() => null)]);
      roundData.set(String(t.tournamentId), { rounds, games, standings, t: Date.now() });
    });
  }
  if (!d) return '<p class="muted">Lade aktuelle Runde …</p>';
  const players = t.players || [];
  const me = players.find((p) => String(p.claimedBy ?? p.userId) === String(who));
  const round = window.MPU.currentRound(d.rounds);
  if (!me || !round) return '<p class="muted">Noch keine Runde ausgelost.</p>';
  const game = (d.games || []).find((g) => String(g.roundId) === String(round.roundId) && (g.playerIds || []).includes(me.playerId));
  const title = `<h3>${'Runde ' + esc(round.index != null ? round.index + 1 : round.name)}${round.status === 'completed' ? ' <span class="tag">abgeschlossen</span>' : ''}</h3>`;
  if (!game) return title + '<p class="muted">Marco hat in dieser Runde kein Spiel (Freilos oder noch nicht ausgelost).</p>';
  const pos = new Map((d.standings || []).map((s) => [s.playerId, s.position]));
  const total = (d.standings || []).length;
  const opps = game.playerIds.filter((id) => id !== me.playerId).map((id) => players.find((p) => p.playerId === id)).filter(Boolean);
  needRanks(opps);
  needH2h();
  const arena = (t.arenas || []).find((a) => String(a.arenaId) === String(game.arenaId)) || game.arena;
  return title + (game.status === 'completed' ? '<p class="muted">Spiel ist bereits beendet.</p>' : '')
    + `<p><b>Gegner</b></p>`
    + (opps.map((p) => `<div class="item"><b>${esc(p.name)}</b> <span class="tag">${pos.get(p.playerId) ? `Standings ${pos.get(p.playerId)}${total ? ' von ' + total : ''}` : 'Standings –'}</span> <span class="tag">${rankTxt(p)}</span><div>${h2hTxt(p)}</div></div>`).join('') || '<p class="muted">Kein Gegner eingetragen.</p>')
    + (arena ? `<div class="round-game"><p><b>Gerät</b></p>${gameBody(arena.name, 'h3')}</div>` : '<p class="muted">Gerät noch nicht zugeteilt.</p>');
}

function standingsTab(t, who) {
  const st = (t._standings || []).slice().sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9));
  if (!st.length) return `<p class="muted">${t._s === 'live' ? 'Noch keine Standings verfügbar.' : 'Keine Abschlusstabelle verfügbar.'}</p>`;
  const byId = new Map((t.players || []).map((p) => [p.playerId, p]));
  return st.map((s) => {
    const p = byId.get(s.playerId) || {};
    const me = who && String(p.claimedBy ?? p.userId) === String(who);
    return `<div class="item${me ? ' me' : ''}"><b class="${window.MPU.placeClass(s.position, st.length)}">${esc(s.position)}.</b> ${esc(p.name || s.name || '?')}${s.points != null ? ` <span class="muted">${esc(s.points)} Pkt.</span>` : ''}</div>`;
  }).join('');
}

function arenasTab(t) {
  const arenas = (t.arenas || []).slice().sort((a, b) => byName(a.name, b.name));
  return `<div class="muted">${arenas.length} Flipper – antippen für Tipps &amp; Strategie</div>`
    + (arenas.map((a) => `<div class="item click" data-g="${esc(a.name)}"><b>${esc(cleanName(a.name))}</b>${hasNote(a.name) ? ' <span class="tag">✎ Notiz</span>' : ''}${findGame(a.name) || window.MPU.matchGame(window.KI_RESEARCH, a.name) ? '' : ' <span class="muted">(keine recherchierten Tipps)</span>'}</div>`).join('')
      || '<p class="muted">Keine Geräte hinterlegt.</p>');
}

function showArenas(id, sub, who, keepScroll) {
  const t = findTour(id, who);
  if (!t) return;
  const live = t._s === 'live' ? [['standings', 'Standings'], ['games', 'Flipper']] : [['games', 'Flipper']];
  const tabs = t._s === 'done' ? [['games', 'Flipper'], ['standings', 'Standings']]
    : isMajo(who) ? [['players', 'Player'], ['round', 'aktuelle Runde'], ...live] : t._s === 'live' ? live : [];
  if (!tabs.some(([k]) => k === sub)) sub = tabs.length ? tabs[0][0] : 'games';
  const body = { games: arenasTab, players: playersTab, round: roundTab, standings: standingsTab }[sub](t, who);
  const top = $('#modal').scrollTop;
  $('#detail').innerHTML = `<h2>${esc(t.name)}</h2>`
    + (tabs.length ? '<nav class="subtabs">' + tabs.map(([k, l]) => `<button data-sub="${k}" class="${k === sub ? 'active' : ''}">${l}</button>`).join('') + '</nav>' : '')
    + body;
  $('#modal').hidden = false;
  $('#modal').scrollTop = keepScroll ? top : 0;
}

// --- Majo: kommende und letzte 5 Turniere von Marco Siemund ---
let majoList = [];
let majoPast = [];
let majoLive = [];
let majoUser = JSON.parse(localStorage.getItem('majoUser') || 'null');

async function loadMajo() {
  if (!majoUser) {
    const us = await fetchUsers('Marco Siemund');
    majoUser = us.find((u) => norm(u.name) === 'marco siemund') || us[0];
    if (!majoUser) throw new Error('Marco Siemund nicht gefunden');
    localStorage.setItem('majoUser', JSON.stringify({ userId: majoUser.userId, name: majoUser.name }));
  }
  const uid = majoUser.userId;
  const get = (qs) => mpGet('tournaments?' + qs).catch(() => []);
  const [played, owned, done, live] = await Promise.all([get(`played=${uid}&status=upcoming`), get(`owner=${uid}&status=upcoming`), get(`played=${uid}&status=completed`), get(`played=${uid}&status=started`)]);
  const own = (owned || []).filter((t) => t.ownerId != null && String(t.ownerId) === String(uid));
  const byId = new Map();
  [...(played || []), ...own].forEach((t) => byId.set(t.tournamentId, { ...t, _s: 'soon' }));
  const now = Date.now();
  const future = [...byId.values()].filter((t) => !t.startUtc || new Date(t.startUtc) >= now).sort(byStart(1)).slice(0, 20);
  const past = (done || []).map((t) => ({ ...t, _s: 'done' })).sort(byStart(-1)).slice(0, 5);
  const running = (live || []).map((t) => ({ ...t, _s: 'live' })).sort(byStart(1)).slice(0, 10);
  [majoList, majoPast, majoLive] = await Promise.all([future, past, running].map((a) => Promise.all(a.map((t) => loadDetail(t, uid)))));
}

function renderMajo() {
  const el = $('#mList');
  if (!majoUser) { el.innerHTML = '<p class="muted">Lade …</p>'; return; }
  const card = (t) => tcard(t, majoUser.userId);
  el.innerHTML = (majoLive.length ? `<h2 class="sep">Laufende Turniere von ${esc(majoUser.name)}</h2>` + majoLive.map(card).join('') : '')
    + `<h2 class="sep">Geplante Turniere von ${esc(majoUser.name)}</h2>`
    + (majoList.map(card).join('') || '<p class="muted">Keine geplanten Turniere gefunden.</p>')
    + '<h2 class="sep">Letzte 5 Turniere (neueste zuerst)</h2>'
    + (majoPast.map(card).join('') || '<p class="muted">Keine abgeschlossenen Turniere gefunden.</p>');
}

let again = false;
async function refresh() {
  if (document.hidden) return;
  if (busy) { again = true; return; } // laeuft schon: direkt danach noch einmal
  busy = true;
  const errs = [];
  const run = (p) => p.catch((e) => errs.push(e.message));
  await Promise.all([
    run(loadNotes()),
    run(loadMajo().then(renderMajo)),
    run(loadTournaments().then((ok) => ok !== false && renderTournaments())),
  ]);
  if (cur.modal === 'arenas' && !$('#nRules')) showArenas(cur.tid, cur.sub, cur.who, true);
  $('#status').textContent = errs.length ? '⚠ ' + errs[0] : 'Aktualisiert ' + new Date().toLocaleTimeString('de-DE');
  busy = false;
  if (again) { again = false; refresh(); }
}

// --- Spielersuche mit Vorschlaegen ---
let sugSeq = 0;
let sugTimer;
let suggestions = [];

async function fetchUsers(q) {
  const calls = [mpGet(`search?query=${encodeURIComponent(q)}&type=users`)];
  if (/^\d+$/.test(q)) calls.push(mpGet('users/' + q).catch(() => null));
  return (await Promise.all(calls)).flat().filter((u) => u && u.userId != null);
}

function showSuggestions(list, msg) {
  const ul = $('#suggest');
  suggestions = list;
  ul.innerHTML = list.map((u) => `<li data-uid="${esc(u.userId)}">${esc(u.name)}${u.ifpaId ? ` <span class="muted">IFPA ${esc(u.ifpaId)}</span>` : ''}</li>`).join('')
    || (msg ? `<li class="muted">${esc(msg)}</li>` : '');
  ul.hidden = !ul.innerHTML;
}

function onType() {
  clearTimeout(sugTimer);
  const q = $('#playerName').value.trim();
  if (!q) { showSuggestions([]); return; }
  sugTimer = setTimeout(async () => {
    const seq = ++sugSeq;
    try {
      const users = window.MPU.matchUsers(await fetchUsers(q), q, 5);
      if (seq === sugSeq) showSuggestions(users, 'Kein Spieler gefunden');
    } catch (e) {
      if (seq === sugSeq) showSuggestions([], e.message);
    }
  }, 200);
}

function selectUser(u) {
  selected = { userId: u.userId, name: u.name };
  localStorage.setItem('playerSel', JSON.stringify(selected));
  detailCache.clear();
  completedLimit = 10;
  $('#playerName').value = u.name;
  showSuggestions([]);
  tournaments = [];
  $('#tList').innerHTML = '<p class="muted">Lade Turniere …</p>';
  refresh();
}

document.addEventListener('click', (e) => {
  const sug = e.target.closest('#suggest li[data-uid]');
  if (sug) return selectUser(suggestions.find((u) => String(u.userId) === sug.dataset.uid));
  if (!e.target.closest('.ac')) showSuggestions([]);
  if (e.target.id === 'more') { completedLimit += 10; return refresh(); }
  if (e.target.closest('[data-back]')) return history.back();
  const ed = e.target.closest('[data-edit]');
  if (ed) { const el = $('#notes'); el.innerHTML = notesHtml(el.dataset.name, true); return; }
  if (e.target.closest('[data-cancel]')) { const el = $('#notes'); el.innerHTML = notesHtml(el.dataset.name); return; }
  if (e.target.closest('[data-save]')) return saveNote($('#notes').dataset.name);
  const sub = e.target.closest('[data-sub]');
  if (sub) { cur = { ...cur, sub: sub.dataset.sub }; history.replaceState(cur, ''); return showArenas(cur.tid, cur.sub, cur.who); }
  const tc = e.target.closest('[data-t]');
  if (tc) return nav({ modal: 'arenas', tid: tc.dataset.t, who: tc.dataset.who, d: 1 });
  const g = e.target.closest('[data-g]');
  if (g) return nav({ modal: 'game', name: g.dataset.g, tid: cur.modal === 'arenas' ? cur.tid : null, d: cur.modal === 'arenas' ? 2 : 1 });
  const tab = e.target.closest('[data-tab]');
  if (tab && tab.dataset.tab !== cur.tab) nav({ tab: tab.dataset.tab });
});
$('#close').onclick = () => { if (cur.d) history.go(-cur.d); else applyState({ tab: cur.tab }); };
$('#search').oninput = renderGames;
$('#playerName').oninput = onType;
$('#playerForm').onsubmit = async (e) => {
  e.preventDefault();
  if (suggestions.length) return selectUser(suggestions[0]);
  const q = $('#playerName').value.trim();
  if (/^\d+$/.test(q)) {
    try { const u = await mpGet('users/' + q); if (u && u.userId) return selectUser(u); } catch { /* kein Treffer */ }
  }
  showSuggestions([], 'Kein Spieler gefunden');
};
if (selected) $('#playerName').value = selected.name;

renderGames();
renderTournaments();
applyState(cur);
refresh();
setInterval(refresh, 10000); // Auto-Refresh alle 10 s, solange die App sichtbar ist
document.addEventListener('visibilitychange', refresh);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
