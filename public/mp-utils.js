// Reine Hilfsfunktionen fuer die Matchplay-Anbindung (im Browser und in Node testbar).
(function (root) {
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

  // Filtert Spieler nach Namensteil oder IFPA-Nummer und liefert maximal `max` Vorschlaege.
  function matchUsers(users, query, max = 5) {
    const q = norm(query);
    if (!q) return [];
    const digits = /^\d+$/.test(q);
    const seen = new Set();
    const hits = [];
    for (const u of users || []) {
      if (!u || u.userId == null || seen.has(u.userId)) continue;
      const name = norm(u.name);
      const ifpa = String(u.ifpaId ?? '');
      const ok = name.includes(q) || (digits && (ifpa.startsWith(q) || String(u.userId) === q));
      if (!ok) continue;
      seen.add(u.userId);
      hits.push({ u, rank: name.startsWith(q) || (digits && ifpa.startsWith(q)) ? 0 : 1 });
    }
    return hits.sort((a, b) => a.rank - b.rank || norm(a.u.name).localeCompare(norm(b.u.name))).slice(0, max).map((h) => h.u);
  }

  // In Turnier-Spielern steht die Matchplay-Konto-ID in claimedBy (oder userId).
  const uid = (p) => (p.claimedBy ?? p.userId);

  // true, wenn der Spieler dabei ist; ohne Konto-Angaben in der Liste wird nicht gefiltert.
  function isPlayer(players, userId) {
    if (!Array.isArray(players) || !players.some((p) => uid(p) != null)) return true;
    return players.some((p) => String(uid(p)) === String(userId));
  }

  // Platzierung eines Spielers aus Standings (playerId, position) und Spielerliste des Turniers.
  function placement(standings, players, userId) {
    if (!Array.isArray(standings) || !Array.isArray(players)) return null;
    const me = players.find((p) => String(uid(p)) === String(userId));
    if (!me) return null;
    const row = standings.find((s) => String(s.playerId) === String(me.playerId));
    if (!row || row.position == null) return null;
    return { position: row.position, total: standings.length };
  }

  // Magenta: Platz 1-3; Cyan: uebrige Plaetze in den besten 10 % aller Teilnehmer.
  function placeClass(position, total) {
    if (!position || !total) return '';
    if (position <= 3) return 'p-top3';
    return position / total <= 0.1 ? 'p-top10' : '';
  }

  // Flipper-Abgleich nur exakt (Name oder Alias), damit nie Tipps eines anderen Geraets erscheinen.
  // Varianten wie Pro/Premium/LE werden ignoriert; "(Stern)" o. ae. muss zum Hersteller passen.
  const gnorm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').replace(/\bthe\b/g, '').replace(/\s+/g, ' ').trim();
  const VARIANT = /( (pro|premium|le|limited edition|se|ce|collectors edition|vault edition|remake|remastered))+$/;
  const gkey = (s) => (' ' + gnorm(s)).replace(VARIANT, '').trim();
  // Standort-Kuerzel vor dem Namen entfernen, z. B. "K06 Indianapolis 500", "S  Taxi", "S - Medusa".
  // "A ..." bleibt stehen (englischer Artikel, z. B. "A Nightmare on Elm Street").
  const cleanName = (s) => String(s || '').replace(/^(?![AI]\s)[A-Z]\d{0,3}(?:\s+-)?\s+(?=\S)/, '').trim();
  function matchGame(games, name) {
    name = cleanName(name);
    const find = (n, ok) => n && (games || []).find((g) => ok(g) && [g.name, ...(g.aliases || [])].some((a) => gkey(a) === n));
    const hit = find(gkey(name), () => true);
    if (hit) return hit;
    const m = String(name || '').match(/^(.*\S)\s*\(([^()]*)\)\s*$/);
    if (!m) return null;
    const tag = gnorm(m[2]);
    const variant = !(' ' + tag).replace(VARIANT, '').trim();
    return find(gkey(m[1]), (g) => variant || gnorm(g.maker).includes(tag)) || null;
  }


  // Schluessel eines Turnier-Spielers fuer den direkten Vergleich: Matchplay-Konto, sonst Name.
  const pkey = (p) => (uid(p) != null ? 'u:' + uid(p) : 'n:' + norm(p.name));

  // Platz je playerId in einem Spiel. resultPositions ist entweder die Reihenfolge der playerIds
  // (Sieger zuerst) oder je Spieler die Platzzahl in derselben Reihenfolge wie playerIds.
  function gamePositions(g) {
    const ids = (g && g.playerIds) || [];
    const rp = (g && g.resultPositions) || [];
    if (!ids.length || !rp.length) return null;
    const pos = new Map();
    if (rp.every((x) => ids.includes(x))) rp.forEach((id, i) => pos.set(id, i + 1));
    else if (rp.length === ids.length) ids.forEach((id, i) => rp[i] != null && pos.set(id, Number(rp[i])));
    return pos.size ? pos : null;
  }

  // Bilanz von userId gegen jeden Mitspieler aus den abgeschlossenen Spielen eines Turniers:
  // { 'u:123': [siege, niederlagen, unentschieden] }
  function h2hFromGames(games, players, userId) {
    const out = {};
    const me = (players || []).find((p) => String(uid(p)) === String(userId));
    if (!me) return out;
    const byId = new Map((players || []).map((p) => [p.playerId, p]));
    for (const g of games || []) {
      if (g.status && g.status !== 'completed') continue;
      const pos = gamePositions(g);
      if (!pos || !pos.has(me.playerId)) continue;
      for (const [pid, p] of pos) {
        const other = byId.get(pid);
        if (pid === me.playerId || !other) continue;
        const r = (out[pkey(other)] = out[pkey(other)] || [0, 0, 0]);
        const mine = pos.get(me.playerId);
        r[mine < p ? 0 : mine > p ? 1 : 2]++;
      }
    }
    return out;
  }

  // Aktuelle Runde: laufende Runde, sonst die zuletzt angelegte.
  function currentRound(rounds) {
    const rs = (rounds || []).slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    return rs.filter((r) => r.status === 'started').pop() || rs.pop() || null;
  }

  const api = { pkey, gamePositions, h2hFromGames, currentRound, matchUsers, placement, isPlayer, placeClass, matchGame, cleanName, gkey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MPU = api;
})(typeof window !== 'undefined' ? window : globalThis);
