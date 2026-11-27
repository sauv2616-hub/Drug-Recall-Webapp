/* Drug Recall — active recall + spaced repetition + games for pharmacology.
   All progress is stored on this device (localStorage), one profile per person. No accounts, no server. */
(() => {
'use strict';
const DATA = window.DRUG_DATA, DRUGS = DATA.drugs, SYS = DATA.systems, byId = {};
DRUGS.forEach(d => byId[d.id] = d);
const KEY = 'drugrecall.v1';
const FIELDS = [['cls', 'Drug class', 1], ['moa', 'How it works', 1], ['uses', 'Used for', 1], ['ae', 'Side / adverse effects', 1],
  ['b', 'Other name (brand / generic)', 0], ['ix', 'Interactions (drug / food)', 0], ['assess', 'Assess before giving', 0]];
const MIN = 60e3, HOUR = 36e5, DAY = 864e5;
const IVL = { normal: [0, 10 * MIN, DAY, 3 * DAY, 7 * DAY, 16 * DAY], cram: [0, 5 * MIN, HOUR, 6 * HOUR, DAY, 2 * DAY] };
const SUFFIX = [
  ['-olol', 'β blocker', /olol$/], ['-pril', 'ACE inhibitor', /pril$/], ['-sartan', 'Angiotensin II receptor blocker (ARB)', /sartan$/],
  ['-dipine', 'Dihydropyridine calcium channel blocker', /dipine$/], ['-statin', 'Statin (HMG-CoA reductase inhibitor)', /statin$/],
  ['-azepam / -zolam', 'Benzodiazepine', /(azepam|zolam)$/], ['-cillin', 'Penicillin', /cillin/], ['cef- / ceph-', 'Cephalosporin', /^(cef|ceph)/],
  ['-mycin / -micin (G or T)', 'Aminoglycoside (ears + kidneys)', /^(genta|tobra|ami)/], ['-thromycin', 'Macrolide (QT!)', /thromycin$/],
  ['-floxacin', 'Fluoroquinolone (tendons!)', /floxacin$/], ['-cycline', 'Tetracycline (not with milk, not < 8 y)', /cycline$/],
  ['-parin', 'Heparin family (protamine reverses)', /parin/], ['-lukast', 'Leukotriene receptor antagonist', /lukast$/],
  ['-terol', 'β2 agonist (bronchodilator)', /(terol|butamol)$/], ['-tropium / -atropium', 'Inhaled anticholinergic', /tropium$|^aclidinium/],
  ['-sone / -olone / -onide', 'Glucocorticoid (steroid)', /(sone|olone|onide)$/], ['-glitazone', 'Thiazolidinedione (TZD)', /glitazone$/],
  ['-glinide', 'Meglitinide (take with meals)', /glinide$/], ['-osin', 'α1 blocker (first dose at bedtime)', /osin$/],
  ['-stigmine', 'Cholinesterase inhibitor', /stigmine$/], ['-vaptan', 'ADH (vasopressin) antagonist', /vaptan$/],
  ['-ximab / -mab', 'Monoclonal antibody', /mab$/], ['-azole (antifungal)', 'Azole antifungal', /conazole$/]];
const LEVELS = ['Pharm Newbie', 'Pill Counter', 'Med Pass Pro', 'Receptor Ranger', 'MOA Master', 'Interaction Ace', 'Toxicity Tamer', 'Pharm Legend'];

let S = load(), ui = { tab: 'home' }, R = null, G = null, timerH = null;

// ---------- storage / profile ----------
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || { profiles: {}, current: null } } catch (e) { return { profiles: {}, current: null } } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)) } catch (e) { toast('Could not save — is private browsing on?') } }
const P = () => S.profiles[S.current];
function newProfile(name) {
  const id = 'p' + Date.now().toString(36);
  S.profiles[id] = { name: name.slice(0, 30), created: Date.now(), xp: 0, days: {}, streak: 0, lastDay: null, cards: {}, games: {}, ach: {},
    set: { systems: SYS.map(s => s.id), full: true, cram: false, size: 15, goal: 20 } };
  S.current = id; save();
}
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
const yesterday = () => { const d = new Date(Date.now() - DAY); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
function tick(n = 1) { const p = P(), t = today(); p.days[t] = (p.days[t] || 0) + n;
  if (p.lastDay !== t) { p.streak = p.lastDay === yesterday() ? p.streak + 1 : 1; p.lastDay = t; if (p.streak >= 3) award('streak3'); if (p.streak >= 7) award('streak7') } }
const level = xp => Math.floor(Math.sqrt(xp / 120)) + 1;
const lvlFloor = l => 120 * (l - 1) ** 2;
const lvlName = l => LEVELS[Math.min(LEVELS.length - 1, l - 1)];

// ---------- helpers ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a };
const sysName = id => (SYS.find(s => s.id === id) || {}).name || id;
const sysShort = id => (SYS.find(s => s.id === id) || {}).short || id;
const inScope = d => P().set.systems.includes(d.sys);
const card = id => P().cards[id];
function mastery(id) { const c = card(id); if (!c) return 0; const acc = c.ft ? c.fr / c.ft : 0; return Math.min(1, c.box / 5 * 0.7 + acc * 0.3) }
const stars = n => `<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
function toast(t) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 2200) }
function confetti() { const c = document.createElement('div'); c.className = 'confetti'; const cols = ['#5b3df5', '#ff7a59', '#16a34a', '#f5b301', '#9b5cff'];
  for (let i = 0; i < 60; i++) { const s = document.createElement('i'); s.style.left = Math.random() * 100 + '%'; s.style.background = cols[i % 5]; s.style.animationDelay = Math.random() * .4 + 's'; c.appendChild(s) }
  document.body.appendChild(c); setTimeout(() => c.remove(), 2200) }
const ACH = { first: ['First recall', 'Finish your first drug card'], master1: ['Locked in', 'Master a drug (5 ★)'], ten: ['On a roll', 'Recall 10 drugs in a day'],
  fifty: ['Grinder', '50 total recalls'], all: ['Full house', 'See every drug at least once'], streak3: ['3-day streak', 'Study 3 days in a row'], streak7: ['Week warrior', '7-day streak'],
  sprint20: ['Speed demon', 'Score 20+ in Class Sprint'], sleuth: ['Super sleuth', 'Solve Who Am I? on the first clue'], match: ['Matchmaker', 'Finish Match-Up with no misses'],
  sysmaster: ['System master', 'Every drug in a system at 3 ★ or more'] };
function award(k) { const p = P(); if (p.ach[k]) return; p.ach[k] = Date.now(); save(); setTimeout(() => { toast('🏆 ' + ACH[k][0] + ' unlocked!'); confetti() }, 300) }
function addXP(n) { const p = P(), before = level(p.xp); p.xp += Math.round(n); if (level(p.xp) > before) setTimeout(() => { toast('⬆️ Level ' + level(p.xp) + ' — ' + lvlName(level(p.xp))); confetti() }, 600) }
function totalRecalls() { return Object.values(P().cards).reduce((a, c) => a + (c.n || 0), 0) }

// ---------- spaced repetition (Leitner boxes + successive relearning) ----------
function dueList() { const now = Date.now(); return DRUGS.filter(d => inScope(d) && card(d.id) && card(d.id).due <= now).sort((a, b) => card(a.id).due - card(b.id).due).map(d => d.id) }
function newList() { return DRUGS.filter(d => inScope(d) && !card(d.id)).map(d => d.id) }
function buildRun(ids) {
  const size = P().set.size;
  let q;
  if (ids) q = ids.slice();
  else {
    const due = dueList(), fresh = shuffle(newList());
    q = due.slice(0, size);
    const room = size - q.length; q = q.concat(fresh.slice(0, Math.max(0, Math.min(room, Math.max(5, Math.round(size * .6))))));
    if (!q.length) q = DRUGS.filter(inScope).map(d => d.id).sort((a, b) => mastery(a) - mastery(b)).slice(0, size);   // review ahead: weakest first
    q = shuffle(q);   // interleave systems
  }
  R = { q, i: 0, rev: {}, open: {}, dump: '', done: [], xp: 0, combo: 0, re: {}, scored: false };
}
function grade(id, right, total) {
  const p = P(), c = p.cards[id] || (p.cards[id] = { box: 0, due: 0, n: 0, fr: 0, ft: 0, hist: [], seen: Date.now() });
  const s = right / total, prev = c.box;
  if (s >= 0.85) c.box = Math.min(5, c.box + 1); else if (s >= 0.5) c.box = Math.max(1, c.box); else c.box = 1;
  c.due = Date.now() + IVL[p.set.cram ? 'cram' : 'normal'][c.box]; c.n++; c.fr += right; c.ft += total; c.last = s; c.hist = (c.hist || []).concat(Math.round(s * 100)).slice(-6); c.at = Date.now();
  tick(); if (!p.ach.first) award('first'); if ((p.days[today()] || 0) >= 10) award('ten'); if (totalRecalls() >= 50) award('fifty');
  if (DRUGS.every(d => p.cards[d.id])) award('all');
  if (c.box === 5 && prev < 5) { award('master1'); setTimeout(() => { toast('⭐ ' + byId[id].g + ' mastered!'); confetti() }, 200) }
  for (const sy of SYS) { const ds = DRUGS.filter(d => d.sys === sy.id); if (ds.every(d => p.cards[d.id] && p.cards[d.id].box >= 3)) award('sysmaster') }
  return s;
}

// ---------- views ----------
function topBar() {
  const p = P(), l = level(p.xp), pct = (p.xp - lvlFloor(l)) / (lvlFloor(l + 1) - lvlFloor(l)) * 100;
  return `<div class="top"><button class="chip" data-a="profiles">👤 <span class="who">${esc(p.name)}</span></button><span class="grow"></span>
    <span class="pill" title="Day streak">🔥 ${p.streak || 0}</span><span class="pill" title="Level">Lv ${l}</span></div>
    <div class="bar" style="height:6px;margin-bottom:14px" title="${p.xp} XP"><i style="width:${pct}%"></i></div>`;
}
function sysChips() { const on = P().set.systems; return `<div class="row wrap" style="gap:6px">${SYS.map(s => `<button class="chip ${on.includes(s.id) ? 'on' : ''}" data-a="sys" data-v="${s.id}">${esc(s.short)}</button>`).join('')}</div>` }
function ring(v, max) { const r = 26, c = 2 * Math.PI * r, f = Math.min(1, v / max); return `<svg class="ring" viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--line)" stroke-width="7"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--accent2)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor">${v}</text></svg>` }

function vWelcome() {
  const ps = Object.entries(S.profiles);
  return `<div class="card hero" style="margin-top:20px"><div style="font-size:40px">💊</div><h1>Drug Recall</h1><div class="muted">Learn every drug from your pharm slides with active recall, spaced repetition and quick games. Your progress stays on this phone.</div></div>
  ${ps.length ? `<h2>Who's studying?</h2><div class="card list">${ps.map(([id, p]) => `<div class="li" data-a="pick" data-v="${id}"><span style="font-size:22px">👤</span><div class="grow"><b>${esc(p.name)}</b><div class="tiny muted">Level ${level(p.xp)} · ${Object.keys(p.cards).length} drugs started</div></div><span class="muted">›</span></div>`).join('')}</div>` : ''}
  <h2>${ps.length ? 'Add someone' : 'Start'}</h2><div class="card"><form data-f="newp"><input type="text" name="n" maxlength="30" placeholder="Your first name" autocomplete="off" required>
  <button class="btn primary block" style="margin-top:10px">Start studying</button></form><div class="tiny muted" style="margin-top:8px">Sharing a phone? Each person adds their own name — progress is kept separately.</div></div>`;
}

function vHome() {
  const p = P(), due = dueList().length, fresh = newList().length, t = p.days[today()] || 0;
  const scope = DRUGS.filter(inScope), mast = scope.filter(d => (card(d.id) || {}).box === 5).length;
  return topBar() + `<div class="card hero"><div class="row"><div class="grow"><div class="muted small">Today's goal</div><h1 style="margin:2px 0">${t >= p.set.goal ? 'Goal smashed 🎉' : `${p.set.goal - t} recalls to go`}</h1>
    <div class="muted small">${due} due · ${fresh} new · ${mast}/${scope.length} mastered</div></div><div style="color:#fff">${ring(t, p.set.goal)}</div></div>
    <button class="btn block" style="margin-top:14px;background:#fff;color:#3b1fd6;border:none;font-size:17px" data-a="run">▶ Start a Recall Run</button></div>
  <h2>Systems in play</h2>${sysChips()}
  <h2>Games</h2><div class="tiles">
    <div class="tile" data-a="game" data-v="who"><div class="ic">🕵️</div><b>Who Am I?</b><span>Clues appear one by one — name the drug. Fewer clues, more points.</span></div>
    <div class="tile" data-a="game" data-v="sprint"><div class="ic">⚡</div><b>Class Sprint</b><span>60 seconds. Name each drug's class. Build combos.</span></div>
    <div class="tile" data-a="game" data-v="match"><div class="ic">🧩</div><b>Match-Up</b><span>Pair 6 drugs with their class. Beat your time.</span></div>
    <div class="tile" data-a="game" data-v="suffix"><div class="ic">🔤</div><b>Suffix Lab</b><span>Drug endings → class. Decode names you've never seen.</span></div></div>
  <h2>Why this works</h2><div class="card small" data-a="tab" data-v="science" style="cursor:pointer">Recall before you look · spaced reviews · mixed systems · explain the why. <a href="#">See the science →</a></div>`;
}

function vRun() {
  if (!R) buildRun();
  const p = P();
  if (R.i >= R.q.length) return vRunDone();
  const id = R.q[R.i], d = byId[id], c = card(id), fs = FIELDS.filter(f => p.set.full || f[2]);
  const rated = fs.filter(f => R.rev[f[0]] !== undefined).length, allRated = rated === fs.length;
  const right = fs.filter(f => R.rev[f[0]] === 1).length;
  const body = fs.map(([k, lab]) => { const o = R.open[k], r = R.rev[k];
    return `<div class="field ${o ? '' : 'hid'} ${r === 1 ? 'got' : r === 0 ? 'miss' : ''}"><div class="row"><div class="grow lab">${lab}</div>${!o ? `<button class="btn" style="min-height:36px;padding:6px 12px" data-a="open" data-v="${k}">Reveal</button>` : r === 1 ? '<span class="badge" style="background:var(--greenbg);color:var(--green)">✓ knew it</span>' : r === 0 ? '<span class="badge" style="background:var(--redbg);color:var(--red)">✗ missed</span>' : ''}</div>
      <div class="ans">${esc(d[k])}</div>${o && r === undefined ? `<div class="rate"><button class="btn bad" data-a="rate" data-v="${k}|0">✗ Missed</button><button class="btn good" data-a="rate" data-v="${k}|1">✓ Knew it</button></div>` : ''}</div>` }).join('');
  return `<div class="row" style="margin-bottom:8px"><button class="btn ghost" data-a="tab" data-v="home">✕</button><div class="grow"><div class="bar"><i style="width:${R.i / R.q.length * 100}%"></i></div></div><span class="pill">${R.i + 1}/${R.q.length}</span>${R.combo > 1 ? `<span class="pill">🔥×${R.combo}</span>` : ''}</div>
  <div class="card"><div class="row"><span class="badge">${esc(sysShort(d.sys))}</span>${c ? stars(c.box) : '<span class="badge" style="background:var(--amberbg);color:var(--amber)">NEW</span>'}${R.re[id] ? '<span class="badge" style="background:var(--redbg);color:var(--red)">relearn</span>' : ''}</div>
    <div class="drug">${esc(d.g)}</div>
    <div class="small muted">${R.scored ? '' : 'Say each answer out loud (or type it below) <b>before</b> you reveal. Then be honest: ✓ only if you had it.'}</div>
    ${R.scored ? '' : `<textarea placeholder="Optional brain dump — type everything you remember first" data-in="dump">${esc(R.dump)}</textarea>`}
    ${!R.scored && rated === 0 ? `<button class="btn block" style="margin-top:8px" data-a="openall">Reveal all (rate each one)</button>` : ''}
  </div>${body}
  ${allRated && !R.scored ? `<button class="btn primary block" style="margin-top:12px" data-a="score">See result</button>` : ''}
  ${R.scored ? `<div class="card pop" style="margin-top:12px"><div class="row"><div class="grow"><b style="font-size:20px">${right}/${fs.length}</b> <span class="muted small">${right === fs.length ? 'Perfect!' : right / fs.length >= .5 ? 'Getting there' : "It'll come back again soon"}</span></div><span class="pill">+${R.lastXP} XP</span></div>
    ${R.dump ? `<div class="small" style="margin-top:8px"><span class="muted">You wrote:</span> ${esc(R.dump)}</div>` : ''}
    <div class="tip">💡 ${esc(d.tip)}</div><div class="tiny muted" style="margin-top:8px">Next review: ${nextTxt(card(id))}${R.re[id] && right / fs.length < .5 ? ' — and once more later in this run' : ''}</div>
    <button class="btn primary block" style="margin-top:12px" data-a="next">Next drug →</button></div>` : ''}`;
}
function nextTxt(c) { const ms = c.due - Date.now(); if (ms < HOUR) return Math.max(1, Math.round(ms / MIN)) + ' min'; if (ms < DAY) return Math.round(ms / HOUR) + ' h'; return Math.round(ms / DAY) + ' day' + (Math.round(ms / DAY) > 1 ? 's' : '') }
function vRunDone() {
  const n = R.done.length, perfect = R.done.filter(x => x.s === 1).length, avg = n ? Math.round(R.done.reduce((a, x) => a + x.s, 0) / n * 100) : 0;
  const weak = [...new Set(R.done.filter(x => x.s < .85).map(x => x.id))];
  return topBar() + `<div class="card hero pop center"><div style="font-size:44px">🎉</div><h1>Run complete</h1><div class="muted">${n} recalls · ${avg}% of fields known · ${perfect} perfect cards · +${R.xp} XP</div></div>
  ${weak.length ? `<h2>Still shaky (${weak.length})</h2><div class="card list">${weak.map(id => `<div class="li" data-a="drug" data-v="${id}"><div class="grow"><b>${esc(byId[id].g)}</b><div class="tiny muted">${esc(byId[id].cls)}</div></div>${stars(card(id).box)}</div>`).join('')}</div>
  <button class="btn block" style="margin-top:10px" data-a="drill" data-v="${weak.join(',')}">Re-run just these</button>` : ''}
  <button class="btn primary block" style="margin-top:10px" data-a="run">Another run</button><button class="btn block ghost" style="margin-top:6px" data-a="tab" data-v="home">Home</button>
  <div class="tiny muted center" style="margin-top:10px">Spacing tip: stop here and come back later — what you forget a little and then recall sticks best.</div>`;
}

// ---------- games ----------
function pool() { return DRUGS.filter(inScope) }
function pickWeighted(n) { const ds = pool().map(d => ({ d, w: 1.3 - mastery(d.id) + Math.random() * .6 })).sort((a, b) => b.w - a.w); return ds.slice(0, n).map(x => x.d) }
function classOpts(d) { const others = shuffle(DRUGS.filter(x => x.fam !== d.fam && x.cls !== d.cls)); const o = [d.cls]; for (const x of others) { if (o.length >= 4) break; if (!o.includes(x.cls)) o.push(x.cls) } return shuffle(o) }
function norm(s) { return s.toLowerCase().replace(/insulin\s+/g, '').replace(/[^a-z0-9]/g, '') }
function isMatch(guess, d) { const g = norm(guess); if (!g) return false; const names = [d.g, ...d.b.split(/[\/(),]| with /)].map(norm).filter(x => x.length > 2); return names.some(n => n === g) || (g.length >= 5 && norm(d.g).startsWith(g)) }
const CLUES = [['cls', 'Class'], ['moa', 'How it works'], ['uses', 'Used for'], ['ae', 'Watch for'], ['first', 'First letter']];
function vGame() {
  if (G.type === 'who') return vWho(); if (G.type === 'sprint') return vSprint(); if (G.type === 'match') return vMatch(); return vSuffix();
}
function startGame(t) {
  clearInterval(timerH); timerH = null;
  if (t === 'who') G = { type: t, rounds: pickWeighted(8), i: 0, clue: 1, pts: 0, solved: null, wrong: 0 };
  if (t === 'sprint') G = { type: t, end: 0, score: 0, combo: 0, best: 0, cur: null, opts: null, fb: null, over: false, started: false };
  if (t === 'match') { const ds = []; for (const d of shuffle(pool().slice())) { if (ds.length >= 6) break; if (!ds.some(x => x.fam === d.fam || x.cls === d.cls)) ds.push(d) }
    G = { type: t, ds, left: shuffle(ds.map(d => d.id)), right: shuffle(ds.map(d => d.id)), selL: null, done: [], miss: 0, start: Date.now(), bad: null } }
  if (t === 'suffix') G = { type: t, list: shuffle(SUFFIX.map((s, i) => i)), i: 0, open: false, right: 0 };
  ui.tab = 'game'; render();
}
function vWho() {
  if (G.i >= G.rounds.length) { const best = (P().games.who || 0); if (G.pts > best) { P().games.who = G.pts; save() }
    return `<div class="card hero pop center"><div style="font-size:44px">🕵️</div><h1>${G.pts} points</h1><div class="muted">Best: ${Math.max(best, G.pts)}</div></div><button class="btn primary block" style="margin-top:12px" data-a="game" data-v="who">Play again</button><button class="btn block ghost" data-a="tab" data-v="home">Home</button>` }
  const d = G.rounds[G.i], pts = [100, 75, 50, 30, 15][G.clue - 1];
  const clues = CLUES.slice(0, G.solved ? 5 : G.clue).map(([k, l]) => `<div class="field"><div class="lab">${l}</div><div class="ans">${esc(k === 'first' ? d.g[0].toUpperCase() + '… (' + d.g.length + ' letters)' : d[k])}</div></div>`).join('');
  return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">✕</button><div class="grow"><b>Who Am I?</b> <span class="muted small">Round ${G.i + 1}/${G.rounds.length}</span></div><span class="pill">${G.pts} pts</span></div>
  ${clues}
  ${G.solved ? `<div class="card pop" style="margin-top:10px"><b style="font-size:22px">${G.solved === 'yes' ? '✅' : '👀'} ${esc(d.g)}</b> <span class="muted">(${esc(d.b)})</span><div class="tip">💡 ${esc(d.tip)}</div><button class="btn primary block" style="margin-top:10px" data-a="whonext">Next →</button></div>`
    : `<form data-f="who" class="card" style="margin-top:10px"><div class="small muted">Worth <b>${pts}</b> points now</div><input type="text" name="g" list="dl" placeholder="Type the drug name" autocomplete="off" autocapitalize="off" style="margin-top:6px">
    <datalist id="dl">${pool().map(x => `<option value="${esc(x.g)}">`).join('')}</datalist>
    <div class="row" style="margin-top:8px"><button class="btn primary grow">Guess</button>${G.clue < 5 ? '<button type="button" class="btn" data-a="clue">Next clue</button>' : ''}<button type="button" class="btn ghost" data-a="giveup">Show me</button></div></form>`}`;
}
function sprintNext() { const ds = pool(); G.cur = ds[Math.floor(Math.random() * ds.length)]; G.opts = classOpts(G.cur); G.fb = null }
function vSprint() {
  const best = P().games.sprint || 0;
  if (!G.started) return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">✕</button><b class="grow">Class Sprint</b></div><div class="card hero center"><div style="font-size:44px">⚡</div><h1>60 seconds</h1><div class="muted">Read the drug, tap its class. Streaks multiply your points. Best: ${best}</div><button class="btn block" style="margin-top:12px;background:#fff;color:#3b1fd6;border:none" data-a="sprintgo">Go!</button></div>`;
  if (G.over) { if (G.score > best) { P().games.sprint = G.score; save() } if (G.score >= 20) award('sprint20');
    return `<div class="card hero pop center"><div style="font-size:44px">⚡</div><h1>${G.score} points</h1><div class="muted">${G.right} right · ${G.wrongs} wrong · best ${Math.max(best, G.score)}</div></div>
    ${G.missed.length ? `<h2>Review these</h2><div class="card list">${G.missed.map(d => `<div class="li" data-a="drug" data-v="${d.id}"><div class="grow"><b>${esc(d.g)}</b><div class="tiny muted">${esc(d.cls)}</div></div></div>`).join('')}</div>` : ''}
    <button class="btn primary block" style="margin-top:12px" data-a="game" data-v="sprint">Again</button><button class="btn block ghost" data-a="tab" data-v="home">Home</button>` }
  const left = Math.max(0, Math.ceil((G.end - Date.now()) / 1000));
  return `<div class="row"><span class="timer" id="t">${left}</span><span class="grow"></span><span class="pill">${G.score} pts</span>${G.combo > 1 ? `<span class="pill">🔥×${Math.min(G.combo, 5)}</span>` : ''}</div>
  <div class="card center"><span class="badge">${esc(sysShort(G.cur.sys))}</span><div class="drug">${esc(G.cur.g)}</div></div>
  ${G.opts.map((o, i) => `<button class="opt ${G.fb ? (o === G.cur.cls ? 'right' : G.fb.pick === i ? 'wrong' : '') : ''}" data-a="sp" data-v="${i}">${esc(o)}</button>`).join('')}`;
}
function vMatch() {
  const done = G.done.length === G.ds.length;
  if (done) { const secs = Math.round((Date.now() - G.start) / 1000); G.secs = G.secs || secs; const best = P().games.match; if (!best || G.secs < best) { P().games.match = G.secs; save() } if (!G.miss) award('match');
    return `<div class="card hero pop center"><div style="font-size:44px">🧩</div><h1>${G.secs}s · ${G.miss} misses</h1><div class="muted">Best time ${Math.min(best || G.secs, G.secs)}s</div></div>
    <div class="card list" style="margin-top:10px">${G.ds.map(d => `<div class="li" data-a="drug" data-v="${d.id}"><div class="grow"><b>${esc(d.g)}</b><div class="tiny muted">${esc(d.cls)}</div></div></div>`).join('')}</div>
    <button class="btn primary block" style="margin-top:12px" data-a="game" data-v="match">New board</button><button class="btn block ghost" data-a="tab" data-v="home">Home</button>` }
  return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">✕</button><b class="grow">Match-Up</b><span class="pill">${G.done.length}/6</span><span class="pill">✗ ${G.miss}</span></div>
  <div class="small muted" style="margin:6px 0 10px">Tap a drug, then its class.</div>
  <div class="grid6"><div>${G.left.map(id => `<button class="mt ${G.done.includes(id) ? 'done' : ''} ${G.selL === id ? 'sel' : ''}" style="width:100%;margin-bottom:8px" data-a="mL" data-v="${id}"><b>${esc(byId[id].g)}</b></button>`).join('')}</div>
  <div>${G.right.map(id => `<button class="mt ${G.done.includes(id) ? 'done' : ''} ${G.bad === id ? 'no' : ''}" style="width:100%;margin-bottom:8px" data-a="mR" data-v="${id}">${esc(byId[id].cls)}</button>`).join('')}</div></div>`;
}
function vSuffix() {
  if (G.i >= G.list.length) return `<div class="card hero pop center"><div style="font-size:44px">🔤</div><h1>${G.right}/${G.list.length}</h1><div class="muted">Endings decoded</div></div><button class="btn primary block" style="margin-top:12px" data-a="game" data-v="suffix">Again</button><button class="btn block ghost" data-a="tab" data-v="home">Home</button>`;
  const [stem, cls, rx] = SUFFIX[G.list[G.i]], ex = DRUGS.filter(d => rx.test(d.g)).map(d => d.g);
  return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">✕</button><b class="grow">Suffix Lab</b><span class="pill">${G.i + 1}/${G.list.length}</span></div>
  <div class="card center"><div class="small muted">What class does this ending mean?</div><div class="drug"><span class="kbd" style="font-size:30px">${esc(stem)}</span></div></div>
  ${G.open ? `<div class="card pop" style="margin-top:10px"><b style="font-size:18px">${esc(cls)}</b>${ex.length ? `<div class="small muted" style="margin-top:6px">From your slides: ${ex.map(esc).join(', ')}</div>` : ''}
    <div class="rate"><button class="btn bad" data-a="sfx" data-v="0">✗ Didn't know</button><button class="btn good" data-a="sfx" data-v="1">✓ Knew it</button></div></div>` : `<button class="btn primary block" style="margin-top:10px" data-a="sfxopen">Say it, then reveal</button>`}`;
}

