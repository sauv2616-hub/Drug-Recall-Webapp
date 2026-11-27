/* Drug Recall — review whole units by active recall (say the exact answer, then reveal), with spaced repetition and Suffix Lab.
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

let S = load(), ui = { tab: 'home' }, R = null, G = null;

// ---------- storage / profile ----------
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || { profiles: {}, current: null } } catch (e) { return { profiles: {}, current: null } } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)) } catch (e) { toast('Could not save — is private browsing on?') } }
function P() { const p = S.profiles[S.current]; if (p) { p.resume = p.resume || {}; p.set = Object.assign({ full: true, cram: false, shuffle: true, size: 15 }, p.set || {}); p.ach = p.ach || {}; p.cards = p.cards || {}; p.days = p.days || {} } return p }
function newProfile(name) {
  const id = 'p' + Date.now().toString(36);
  S.profiles[id] = { name: name.slice(0, 30), created: Date.now(), xp: 0, days: {}, streak: 0, lastDay: null, cards: {}, games: {}, ach: {}, resume: {},
    set: { full: true, cram: false, shuffle: true, size: 15 } };
  S.current = id; save();
}
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = () => ymd(new Date()), yesterday = () => ymd(new Date(Date.now() - DAY));
function tick() { const p = P(), t = today(); p.days[t] = (p.days[t] || 0) + 1;
  if (p.lastDay !== t) { p.streak = p.lastDay === yesterday() ? (p.streak || 0) + 1 : 1; p.lastDay = t; if (p.streak >= 3) award('streak3'); if (p.streak >= 7) award('streak7') } }
const level = xp => Math.floor(Math.sqrt(xp / 120)) + 1;
const lvlFloor = l => 120 * (l - 1) ** 2;
const lvlName = l => LEVELS[Math.min(LEVELS.length - 1, l - 1)];

// ---------- helpers ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a };
const sysName = id => (SYS.find(s => s.id === id) || {}).name || id;
const sysShort = id => (SYS.find(s => s.id === id) || {}).short || id;
const unitDrugs = sid => DRUGS.filter(d => d.sys === sid);
const card = id => P().cards[id];
function mastery(id) { const c = card(id); if (!c) return 0; const acc = c.ft ? c.fr / c.ft : 0; return Math.min(1, c.box / 5 * 0.7 + acc * 0.3) }
const stars = n => `<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
function toast(t) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 2200) }
function confetti() { const c = document.createElement('div'); c.className = 'confetti'; const cols = ['#5b3df5', '#ff7a59', '#16a34a', '#f5b301', '#9b5cff'];
  for (let i = 0; i < 60; i++) { const s = document.createElement('i'); s.style.left = Math.random() * 100 + '%'; s.style.background = cols[i % 5]; s.style.animationDelay = Math.random() * .4 + 's'; c.appendChild(s) }
  document.body.appendChild(c); setTimeout(() => c.remove(), 2200) }
const ACH = { first: ['First recall', 'Finish your first drug'], unit: ['Unit complete', 'Review every drug in a unit'], unitace: ['Unit ace', '90%+ on a whole-unit review'],
  master1: ['Locked in', 'Master a drug (5 ★)'], fifty: ['Grinder', '50 total recalls'], all: ['Full house', 'See every drug at least once'],
  streak3: ['3-day streak', 'Study 3 days in a row'], streak7: ['Week warrior', '7-day streak'], decoder: ['Decoder', 'Get every Suffix Lab ending right'],
  sysmaster: ['System master', 'Every drug in a unit at 3 ★ or more'] };
function award(k) { const p = P(); if (p.ach[k]) return; p.ach[k] = Date.now(); save(); setTimeout(() => { toast('🏆 ' + ACH[k][0] + ' unlocked!'); confetti() }, 300) }
function addXP(n) { const p = P(), before = level(p.xp); p.xp += Math.round(n); if (level(p.xp) > before) setTimeout(() => { toast('⬆️ Level ' + level(p.xp) + ' — ' + lvlName(level(p.xp))); confetti() }, 600) }
function totalRecalls() { return Object.values(P().cards).reduce((a, c) => a + (c.n || 0), 0) }
function nextTxt(c) { const ms = c.due - Date.now(); if (ms <= 0) return 'now'; if (ms < HOUR) return Math.max(1, Math.round(ms / MIN)) + ' min'; if (ms < DAY) return Math.round(ms / HOUR) + ' h'; const d = Math.round(ms / DAY); return d + ' day' + (d > 1 ? 's' : '') }
const fieldsOn = () => FIELDS.filter(f => P().set.full || f[2]);

// ---------- runs (whole unit, spaced review, custom list) + spaced repetition ----------
function dueIds() { const now = Date.now(); return DRUGS.filter(d => card(d.id) && card(d.id).due <= now).sort((a, b) => card(a.id).due - card(b.id).due).map(d => d.id) }
function startRun(q, opts = {}) { R = { q, i: 0, rev: {}, open: {}, dump: '', done: [], xp: 0, combo: 0, re: {}, scored: false, unit: opts.unit || null, label: opts.label || 'Review' }; ui.tab = 'run'; render(); window.scrollTo(0, 0) }
function startUnit(sid, mode) {
  const p = P();
  if (mode === 'resume' && p.resume[sid]) { const r = p.resume[sid]; R = { q: r.q, i: r.i, rev: {}, open: {}, dump: '', done: r.done || [], xp: 0, combo: 0, re: r.re || {}, scored: false, unit: sid, label: sysName(sid) }; ui.tab = 'run'; render(); window.scrollTo(0, 0); return }
  let ids = unitDrugs(sid).map(d => d.id);
  if (mode === 'weak') ids = ids.filter(id => !card(id) || card(id).box < 5);
  if (p.set.shuffle) shuffle(ids);
  delete p.resume[sid]; save();
  startRun(ids, { unit: sid, label: sysName(sid) + (mode === 'weak' ? ' · not yet mastered' : '') });
}
function saveResume() { if (!R || !R.unit) return; const p = P(); if (R.i >= R.q.length) delete p.resume[R.unit]; else p.resume[R.unit] = { q: R.q, i: R.i, re: R.re, done: R.done, at: Date.now() }; save() }
function grade(id, right, total) {
  const p = P(), c = p.cards[id] || (p.cards[id] = { box: 0, due: 0, n: 0, fr: 0, ft: 0, hist: [], seen: Date.now() });
  const s = right / total, prev = c.box;
  if (s >= 0.85) c.box = Math.min(5, c.box + 1); else if (s >= 0.5) c.box = Math.max(1, c.box); else c.box = 1;
  c.due = Date.now() + IVL[p.set.cram ? 'cram' : 'normal'][c.box]; c.n++; c.fr += right; c.ft += total; c.last = s; c.hist = (c.hist || []).concat(Math.round(s * 100)).slice(-6); c.at = Date.now();
  tick(); award('first'); if (totalRecalls() >= 50) award('fifty'); if (DRUGS.every(d => p.cards[d.id])) award('all');
  if (c.box === 5 && prev < 5) { award('master1'); setTimeout(() => { toast('⭐ ' + byId[id].g + ' mastered!'); confetti() }, 200) }
  if (SYS.some(sy => unitDrugs(sy.id).every(d => p.cards[d.id] && p.cards[d.id].box >= 3))) award('sysmaster');
  return s;
}

// ---------- views ----------
function topBar() {
  const p = P(), l = level(p.xp), pct = (p.xp - lvlFloor(l)) / (lvlFloor(l + 1) - lvlFloor(l)) * 100;
  return `<div class="top"><button class="chip" data-a="profiles">👤 <span class="who">${esc(p.name)}</span></button><span class="grow"></span>
    <span class="pill" title="Day streak">🔥 ${p.streak || 0}</span><span class="pill" title="${p.xp} XP">Lv ${l}</span></div>
    <div class="bar" style="height:6px;margin-bottom:14px" title="${p.xp} XP"><i style="width:${pct}%"></i></div>`;
}
function vWelcome() {
  const ps = Object.entries(S.profiles);
  return `<div class="card hero" style="margin-top:20px"><div style="font-size:40px">💊</div><h1>Drug Recall</h1><div class="muted">Review every drug in a unit by recall: say the exact answer, then reveal it and mark yourself. Your progress stays on this phone.</div></div>
  ${ps.length ? `<h2>Who's studying?</h2><div class="card list">${ps.map(([id, p]) => `<div class="li" data-a="pick" data-v="${id}"><span style="font-size:22px">👤</span><div class="grow"><b>${esc(p.name)}</b><div class="tiny muted">Level ${level(p.xp || 0)} · ${Object.keys(p.cards || {}).length} drugs started</div></div><span class="muted">›</span></div>`).join('')}</div>` : ''}
  <h2>${ps.length ? 'Add someone' : 'Start'}</h2><div class="card"><form data-f="newp"><input type="text" name="n" maxlength="30" placeholder="Your first name" autocomplete="off" required>
  <button class="btn primary block" style="margin-top:10px">Start studying</button></form><div class="tiny muted" style="margin-top:8px">Sharing a phone? Each person adds their own name — progress is kept separately.</div></div>`;
}
function unitCard(s) {
  const p = P(), ds = unitDrugs(s.id), n = ds.length, started = ds.filter(d => card(d.id)).length, mast = ds.filter(d => (card(d.id) || {}).box === 5).length;
  const m = ds.reduce((a, d) => a + mastery(d.id), 0) / n, notMast = n - mast, rs = p.resume[s.id];
  let fr = 0, ft = 0; ds.forEach(d => { const c = card(d.id); if (c) { fr += c.fr; ft += c.ft } });
  const col = m >= .8 ? 'var(--green)' : m >= .45 ? 'var(--amber)' : 'var(--accent)';
  return `<div class="card"><div class="row"><div class="grow"><b style="font-size:19px">${esc(s.name)}</b><div class="tiny muted">${n} drugs · ${mast} mastered · ${started} started${ft ? ' · ' + Math.round(fr / ft * 100) + '% recalled' : ''}</div></div><b style="color:${col}">${Math.round(m * 100)}%</b></div>
    <div class="bar" style="margin-top:8px"><i style="width:${m * 100}%;background:${col}"></i></div>
    ${rs ? `<button class="btn primary block" style="margin-top:12px" data-a="unit" data-v="${s.id}|resume">▶ Resume · ${new Set((rs.done || []).map(x => x.id)).size} of ${n} done</button><button class="btn block ghost" style="margin-top:6px" data-a="unit" data-v="${s.id}|all">Start over (all ${n})</button>`
      : `<button class="btn primary block" style="margin-top:12px" data-a="unit" data-v="${s.id}|all">▶ Review all ${n} drugs</button>`}
    ${mast && notMast && !rs ? `<button class="btn block ghost" style="margin-top:6px" data-a="unit" data-v="${s.id}|weak">Only the ${notMast} not yet mastered</button>` : ''}</div>`;
}
function vHome() {
  const p = P(), due = dueIds().length, seen = DRUGS.filter(d => card(d.id)).length;
  return topBar() + `<h1>Review a whole unit</h1><div class="small muted">One drug at a time: say the exact answer for each part out loud (or type it), <b>then</b> reveal and mark yourself honestly. After each drug you get its key info and memory tip.</div>
  <div class="row" style="gap:6px;margin:12px 0 4px"><span class="small muted">Order:</span><button class="chip ${p.set.shuffle ? 'on' : ''}" data-a="order" data-v="1">Shuffled</button><button class="chip ${!p.set.shuffle ? 'on' : ''}" data-a="order" data-v="0">Slide order</button>
    <span class="grow"></span><button class="chip ${p.set.full ? 'on' : ''}" data-a="full">${p.set.full ? 'All 7 parts' : 'Core 4 parts'}</button></div>
  ${SYS.map(unitCard).join('')}
  <h2>Quick reviews</h2><div class="card">
    <button class="btn block ${due ? 'primary' : ''}" data-a="due" ${due ? '' : 'disabled'}>🔁 Spaced review · ${due} due now</button>
    <button class="btn block" style="margin-top:8px" data-a="weakest" ${seen ? '' : 'disabled'}>🎯 My 10 weakest drugs</button>
    <div class="tiny muted" style="margin-top:8px">Spaced review brings drugs back from every unit right when you're about to forget them.</div></div>
  <h2>Suffix Lab</h2><div class="tile" data-a="suffix"><div class="ic">🔤</div><b>Decode drug endings</b><span>-olol, -pril, -sartan… say the class, then reveal. ${SUFFIX.length} endings, with the drugs from your slides.</span></div>
  <div class="small center" style="margin-top:16px"><a href="#" data-a="tab" data-v="science">Why this works →</a></div>`;
}
function vRun() {
  const p = P();
  if (!R) { ui.tab = 'home'; return vHome() }
  if (R.i >= R.q.length) return vRunDone();
  const id = R.q[R.i], d = byId[id], c = card(id), fs = fieldsOn();
  const rated = fs.filter(f => R.rev[f[0]] !== undefined).length, allRated = rated === fs.length;
  const right = fs.filter(f => R.rev[f[0]] === 1).length;
  const body = fs.map(([k, lab]) => { const o = R.open[k], r = R.rev[k];
    return `<div class="field ${o ? '' : 'hid'} ${r === 1 ? 'got' : r === 0 ? 'miss' : ''}"><div class="row"><div class="grow lab">${lab}</div>${!o ? `<button class="btn" style="min-height:36px;padding:6px 12px" data-a="open" data-v="${k}">Reveal</button>` : r === 1 ? '<span class="badge" style="background:var(--greenbg);color:var(--green)">✓ knew it</span>' : r === 0 ? '<span class="badge" style="background:var(--redbg);color:var(--red)">✗ missed</span>' : ''}</div>
      <div class="ans">${esc(d[k])}</div>${o && r === undefined ? `<div class="rate"><button class="btn bad" data-a="rate" data-v="${k}|0">✗ Missed</button><button class="btn good" data-a="rate" data-v="${k}|1">✓ Knew it</button></div>` : ''}</div>` }).join('');
  return `<div class="row" style="margin-bottom:4px"><button class="btn ghost" data-a="quit">✕</button><div class="grow"><div class="small" style="font-weight:700">${esc(R.label)}</div><div class="bar" style="margin-top:4px"><i style="width:${R.i / R.q.length * 100}%"></i></div></div><span class="pill">${R.i + 1}/${R.q.length}</span>${R.combo > 1 ? `<span class="pill">🔥×${R.combo}</span>` : ''}</div>
  <div class="card" style="margin-top:8px"><div class="row"><span class="badge">${esc(sysShort(d.sys))}</span>${c ? stars(c.box) : '<span class="badge" style="background:var(--amberbg);color:var(--amber)">NEW</span>'}${R.re[id] ? '<span class="badge" style="background:var(--redbg);color:var(--red)">again</span>' : ''}</div>
    <div class="drug">${esc(d.g)}</div>
    ${R.scored ? '' : `<div class="small muted">Say each part out loud — or type it — <b>before</b> revealing. ✓ only if you had it.</div><textarea placeholder="Type everything you remember about ${esc(d.g)} (optional)" data-in="dump">${esc(R.dump)}</textarea>`}
    ${!R.scored && rated === 0 ? `<button class="btn block" style="margin-top:8px" data-a="openall">Reveal all (then mark each one)</button>` : ''}
  </div>${body}
  ${allRated && !R.scored ? `<button class="btn primary block" style="margin-top:12px" data-a="score">Done — show key info</button>` : ''}
  ${R.scored ? keyInfo(d, right, fs.length) : ''}`;
}
function keyInfo(d, right, n) {
  const c = card(d.id);
  return `<div class="card pop" style="margin-top:12px;border:2px solid var(--accent)"><div class="row"><div class="grow"><b style="font-size:18px">🔑 Key info · ${esc(d.g)}</b></div><span class="pill">${right}/${n}</span><span class="pill">+${R.lastXP} XP</span></div>
    <div class="tip" style="margin-top:10px">💡 ${esc(d.tip)}</div>
    <div class="small" style="margin-top:10px;line-height:1.55"><b>Class:</b> ${esc(d.cls)}<br><b>Watch for:</b> ${esc(d.ae)}<br><b>Before giving:</b> ${esc(d.assess)}</div>
    ${R.dump ? `<div class="small" style="margin-top:8px"><span class="muted">You wrote:</span> ${esc(R.dump)}</div>` : ''}
    <div class="tiny muted" style="margin-top:8px">${c ? stars(c.box) + ' · ' : ''}comes back in ${nextTxt(c)}${R.re[d.id] && right / n < .5 ? ' — and again later in this review' : ''}</div>
    <button class="btn primary block" style="margin-top:12px" data-a="next">${R.i + 1 < R.q.length ? 'Next drug →' : 'Finish →'}</button></div>`;
}
function vRunDone() {
  const done = R.done, last = {}, first = {};
  done.forEach(x => { last[x.id] = x.s; if (!(x.id in first)) first[x.id] = x.s });
  const ids = Object.keys(last), avg = ids.length ? ids.reduce((a, id) => a + first[id], 0) / ids.length : 0;
  const ranked = ids.slice().sort((a, b) => last[b] - last[a] || mastery(b) - mastery(a));
  const missed = ids.filter(id => first[id] < .85);
  if (R.unit && !R.award) { R.award = 1; award('unit'); if (avg >= .9) award('unitace') }
  return topBar() + `<div class="card hero pop center"><div style="font-size:44px">🎉</div><h1>${esc(R.label)} — done!</h1><div class="muted">${ids.length} drug${ids.length === 1 ? '' : 's'} · ${Math.round(avg * 100)}% of parts recalled on the first try · ${ids.filter(id => first[id] === 1).length} perfect · +${R.xp} XP</div></div>
  ${missed.length ? `<h2>Key info for the ${missed.length} you missed</h2>${missed.sort((a, b) => first[a] - first[b]).map(id => { const d = byId[id];
    return `<div class="card"><div class="row"><b class="grow">${esc(d.g)}</b><span class="pill">${Math.round(first[id] * 100)}%</span></div><div class="tiny muted">${esc(d.cls)}</div><div class="tip">💡 ${esc(d.tip)}</div></div>` }).join('')}
    <button class="btn primary block" style="margin-top:10px" data-a="drill" data-v="${missed.join(',')}">Redo the ${missed.length} I missed</button>` : '<div class="card center" style="margin-top:10px">Nothing missed — come back tomorrow and see if it stuck.</div>'}
  <h2>This review · best → least known</h2><div class="card list">${ranked.map((id, i) => `<div class="li" data-a="drug" data-v="${id}"><span class="rank">${i + 1}</span><div class="grow"><b>${esc(byId[id].g)}</b><div class="tiny muted">${esc(byId[id].cls)}</div></div><div style="text-align:right">${stars(card(id).box)}<div class="tiny muted">${Math.round(last[id] * 100)}%</div></div></div>`).join('')}</div>
  <button class="btn block" style="margin-top:12px" data-a="tab" data-v="home">Back to units</button>
  <div class="tiny muted center" style="margin-top:10px">Spacing tip: take a break, then review another unit. Coming back later — after a little forgetting — is what makes it stick.</div>`;
}
function vSuffix() {
  if (G.i >= G.list.length) { if (G.right === G.list.length) award('decoder');
    return `<div class="card hero pop center"><div style="font-size:44px">🔤</div><h1>${G.right}/${G.list.length}</h1><div class="muted">Endings decoded</div></div><button class="btn primary block" style="margin-top:12px" data-a="suffix">Again</button><button class="btn block ghost" data-a="tab" data-v="home">Home</button>` }
  const [stem, cls, rx] = SUFFIX[G.list[G.i]], ex = DRUGS.filter(d => rx.test(d.g)).map(d => d.g);
  return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">✕</button><b class="grow">Suffix Lab</b><span class="pill">${G.i + 1}/${G.list.length}</span></div>
  <div class="card center" style="margin-top:8px"><div class="small muted">Say the class this ending means, then reveal.</div><div class="drug"><span class="kbd" style="font-size:30px">${esc(stem)}</span></div></div>
  ${G.open ? `<div class="card pop" style="margin-top:10px"><b style="font-size:18px">${esc(cls)}</b>${ex.length ? `<div class="small muted" style="margin-top:6px">From your slides: ${ex.map(esc).join(', ')}</div>` : ''}
    <div class="rate"><button class="btn bad" data-a="sfx" data-v="0">✗ Didn't know</button><button class="btn good" data-a="sfx" data-v="1">✓ Knew it</button></div></div>` : `<button class="btn primary block" style="margin-top:10px" data-a="sfxopen">Reveal</button>`}`;
}
function sysStats(sid) { const ds = unitDrugs(sid), m = ds.reduce((a, d) => a + mastery(d.id), 0) / ds.length;
  let fr = 0, ft = 0, seen = 0, mast = 0; ds.forEach(d => { const c = card(d.id); if (c) { fr += c.fr; ft += c.ft; seen++; if (c.box === 5) mast++ } });
  return { sid, n: ds.length, m, acc: ft ? fr / ft : null, seen, mast } }
function vProgress() {
  const p = P(), all = DRUGS.map(d => d.id), seen = all.filter(id => card(id)), mast = seen.filter(id => card(id).box === 5);
  let fr = 0, ft = 0; seen.forEach(id => { fr += card(id).fr; ft += card(id).ft });
  const ss = SYS.map(s => sysStats(s.id)).sort((a, b) => b.m - a.m);
  const f = ui.pf || 'all', q = (ui.pq || '').toLowerCase();
  const rows = DRUGS.filter(d => (f === 'all' || d.sys === f) && (!q || d.g.toLowerCase().includes(q) || d.cls.toLowerCase().includes(q))).map(d => ({ d, m: mastery(d.id), c: card(d.id) }))
    .sort((a, b) => b.m - a.m || (b.c ? 1 : 0) - (a.c ? 1 : 0) || a.d.g.localeCompare(b.d.g));
  const col = m => m >= .8 ? 'var(--green)' : m >= .45 ? 'var(--amber)' : 'var(--red)';
  return topBar() + `<h1>Your progress</h1>
  <div class="stats" style="margin-top:10px"><div class="stat"><b>${mast.length}</b><span>mastered ★5</span></div><div class="stat"><b>${seen.length - mast.length}</b><span>learning</span></div><div class="stat"><b>${all.length - seen.length}</b><span>not started</span></div>
  <div class="stat"><b>${ft ? Math.round(fr / ft * 100) + '%' : '—'}</b><span>recall accuracy</span></div><div class="stat"><b>${p.xp}</b><span>XP · ${esc(lvlName(level(p.xp)))}</span></div><div class="stat"><b>${totalRecalls()}</b><span>total recalls</span></div></div>
  <h2>Units · best known → least known</h2><div class="card list">${ss.map((s, i) => `<div class="li" data-a="pf" data-v="${s.sid}"><span class="rank">${i + 1}</span><div class="grow"><div class="row"><b class="grow">${esc(sysName(s.sid))}</b><b style="color:${col(s.m)}">${Math.round(s.m * 100)}%</b></div>
    <div class="bar" style="margin-top:6px"><i style="width:${s.m * 100}%;background:${col(s.m)}"></i></div><div class="tiny muted" style="margin-top:4px">${s.mast}/${s.n} mastered · ${s.seen}/${s.n} started${s.acc != null ? ' · accuracy ' + Math.round(s.acc * 100) + '%' : ''}</div></div></div>`).join('')}</div>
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
  return topBar() + `<h1>Drug library</h1><div class="small muted">Read a card when something is brand new — then go recall it. Recall, not rereading, is what makes it stick.</div>
  <input type="search" placeholder="Search all drugs, brands, classes" data-in="lq" value="${esc(ui.lq || '')}" style="margin-top:10px">
  ${q ? '' : `<div class="row wrap" style="gap:6px;margin-top:8px">${SYS.map(s => `<button class="chip ${f === s.id ? 'on' : ''}" data-a="lf" data-v="${s.id}">${esc(s.short)} <span class="muted">${unitDrugs(s.id).length}</span></button>`).join('')}</div>`}
  <div class="card list" style="margin-top:10px">${ds.map(d => `<div class="li" data-a="drug" data-v="${d.id}"><div class="grow"><b>${esc(d.g)}</b> <span class="tiny muted">${esc(d.b)}</span><div class="tiny muted">${esc(d.cls)}</div></div>${card(d.id) ? stars(card(d.id).box) : ''}</div>`).join('')}</div>`;
}
function vDrug(id) {
  const d = byId[id], c = card(id);
  return `<div class="row"><button class="btn ghost" data-a="back">‹ Back</button></div><div class="card"><span class="badge">${esc(sysName(d.sys))}</span><div class="drug">${esc(d.g)}</div><div class="muted">${esc(d.b)}</div>
   ${c ? `<div class="small" style="margin-top:6px">${stars(c.box)} · ${Math.round(c.fr / c.ft * 100)}% recalled · ${c.n} reviews · back in ${nextTxt(c)}</div>` : ''}</div>
  ${FIELDS.map(([k, l]) => `<div class="field"><div class="lab">${l}</div><div class="ans">${esc(d[k])}</div></div>`).join('')}<div class="tip">💡 ${esc(d.tip)}</div>
  <button class="btn primary block" style="margin-top:12px" data-a="drill" data-v="${id}">Recall this one now</button>`;
}
function vScience() {
  return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">‹ Home</button></div><h1>Why it works</h1>
  <div class="card small"><p><b>1. Retrieval practice.</b> Pulling the exact answer out of memory strengthens it far more than rereading or picking from a list. That's why every drug makes you recall first and reveal second (Roediger &amp; Karpicke, 2006; Dunlosky et al., 2013 rated practice testing "high utility").</p>
  <p><b>2. Spaced repetition.</b> Each drug moves up a star when you know it and comes back later — minutes, then days. Missed drugs come back sooner, and "Spaced review" pulls them from every unit. Exam in a few days? Turn on <i>Cram spacing</i> in your profile.</p>
  <p><b>3. Successive relearning.</b> A drug you mostly miss shows up again later in the same review, then in later sessions. Getting it right several times, spaced out, is what makes memory durable (Rawson &amp; Dunlosky).</p>
  <p><b>4. Mixing.</b> Shuffled order inside a unit (and spaced review across units) makes you tell look-alike drugs apart instead of riding on the order (Kornell &amp; Bjork, 2008).</p>
  <p><b>5. Elaboration.</b> The key info and tip after every drug link mechanism → effect → side effect, so you can reason out answers instead of memorizing lists.</p>
  <p><b>6. Honest self-assessment.</b> Mark ✓ only when you really had it — that's how the app knows what to bring back.</p></div>
  <div class="card small"><b>How to use it before a test:</b> one unit per sitting, shuffled; redo your misses; take a break; then the next unit. Next day: Spaced review first, then your weakest unit. Sleep in between — it consolidates memory.</div>
  <div class="tiny muted" style="margin-top:12px">Study aid written from course pharmacology slides and standard references. Always confirm doses and clinical decisions with your instructor, a current drug guide and agency policy.</div>`;
}
function vProfiles() {
  const p = P();
  return `<div class="row"><button class="btn ghost" data-a="tab" data-v="home">‹ Home</button></div><h1>${esc(p.name)}</h1>
  <h2>Settings</h2><div class="card">
   <label class="row" style="justify-content:space-between"><span><b>All 7 parts per drug</b><div class="tiny muted">Off = core 4: class, how it works, uses, side effects</div></span><input type="checkbox" data-a="set" data-v="full" ${p.set.full ? 'checked' : ''}></label>
   <label class="row" style="justify-content:space-between;margin-top:12px"><span><b>Shuffle drugs in a unit</b><div class="tiny muted">Off = slide order</div></span><input type="checkbox" data-a="set" data-v="shuffle" ${p.set.shuffle ? 'checked' : ''}></label>
   <label class="row" style="justify-content:space-between;margin-top:12px"><span><b>Cram spacing</b><div class="tiny muted">Exam within a few days: reviews come back in hours, not days</div></span><input type="checkbox" data-a="set" data-v="cram" ${p.set.cram ? 'checked' : ''}></label></div>
  <h2>Switch person</h2><div class="card list">${Object.entries(S.profiles).map(([id, x]) => `<div class="li" data-a="pick" data-v="${id}"><span>👤</span><div class="grow"><b>${esc(x.name)}</b>${id === S.current ? ' <span class="badge">you</span>' : ''}</div><span class="muted">›</span></div>`).join('')}
   <div class="li" data-a="addp"><span>➕</span><div class="grow"><b>Add a person</b></div></div></div>
  <h2>Move to another phone</h2><div class="card small">Copy your backup code and paste it on the other device (Profile → Import).<div class="row" style="margin-top:8px"><button class="btn grow" data-a="export">Copy backup code</button><button class="btn grow" data-a="import">Import a code</button></div></div>
  <h2>Danger zone</h2><div class="card"><button class="btn block" data-a="reset">Reset ${esc(p.name)}'s progress</button><button class="btn block" style="margin-top:8px" data-a="delp">Delete this person</button></div>`;
}

// ---------- render / events ----------
function render() {
  const app = document.getElementById('app'), nav = document.getElementById('nav');
  if (!P()) { app.innerHTML = vWelcome(); nav.style.display = 'none'; return }
  nav.style.display = (ui.tab === 'run' || ui.tab === 'suffix') ? 'none' : 'flex';
  nav.innerHTML = [['home', '💊', 'Units'], ['progress', '📊', 'Progress'], ['library', '📚', 'Library']].map(([t, i, l]) => `<button class="${ui.tab === t ? 'on' : ''}" data-a="tab" data-v="${t}"><span class="ic">${i}</span>${l}</button>`).join('');
  const v = { home: vHome, run: vRun, progress: vProgress, library: vLibrary, science: vScience, profiles: vProfiles, suffix: vSuffix, drug: () => vDrug(ui.drug) }[ui.tab] || vHome;
  app.innerHTML = v();
}
function go(tab) { ui.prev = ui.tab; ui.tab = tab; render(); window.scrollTo(0, 0) }

document.addEventListener('submit', e => {
  const f = e.target.dataset.f; if (!f) return; e.preventDefault();
  if (f === 'newp') { const n = e.target.n.value.trim(); if (!n) return; newProfile(n); ui.tab = 'home'; render() }
});
document.addEventListener('input', e => { const k = e.target.dataset.in; if (!k) return;
  if (k === 'dump' && R) R.dump = e.target.value;
  if (k === 'pq' || k === 'lq') { ui[k] = e.target.value; const pos = e.target.selectionStart; render(); const el = document.querySelector(`[data-in="${k}"]`); if (el) { el.focus(); el.setSelectionRange(pos, pos) } } });
document.addEventListener('change', e => { const t = e.target; if (t.dataset.a === 'set') { P().set[t.dataset.v] = t.checked; save(); toast('Saved') } });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.tagName === 'INPUT') return; const a = el.dataset.a, v = el.dataset.v;
  if (el.tagName === 'A' || el.closest('a')) e.preventDefault();
  const p = P();
  switch (a) {
    case 'tab': go(v); break;
    case 'unit': { const [sid, mode] = v.split('|'); startUnit(sid, mode); break }
    case 'due': startRun(shuffle(dueIds()), { label: 'Spaced review' }); break;
    case 'weakest': startRun(DRUGS.filter(d => card(d.id)).sort((x, y) => mastery(x.id) - mastery(y.id)).slice(0, 10).map(d => d.id), { label: 'My 10 weakest' }); break;
    case 'drill': startRun(v.split(','), { label: v.includes(',') ? 'Redo my misses' : byId[v].g }); break;
    case 'order': p.set.shuffle = v === '1'; save(); render(); break;
    case 'full': p.set.full = !p.set.full; save(); render(); break;
    case 'quit': saveResume(); if (R && R.unit && R.i < R.q.length) toast('Saved — tap Resume to continue'); go('home'); break;
    case 'open': R.open[v] = true; render(); break;
    case 'openall': FIELDS.forEach(f => R.open[f[0]] = true); render(); break;
    case 'rate': { const [k, r] = v.split('|'); R.rev[k] = +r; render(); break }
    case 'score': { const id = R.q[R.i], fs = fieldsOn(), right = fs.filter(f => R.rev[f[0]] === 1).length;
      const s = grade(id, right, fs.length); R.combo = s === 1 ? R.combo + 1 : 0; const xp = (right * 10 + (s === 1 ? 15 : 0)) * (1 + .25 * Math.min(4, Math.max(0, R.combo - 1)));
      addXP(xp); R.xp += Math.round(xp); R.lastXP = Math.round(xp); R.done.push({ id, s }); R.scored = true;
      if (s < .5 && (R.re[id] || 0) < 2) { R.re[id] = (R.re[id] || 0) + 1; R.q.splice(Math.min(R.q.length, R.i + 4), 0, id) }
      save(); render(); setTimeout(() => { const k = document.querySelector('.pop'); if (k) k.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, 50); break }
    case 'next': R.i++; R.rev = {}; R.open = {}; R.dump = ''; R.scored = false; saveResume(); render(); window.scrollTo(0, 0); break;
    case 'suffix': G = { list: shuffle(SUFFIX.map((s, i) => i)), i: 0, open: false, right: 0 }; go('suffix'); break;
    case 'sfxopen': G.open = true; render(); break;
    case 'sfx': if (v === '1') { G.right++; addXP(4) } G.i++; G.open = false; save(); render(); break;
    case 'pf': ui.pf = v; render(); break;
    case 'lf': ui.lf = v; render(); break;
    case 'drug': ui.back = ui.tab === 'drug' ? ui.back : ui.tab; ui.drug = v; go('drug'); break;
    case 'back': go(ui.back || 'library'); break;
    case 'profiles': go('profiles'); break;
    case 'pick': S.current = v; save(); ui.tab = 'home'; render(); break;
    case 'addp': S.current = null; render(); break;
    case 'export': { const code = btoa(unescape(encodeURIComponent(JSON.stringify(p)))); (navigator.clipboard ? navigator.clipboard.writeText(code).then(() => toast('Backup code copied'), () => prompt('Copy this code:', code)) : prompt('Copy this code:', code)); break }
    case 'import': { const code = prompt('Paste a backup code'); if (!code) return; try { const x = JSON.parse(decodeURIComponent(escape(atob(code.trim())))); if (!x.cards) throw 0; const id = 'p' + Date.now().toString(36); S.profiles[id] = x; S.current = id; save(); toast('Imported ' + x.name); go('home') } catch (er) { toast('That code didn\'t work') } break }
    case 'reset': if (confirm('Reset all progress for ' + p.name + '? This can\'t be undone.')) { p.cards = {}; p.xp = 0; p.days = {}; p.streak = 0; p.lastDay = null; p.games = {}; p.ach = {}; p.resume = {}; save(); go('home') } break;
    case 'delp': if (confirm('Delete ' + p.name + ' and all their progress?')) { delete S.profiles[S.current]; S.current = Object.keys(S.profiles)[0] || null; save(); ui.tab = 'home'; render() } break;
  }
});
render();
})();