// ---------- progress ----------
function sysStats(sid) { const ds = DRUGS.filter(d => d.sys === sid), m = ds.reduce((a, d) => a + mastery(d.id), 0) / ds.length;
  let fr = 0, ft = 0, seen = 0, mast = 0; ds.forEach(d => { const c = card(d.id); if (c) { fr += c.fr; ft += c.ft; seen++; if (c.box === 5) mast++ } });
  return { sid, n: ds.length, m, acc: ft ? fr / ft : null, seen, mast } }
function vProgress() {
  const p = P(), all = DRUGS.map(d => d.id), seen = all.filter(id => card(id)), mast = seen.filter(id => card(id).box === 5);
  let fr = 0, ft = 0; seen.forEach(id => { fr += card(id).fr; ft += card(id).ft });
  const ss = SYS.map(s => sysStats(s.id)).sort((a, b) => b.m - a.m);
  const f = ui.pf || 'all', q = (ui.pq || '').toLowerCase();
  const rows = DRUGS.filter(d => (f === 'all' || d.sys === f) && (!q || d.g.toLowerCase().includes(q) || d.cls.toLowerCase().includes(q))).map(d => ({ d, m: mastery(d.id), c: card(d.id) }))
    .sort((a, b) => b.m - a.m || (b.c ? 1 : 0) - (a.c ? 1 : 0) || a.d.g.localeCompare(b.d.g));
  const weakest = DRUGS.filter(d => card(d.id)).sort((a, b) => mastery(a.id) - mastery(b.id)).slice(0, 10).map(d => d.id);
  const col = m => m >= .8 ? 'var(--green)' : m >= .45 ? 'var(--amber)' : 'var(--red)';
  return topBar() + `<h1>Your progress</h1>
  <div class="stats" style="margin-top:10px"><div class="stat"><b>${mast.length}</b><span>mastered ★5</span></div><div class="stat"><b>${seen.length - mast.length}</b><span>learning</span></div><div class="stat"><b>${all.length - seen.length}</b><span>not started</span></div>
  <div class="stat"><b>${ft ? Math.round(fr / ft * 100) + '%' : '—'}</b><span>recall accuracy</span></div><div class="stat"><b>${p.xp}</b><span>XP · ${esc(lvlName(level(p.xp)))}</span></div><div class="stat"><b>${totalRecalls()}</b><span>total recalls</span></div></div>
  <h2>Systems · best known → least known</h2><div class="card list">${ss.map((s, i) => `<div class="li" data-a="pf" data-v="${s.sid}"><span class="rank">${i + 1}</span><div class="grow"><div class="row"><b class="grow">${esc(sysName(s.sid))}</b><b style="color:${col(s.m)}">${Math.round(s.m * 100)}%</b></div>
    <div class="bar" style="margin-top:6px"><i style="width:${s.m * 100}%;background:${col(s.m)}"></i></div><div class="tiny muted" style="margin-top:4px">${s.mast}/${s.n} mastered · ${s.seen}/${s.n} started${s.acc != null ? ' · accuracy ' + Math.round(s.acc * 100) + '%' : ''}</div></div></div>`).join('')}</div>
  ${weakest.length ? `<button class="btn primary block" style="margin-top:10px" data-a="drill" data-v="${weakest.join(',')}">Drill my ${weakest.length} weakest drugs</button>` : ''}
  <h2>Drugs · best known → least known</h2>
  <div class="row wrap" style="gap:6px"><button class="chip ${f === 'all' ? 'on' : ''}" data-a="pf" data-v="all">All</button>${SYS.map(s => `<button class="chip ${f === s.id ? 'on' : ''}" data-a="pf" data-v="${s.id}">${esc(s.short)}</button>`).join('')}</div>
  <input type="search" placeholder="Search drug or class" data-in="pq" value="${esc(ui.pq || '')}" style="margin-top:8px">
  <div class="card list" style="margin-top:8px">${rows.map((r, i) => `<div class="li" data-a="drug" data-v="${r.d.id}"><span class="rank">${i + 1}</span><div class="grow"><b>${esc(r.d.g)}</b><div class="tiny muted">${esc(r.d.cls)}</div></div>
    <div style="text-align:right">${r.c ? stars(r.c.box) : '<span class="tiny muted">new</span>'}${r.c ? `<div class="tiny muted">${Math.round(r.c.fr / r.c.ft * 100)}% · ${r.c.n}×</div>` : ''}</div></div>`).join('') || '<div class="muted small">No match.</div>'}</div>
  <h2>Achievements</h2><div class="tiles">${Object.entries(ACH).map(([k, [t, dsc]]) => `<div class="tile" style="min-height:auto;opacity:${p.ach[k] ? 1 : .45}"><div class="ic">${p.ach[k] ? '🏆' : '🔒'}</div><b>${t}</b><span>${dsc}</span></div>`).join('')}</div>`;
}
function vLibrary() {
  const f = ui.lf || SYS[0].id, q = (ui.lq || '').toLowerCase();
  const ds = DRUGS.filter(d => (q ? true : d.sys === f) && (!q || d.g.toLowerCase().includes(q) || d.cls.toLowerCase().includes(q) || d.b.toLowerCase().includes(q)));
  return topBar() + `<h1>Drug library</h1><div class="small muted">Read a card when you're learning something new — then go recall it. Recall, not rereading, is what makes it stick.</div>
  <input type="search" placeholder="Search all drugs, brands, classes" data-in="lq" value="${esc(ui.lq || '')}" style="margin-top:10px">
  ${q ? '' : `<div class="row wrap" style="gap:6px;margin-top:8px">${SYS.map(s => `<button class="chip ${f === s.id ? 'on' : ''}" data-a="lf" data-v="${s.id}">${esc(s.short)} <span class="muted">${DRUGS.filter(d => d.sys === s.id).length}</span></button>`).join('')}</div>`}
  <div class="card list" style="margin-top:10px">${ds.map(d => `<div class="li" data-a="drug" data-v="${d.id}"><div class="grow"><b>${esc(d.g)}</b> <span class="tiny muted">${esc(d.b)}</span><div class="tiny muted">${esc(d.cls)}</div></div>${card(d.id) ? stars(card(d.id).box) : ''}</div>`).join('')}</div>`;
}
function vDrug(id) {
  const d = byId[id], c = card(id);
  return `<div class="row"><button class="btn ghost" data-a="back">‹ Back</button></div><div class="card"><span class="badge">${esc(sysName(d.sys))}</span><div class="drug">${esc(d.g)}</div><div class="muted">${esc(d.b)}</div>
   ${c ? `<div class="small" style="margin-top:6px">${stars(c.box)} · ${Math.round(c.fr / c.ft * 100)}% recalled · ${c.n} reviews · next ${c.due <= Date.now() ? 'now' : 'in ' + nextTxt(c)}</div>` : ''}</div>
  ${FIELDS.map(([k, l]) => `<div class="field"><div class="lab">${l}</div><div class="ans">${esc(d[k])}</div></div>`).join('')}<div class="tip">💡 ${esc(d.tip)}</div>
  <button class="btn primary block" style="margin-top:12px" data-a="drill" data-v="${id}">Recall this one now</button>`;
}
function vScience() {
  return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">‹ Home</button></div><h1>Why it works</h1>
  <div class="card small"><p><b>1. Retrieval practice.</b> Pulling an answer out of memory strengthens it far more than rereading. That's why every card makes you recall first and reveal second (Roediger &amp; Karpicke, 2006; Dunlosky et al., 2013 rated practice testing "high utility").</p>
  <p><b>2. Spaced repetition.</b> Each drug moves up a box (★) when you know it and comes back later — minutes, then days. Missed drugs come back sooner. Spacing is the other "high utility" technique (Dunlosky et al., 2013). Exam in a few days? Turn on <i>Cram spacing</i> in your profile.</p>
  <p><b>3. Successive relearning.</b> A drug you miss is relearned in the same run, then recalled again in later sessions — getting it right several times spaced out is what produces durable memory (Rawson &amp; Dunlosky).</p>
  <p><b>4. Interleaving.</b> Runs and games mix systems instead of blocking one class at a time, so you learn to tell look-alike drugs apart (Kornell &amp; Bjork, 2008).</p>
  <p><b>5. Generation and elaboration.</b> Typing your own brain dump, guessing the drug from clues, and the "why" in each tip (mechanism → effect → side effect) build understanding, not just recognition.</p>
  <p><b>6. Honest self-assessment.</b> Rating ✓/✗ after seeing the answer trains you to know what you know — use it strictly.</p></div>
  <div class="card small"><b>How to use it before a test:</b> 2–3 short runs a day, spread out; play a game between runs; finish each day with "Drill my weakest". Sleep in between — it consolidates memory.</div>
  <div class="tiny muted" style="margin-top:12px">Study aid written from course pharmacology slides and standard references. Always confirm doses and clinical decisions with your instructor, a current drug guide and agency policy.</div>`;
}
function vProfiles() {
  const p = P();
  return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">‹ Home</button></div><h1>${esc(p.name)}</h1>
  <h2>Settings</h2><div class="card">
   <label class="row" style="justify-content:space-between"><span><b>Full cards (7 parts)</b><div class="tiny muted">Off = core 4: class, how it works, uses, side effects</div></span><input type="checkbox" data-a="set" data-v="full" ${p.set.full ? 'checked' : ''}></label>
   <label class="row" style="justify-content:space-between;margin-top:12px"><span><b>Cram spacing</b><div class="tiny muted">Exam within a few days: reviews come back in hours, not days</div></span><input type="checkbox" data-a="set" data-v="cram" ${p.set.cram ? 'checked' : ''}></label>
   <div style="margin-top:12px"><b>Cards per run</b><div class="row" style="gap:6px;margin-top:6px">${[10, 15, 25].map(n => `<button class="chip ${p.set.size === n ? 'on' : ''}" data-a="size" data-v="${n}">${n}</button>`).join('')}</div></div>
   <div style="margin-top:12px"><b>Daily goal</b><div class="row" style="gap:6px;margin-top:6px">${[10, 20, 40].map(n => `<button class="chip ${p.set.goal === n ? 'on' : ''}" data-a="goal" data-v="${n}">${n} recalls</button>`).join('')}</div></div></div>
  <h2>Switch person</h2><div class="card list">${Object.entries(S.profiles).map(([id, x]) => `<div class="li" data-a="pick" data-v="${id}"><span>👤</span><div class="grow"><b>${esc(x.name)}</b>${id === S.current ? ' <span class="badge">you</span>' : ''}</div><span class="muted">›</span></div>`).join('')}
   <div class="li" data-a="addp"><span>➕</span><div class="grow"><b>Add a person</b></div></div></div>
  <h2>Move to another phone</h2><div class="card small">Copy your backup code and paste it on the other device (Profile → Import).<div class="row" style="margin-top:8px"><button class="btn grow" data-a="export">Copy backup code</button><button class="btn grow" data-a="import">Import a code</button></div></div>
  <h2>Danger zone</h2><div class="card"><button class="btn block" data-a="reset">Reset ${esc(p.name)}'s progress</button><button class="btn block" style="margin-top:8px" data-a="delp">Delete this person</button></div>`;
}

// ---------- render / nav ----------
function render() {
  const app = document.getElementById('app'), nav = document.getElementById('nav');
  if (!P()) { app.innerHTML = vWelcome(); nav.style.display = 'none'; return }
  nav.style.display = (ui.tab === 'run' || ui.tab === 'game') ? 'none' : 'flex';
  nav.innerHTML = [['home', '🏠', 'Home'], ['run', '🧠', 'Recall'], ['progress', '📊', 'Progress'], ['library', '📚', 'Library']].map(([t, i, l]) => `<button class="${ui.tab === t ? 'on' : ''}" data-a="tab" data-v="${t}"><span class="ic">${i}</span>${l}</button>`).join('');
  const v = { home: vHome, run: vRun, progress: vProgress, library: vLibrary, science: vScience, profiles: vProfiles, game: vGame, drug: () => vDrug(ui.drug) }[ui.tab] || vHome;
  app.innerHTML = v();
  if (ui.tab === 'game' && G && G.type === 'sprint' && G.started && !G.over && !timerH) timerH = setInterval(() => { const t = document.getElementById('t'); const left = Math.ceil((G.end - Date.now()) / 1000);
    if (left <= 0) { clearInterval(timerH); timerH = null; G.over = true; save(); render() } else if (t) t.textContent = left }, 250);
}
function go(tab) { if (tab !== 'game') { clearInterval(timerH); timerH = null } ui.prev = ui.tab; ui.tab = tab; render(); window.scrollTo(0, 0) }

document.addEventListener('submit', e => {
  const f = e.target.dataset.f; if (!f) return; e.preventDefault();
  if (f === 'newp') { const n = e.target.n.value.trim(); if (!n) return; newProfile(n); ui.tab = 'home'; render() }
  if (f === 'who') { const g = e.target.g.value; const d = G.rounds[G.i];
    if (isMatch(g, d)) { const pts = [100, 75, 50, 30, 15][G.clue - 1]; G.pts += pts; addXP(pts / 5); if (G.clue === 1) award('sleuth'); G.solved = 'yes'; tick(0); save(); render() }
    else { toast('Not quite — next clue'); if (G.clue < 5) G.clue++; else { G.solved = 'no' } render() } }
});
document.addEventListener('input', e => { const k = e.target.dataset.in; if (!k) return;
  if (k === 'dump' && R) R.dump = e.target.value;
  if (k === 'pq' || k === 'lq') { ui[k] = e.target.value; const pos = e.target.selectionStart; render(); const el = document.querySelector(`[data-in="${k}"]`); if (el) { el.focus(); el.setSelectionRange(pos, pos) } } });
document.addEventListener('change', e => { const t = e.target; if (t.dataset.a === 'set') { P().set[t.dataset.v] = t.checked; save(); toast(t.dataset.v === 'cram' ? (t.checked ? 'Cram spacing on' : 'Normal spacing') : 'Saved') } });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.tagName === 'INPUT') return; const a = el.dataset.a, v = el.dataset.v;
  if (el.tagName === 'A' || el.closest('a')) e.preventDefault();
  const p = P();
  switch (a) {
    case 'tab': if (v === 'run') { buildRun() } go(v); break;
    case 'run': buildRun(); go('run'); break;
    case 'drill': buildRun(v.split(',')); go('run'); break;
    case 'sys': { const s = p.set.systems; const i = s.indexOf(v); if (i >= 0) { if (s.length > 1) s.splice(i, 1); else toast('Keep at least one system') } else s.push(v); save(); render(); break }
    case 'open': R.open[v] = true; render(); break;
    case 'openall': FIELDS.forEach(f => R.open[f[0]] = true); render(); break;
    case 'rate': { const [k, r] = v.split('|'); R.rev[k] = +r; render(); break }
    case 'score': { const id = R.q[R.i], fs = FIELDS.filter(f => p.set.full || f[2]), right = fs.filter(f => R.rev[f[0]] === 1).length;
      const s = grade(id, right, fs.length); R.combo = s === 1 ? R.combo + 1 : 0; const xp = (right * 10 + (s === 1 ? 15 : 0)) * (1 + .25 * Math.min(4, Math.max(0, R.combo - 1)));
      addXP(xp); R.xp += Math.round(xp); R.lastXP = Math.round(xp); R.done.push({ id, s }); R.scored = true;
      if (s < .5 && (R.re[id] || 0) < 2) { R.re[id] = (R.re[id] || 0) + 1; R.q.splice(Math.min(R.q.length, R.i + 4), 0, id) }
      save(); render(); break }
    case 'next': R.i++; R.rev = {}; R.open = {}; R.dump = ''; R.scored = false; render(); window.scrollTo(0, 0); break;
    case 'game': startGame(v); window.scrollTo(0, 0); break;
    case 'clue': G.clue = Math.min(5, G.clue + 1); render(); break;
    case 'giveup': G.solved = 'no'; render(); break;
    case 'whonext': G.i++; G.clue = 1; G.solved = null; render(); window.scrollTo(0, 0); break;
    case 'sprintgo': G.started = true; G.end = Date.now() + 60e3; G.right = 0; G.wrongs = 0; G.missed = []; sprintNext(); render(); break;
    case 'sp': { if (G.fb || G.over) return; const i = +v, ok = G.opts[i] === G.cur.cls; G.fb = { pick: i };
      if (ok) { G.combo++; G.right++; const pts = Math.min(5, G.combo); G.score += pts; addXP(pts) } else { G.combo = 0; G.wrongs++; if (!G.missed.includes(G.cur)) G.missed.push(G.cur) }
      render(); setTimeout(() => { if (!G.over && G.type === 'sprint') { sprintNext(); render() } }, ok ? 350 : 1100); break }
    case 'mL': G.selL = v; G.bad = null; render(); break;
    case 'mR': if (!G.selL) { toast('Tap a drug first'); return } if (v === G.selL) { G.done.push(v); G.selL = null; addXP(5); if (G.done.length === 6) save() } else { G.miss++; G.bad = v; setTimeout(() => { if (G) { G.bad = null; render() } }, 500) } render(); break;
    case 'sfxopen': G.open = true; render(); break;
    case 'sfx': if (v === '1') { G.right++; addXP(4) } G.i++; G.open = false; save(); render(); break;
    case 'pf': ui.pf = v; render(); break;
    case 'lf': ui.lf = v; render(); break;
    case 'drug': ui.back = ui.tab === 'drug' ? ui.back : ui.tab; ui.drug = v; go('drug'); break;
    case 'back': go(ui.back && ui.back !== 'game' ? ui.back : 'library'); break;
    case 'profiles': go('profiles'); break;
    case 'pick': S.current = v; save(); ui.tab = 'home'; render(); break;
    case 'addp': S.current = null; render(); break;
    case 'size': p.set.size = +v; save(); render(); break;
    case 'goal': p.set.goal = +v; save(); render(); break;
    case 'export': { const code = btoa(unescape(encodeURIComponent(JSON.stringify(p)))); (navigator.clipboard ? navigator.clipboard.writeText(code).then(() => toast('Backup code copied'), () => prompt('Copy this code:', code)) : prompt('Copy this code:', code)); break }
    case 'import': { const code = prompt('Paste a backup code'); if (!code) return; try { const x = JSON.parse(decodeURIComponent(escape(atob(code.trim())))); if (!x.cards) throw 0; const id = 'p' + Date.now().toString(36); S.profiles[id] = x; S.current = id; save(); toast('Imported ' + x.name); go('home') } catch (er) { toast('That code didn\'t work') } break }
    case 'reset': if (confirm('Reset all progress for ' + p.name + '? This can\'t be undone.')) { p.cards = {}; p.xp = 0; p.days = {}; p.streak = 0; p.lastDay = null; p.games = {}; p.ach = {}; save(); go('home') } break;
    case 'delp': if (confirm('Delete ' + p.name + ' and all their progress?')) { delete S.profiles[S.current]; S.current = Object.keys(S.profiles)[0] || null; save(); ui.tab = 'home'; render() } break;
  }
});
render();
})();
