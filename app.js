(() => {
'use strict';

/* ---------- constants ---------- */
const KEY = 'brewjournal.v1';
const EQUIP = { grinder: 'Baratza Encore' };
const OPT = {
  temp: ['Cold', 'Warm', 'Hot', 'Boiling'],
  level: ['Just below valve', 'At valve', 'Well below valve'],
  puck: ['Level shake', 'Finger swipe', 'WDT', 'Filter paper'],
  heatInit: ['Low', 'Med-Low', 'Med'],
  heatMod: ['Constant Low', 'Med -> Drop Low', 'On/Off Surfing'],
  end: ['Blonde transition', 'First gurgle', 'Sputtered'],
  body: ['Watery', 'Syrupy', 'Heavy/Muddy'],
  issues: ['Channeling', 'Burnt/Metallic', 'Sputtered Early', 'Weak/Hollow', 'Astringent', 'Stalled / No flow'],
  roast: ['Light', 'Medium', 'Medium-Dark', 'Dark'],
  process: ['Washed', 'Natural', 'Honey', 'Other'],
  cups: Object.keys(BREW_RULES.pot_sizes_ml),
  material: Object.keys(BREW_RULES.pot_materials),
};
const INPUT_FIELDS = ['waterTemp', 'waterLevel', 'coffeeDose', 'grind', 'puckPrep', 'heatInitial', 'heatMod'];
const RATING_COLORS = { 1: '#c0605a', 2: '#c98a5a', 3: '#c9b45a', 4: '#8fb85f', 5: '#5fb87a' };

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const round1 = n => Math.round(n * 10) / 10;
const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;
const fmtDur = s => s == null ? '–' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const fmtDate = ts => new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtTime = ts => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const pad = n => String(n).padStart(2, '0');
const toLocalInput = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dayStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- state ---------- */
function newDraft() {
  return {
    waterTemp: null, waterLevel: null, coffeeDose: 24, grind: 14, puckPrep: [], heatInitial: null, heatMod: null,
    tFirstDrop: null, tTotal: null, endState: null, quench: false, yield: null, leftoverG: null,
    rating: null, extraction: null, body: null, issues: [], notes: '',
    timer: { start: null, firstDrop: null, cut: null }, phase: 1, cloned: false,
  };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.beans) && Array.isArray(s.brews)) return { beans: s.beans, brews: s.brews, pots: Array.isArray(s.pots) ? s.pots : [], draft: { ...newDraft(), ...(s.draft || {}) } };
  } catch (e) { /* fall through */ }
  return { beans: [], brews: [], pots: [], draft: newDraft() };
}
let S = load();
const ui = { tab: 'brew', modal: null, hints: new Set() };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ version: 1, ...S })); } catch (e) { toast('Storage full or blocked'); } };

const sortedBrews = () => [...S.brews].sort((a, b) => b.ts - a.ts);
const beanById = id => S.beans.find(b => b.id === id);
const activeBean = () => S.beans.find(b => b.active) || null;
const potById = id => S.pots.find(p => p.id === id);
const activePot = () => S.pots.find(p => p.active) || null;
const potSize = p => `${p.cups}-cup (~${BREW_RULES.pot_sizes_ml[p.cups] ?? '?'} ml)`;
const isPending = b => b.rating == null;
const daysOff = (bean, ts) => bean && bean.roastDate ? Math.max(0, Math.floor((ts - parseDay(bean.roastDate).getTime()) / 86400000)) : null;
const ratio = b => (b.yield && b.coffeeDose) ? b.yield / b.coffeeDose : null;

/* ---------- diffs ---------- */
function diffs(prev, cur, skipUnset) {
  const out = [];
  const chk = (f, label, fmt = v => v) => {
    const a = prev[f], b = cur[f];
    if (skipUnset && (b == null || b === '')) return;
    if ((a ?? null) !== (b ?? null)) out.push(`${label} ${a == null ? '–' : fmt(a)}→${b == null ? '–' : fmt(b)}`);
  };
  chk('grind', 'Grind');
  chk('coffeeDose', 'Dose', v => v + 'g');
  chk('waterTemp', 'Temp');
  chk('waterLevel', 'Water');
  chk('heatInitial', 'Heat');
  chk('heatMod', 'Mod');
  const pa = prev.puckPrep || [], pb = cur.puckPrep || [];
  const add = pb.filter(x => !pa.includes(x)), rem = pa.filter(x => !pb.includes(x));
  if (add.length || rem.length) out.push('Puck ' + [...add.map(x => '+' + x), ...rem.map(x => '−' + x)].join(' '));
  return out;
}

/* ---------- diagnostics & rules (data in rules.js) ---------- */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ROAST_KEY = { Light: 'light', Medium: 'medium', 'Medium-Dark': 'dark', Dark: 'dark' };
const HEAT_LABEL = { very_low: 'very low', low_medium: 'low to medium', low_pull_early: 'low, pull early' };

// Maps what you logged to the tags the rules use.
function tagsOf(b) {
  const t = new Set(), iss = b.issues || [];
  if (b.extraction >= 4 || iss.includes('Burnt/Metallic') || iss.includes('Astringent')) t.add('bitter');
  if ((b.extraction != null && b.extraction <= 2) || iss.includes('Weak/Hollow') || b.body === 'Watery') t.add('sour');
  if (iss.includes('Channeling')) { t.add('sour'); t.add('bitter'); }
  if (iss.includes('Stalled / No flow')) { t.add('no_flow'); t.add('stalled'); }
  if (iss.includes('Sputtered Early') || b.endState === 'Sputtered') t.add('sputtered_early');
  // Low yield: yield/dose at least 15% below your median (needs 3+ brews with a yield).
  const ratios = S.brews.map(ratio).filter(Boolean);
  if (ratio(b) && ratios.length >= 3 && ratio(b) < median(ratios) * 0.85) t.add('low_yield');
  return t;
}
function matches(c, t) {
  return (c.tags_all || []).every(x => t.has(x)) && (!c.tags_any || c.tags_any.some(x => t.has(x))) && !(c.tags_none || []).some(x => t.has(x));
}
function describe(action, b) {
  if (action.delta == null) return action.change;
  const [lo, hi] = BREW_RULES.equipment.typical_grind_range, n = Math.abs(action.delta), unit = n === 1 ? 'click' : 'clicks';
  if (b.grind == null) return `Grind ${n} ${unit} ${action.direction}`;
  const next = clamp(b.grind + action.delta, lo, hi);
  if (next === b.grind) return `Grind is already at ${b.grind}, the edge of your usual ${lo}–${hi} range. Change something else first.`;
  return `Grind ${b.grind} → ${next} (${Math.abs(next - b.grind)} ${Math.abs(next - b.grind) === 1 ? 'click' : 'clicks'} ${action.direction})`;
}
function suggest(b) {
  const t = tagsOf(b), pot = potById(b.potId);
  const hit = [...BREW_RULES.diagnostic_rules].sort((x, y) => x.priority - y.priority).find(r => matches(r.conditions, t));
  if (hit) {
    const tip = pot && BREW_RULES.pot_materials[pot.material]?.rule_tips?.[hit.id];
    return { title: hit.diagnosis, steps: [describe(hit.primary_action, b), describe(hit.secondary_action, b)], potTip: tip ? `${pot.name}: ${tip}` : null };
  }
  if (b.rating >= 4) return { good: true, title: 'Dialed in', steps: ['Repeat the same recipe. Change one variable at a time if you experiment.'] };
  return { title: 'No clear issue', steps: ['Change one variable only (grind ±1 click) and compare.'] };
}
function suggestHtml(s, when) {
  return `<div class="sugg${s.good ? ' good' : ''}"><div class="title">${esc(s.title)}${when ? ` <span class="small muted">· ${when}</span>` : ''}</div>
    <div><b>Try this next brew:</b> ${esc(s.steps[0])}</div>${s.steps[1] ? `<div class="small muted" style="margin-top:4px">Also: ${esc(s.steps[1])}</div>` : ''}${s.potTip ? `<div class="small" style="margin-top:4px;color:var(--accent)">${esc(s.potTip)}</div>` : ''}</div>`;
}
function potLine() {
  const p = activePot();
  if (!p) return `<div class="small muted" style="margin-top:4px"><button type="button" class="btn sm ghost" style="min-height:32px;padding:0 10px;color:var(--accent)" data-act="tab" data-tab="beans">Add your moka pot</button> for pot-specific tips.</div>`;
  const note = BREW_RULES.pot_materials[p.material]?.note;
  return `<div class="small muted" style="margin-top:4px">${esc(p.name)} · ${esc(p.material)} · ${potSize(p)}${note ? '. ' + esc(note) : ''}</div>`;
}
function baselineLine(bean) {
  const r = bean && BREW_RULES.roast_baselines[ROAST_KEY[bean.roastLevel]];
  if (!r) return '';
  return `Baseline for ${esc(bean.roastLevel)}: ${r.water_temp_c[0]}–${r.water_temp_c[1]}°C water · grind ${r.grind_bias[0]}–${r.grind_bias[1]} · heat ${HEAT_LABEL[r.heat]}`;
}

/* ---------- wake lock & timer ---------- */
let wl = null;
const timerRunning = () => { const t = S.draft.timer; return !!t.start && !t.cut; };
async function lockOn() {
  try {
    if ('wakeLock' in navigator && !wl) {
      wl = await navigator.wakeLock.request('screen');
      wl.addEventListener('release', () => { wl = null; updateWake(); });
    }
  } catch (e) { wl = null; }
  updateWake();
}
function lockOff() { if (wl) wl.release().catch(() => {}); wl = null; updateWake(); }
function updateWake() {
  const el = $('#wake'); if (!el) return;
  const supported = 'wakeLock' in navigator;
  el.className = 'wake' + (wl ? ' on' : '');
  el.textContent = wl ? '● Screen kept awake' : supported ? '○ Screen lock normal' : 'Wake Lock not supported';
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && timerRunning()) lockOn(); });
setInterval(tick, 200);
function tick() {
  const t = S.draft.timer, m = $('#t-main'); if (!m) return;
  const now = Date.now();
  if (t.start && !t.firstDrop) { m.textContent = fmtDur((now - t.start) / 1000); }
  else if (t.firstDrop && !t.cut) { m.textContent = fmtDur((now - t.firstDrop) / 1000); }
}

/* ---------- toast & download ---------- */
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- hints ---------- */
const HINTS = {
  grind: 'Baratza Encore click number. Higher = coarser. Moka pot usually sits around 12–16. Change 1 click at a time.',
  dose: 'Grams of dry coffee in the basket. Level it, do not tamp.',
  waterLevel: 'How full the base is. Fill to just below the safety valve, never above it. Or type grams/mL.',
  heatMod: 'What you do to the flame after it starts. "Med -> Drop Low": start at medium, then turn to low. "On/Off Surfing": pulse the burner to keep a gentle flow.',
  puck: 'How you prepared the grounds: level shake, finger swipe, WDT (stirring with a needle to break clumps), or a paper filter on top.',
  tFirstDrop: 'Seconds from START (heat on) until the first coffee drips out. Filled in for you by the timer.',
  tTotal: 'Seconds from first drop until you cut the heat. Filled in for you by the timer.',
  yield: 'Weight (g) or volume (mL) of coffee in the top chamber. Yield ÷ dose gives the ratio shown in Insights.',
  leftoverG: 'Water still in the base after brewing. A lot of leftover water can mean it sputtered or the seal leaks.',
  end: 'How the brew finished. Blonde transition: stream turns pale. First gurgle: pot starts to hiss. Sputtered: spitting, uneven flow.',
  quench: 'Whether you cooled the base with cold water to stop extraction right away.',
  extraction: 'How it tastes. 1 = sour or thin (under-extracted), 3 = balanced, 5 = bitter or harsh (over-extracted).',
  body: 'Mouthfeel. Watery: thin. Syrupy: smooth and full. Heavy/Muddy: thick and gritty.',
  issues: 'Tap anything that stood out. These feed the suggestion rules. Stalled / No flow means little or nothing came through.',
  scatter: 'Each dot is a brew. X is grind, Y is total brew time. Green dots rated well and red dots rated poorly. Look for where green clusters.',
  ratio: 'Yield ÷ coffee dose over time. A steady line means a repeatable brew.',
};
const info = k => `<button type="button" class="info${ui.hints.has(k) ? ' on' : ''}" data-hint="${k}" aria-label="What is this?">ⓘ</button>`;
const hintOf = k => ui.hints.has(k) ? `<div class="hint">${esc(HINTS[k])}</div>` : '';

/* ---------- form components ---------- */
const pills = (scope, field, opts, cur, o = {}) => `<div class="pills">${opts.map(v => {
  const on = o.multi ? (cur || []).includes(v) : String(cur) === String(v);
  return `<button type="button" class="pill${on ? ' on' : ''}" data-scope="${scope}" data-${o.multi ? 'multi' : 'pill'}="${field}" data-val="${esc(v)}"${o.req ? ' data-req="1"' : ''}>${esc(v)}</button>`;
}).join('')}</div>`;
const stepper = (scope, field, val, step, label, min, max, key) => `<div class="stepper">
  <button type="button" data-scope="${scope}" data-step="${field}" data-d="${-step}" data-min="${min}" data-max="${max}" aria-label="decrease ${label}">−</button>
  <div class="val"><b>${val == null ? '–' : val}</b><span>${label} ${info(key)}</span></div>
  <button type="button" data-scope="${scope}" data-step="${field}" data-d="${step}" data-min="${min}" data-max="${max}" aria-label="increase ${label}">+</button></div>`;
const field = (scope, f, val, label, type = 'num', extra = '', key = '') => `<label class="f">${label} ${key ? info(key) : ''}</label>
  <input ${type === 'num' ? 'type="number" inputmode="decimal" step="any"' : 'type="text"'} data-scope="${scope}" data-in="${f}" data-type="${type}" value="${esc(val ?? '')}" ${extra}>${key ? hintOf(key) : ''}`;

function inputsForm(sc, o) {
  return `
  <div class="two">${stepper(sc, 'grind', o.grind, 1, 'Grind (clicks)', 1, 40, 'grind')}${stepper(sc, 'coffeeDose', o.coffeeDose, 0.5, 'Dose (g)', 5, 60, 'dose')}</div>${hintOf('grind')}${hintOf('dose')}
  <h3>Water temp</h3>${pills(sc, 'waterTemp', OPT.temp, o.waterTemp)}
  <h3>Water level ${info('waterLevel')}</h3>${hintOf('waterLevel')}${pills(sc, 'waterLevel', OPT.level, o.waterLevel)}
  ${field(sc, 'waterLevel', o.waterLevel, 'or custom (e.g. 190g / 200mL)', 'text')}
  <h3>Heat profile</h3>
  <div class="small muted" style="margin-bottom:6px">Initial heat</div>${pills(sc, 'heatInitial', OPT.heatInit, o.heatInitial)}
  <div class="small muted" style="margin:10px 0 6px">Modulation ${info('heatMod')}</div>${hintOf('heatMod')}${pills(sc, 'heatMod', OPT.heatMod, o.heatMod)}
  <h3>Puck prep ${info('puck')}</h3>${hintOf('puck')}${pills(sc, 'puckPrep', OPT.puck, o.puckPrep, { multi: true })}`;
}
function finishForm(sc, o) {
  return `
  <div class="row"><div class="grow">${field(sc, 'tFirstDrop', o.tFirstDrop, 'Time to first drop (s)', 'num', '', 'tFirstDrop')}</div><div class="grow">${field(sc, 'tTotal', o.tTotal, 'Total brew time (s)', 'num', '', 'tTotal')}</div></div>
  <div class="row"><div class="grow">${field(sc, 'yield', o.yield, 'Yield (g or mL)', 'num', '', 'yield')}</div><div class="grow">${field(sc, 'leftoverG', o.leftoverG, 'Leftover water (g)', 'num', '', 'leftoverG')}</div></div>
  <h3>End state ${info('end')}</h3>${hintOf('end')}${pills(sc, 'endState', OPT.end, o.endState)}
  <div class="tglrow gap"><span>Cold-water quench ${info('quench')}</span>
    <button type="button" class="pill${o.quench ? ' on' : ''}" data-scope="${sc}" data-bool="quench">${o.quench ? 'Yes' : 'No'}</button></div>${hintOf('quench')}`;
}
function tasteForm(sc, o) {
  const ex = o.extraction;
  return `
  <h3>Overall rating</h3>
  <div class="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${o.rating >= n ? 'on' : ''}" data-scope="${sc}" data-star="${n}" aria-label="${n} stars">★</button>`).join('')}</div>
  <h3>Extraction <span class="small" style="text-transform:none;letter-spacing:0">${ex == null ? '(not set)' : ''}</span> ${info('extraction')}</h3>${hintOf('extraction')}
  <input type="range" min="1" max="5" step="1" value="${ex ?? 3}" data-scope="${sc}" data-range="extraction" style="opacity:${ex == null ? .45 : 1}">
  <div class="row between small muted"><span>1 Sour</span><span>3 Balanced</span><span>5 Bitter</span></div>
  ${ex != null ? `<button type="button" class="btn ghost sm" style="margin-top:6px" data-scope="${sc}" data-clearex="1">Clear extraction</button>` : ''}
  <h3>Body ${info('body')}</h3>${hintOf('body')}${pills(sc, 'body', OPT.body, o.body)}
  <h3>Issues ${info('issues')}</h3>${hintOf('issues')}${pills(sc, 'issues', OPT.issues, o.issues, { multi: true })}
  <label class="f">Notes</label><textarea data-scope="${sc}" data-in="notes" data-type="text">${esc(o.notes || '')}</textarea>`;
}

/* ---------- Brew view ---------- */
function changedCount(d) {
  const latest = sortedBrews()[0];
  if (!latest || !d.cloned) return [];
  return diffs(latest, d, true);
}
function viewBrew() {
  const d = S.draft, bean = activeBean(), latest = sortedBrews()[0];
  const pend = sortedBrews().filter(isPending);
  const rated = sortedBrews().find(b => !isPending(b));
  const sg = rated ? suggest(rated) : null;
  let h = `<div class="row between"><div><h1 style="font-size:1.3rem">☕ Brew</h1><div class="small muted">${activePot() ? esc(activePot().name) + ' · ' + potSize(activePot()) : 'No moka pot set'} · ${EQUIP.grinder}</div></div><span id="wake" class="wake"></span></div><div class="gap"></div>`;

  h += bean ? `<div class="card accent"><div class="banner"><div><div class="small muted">Active bag</div>
    <div class="title">${esc(bean.name)}</div><div class="small muted">${esc(bean.roaster)} · ${esc(bean.roastLevel)}${bean.roastDate ? ` · ${daysOff(bean, Date.now())}d off roast` : ''}</div>
    <div class="small muted" style="margin-top:4px">${baselineLine(bean)}</div>${potLine()}</div>
    <button class="btn sm ghost" data-act="tab" data-tab="beans">Change</button></div></div>`
    : `<div class="card accent"><div class="banner"><div><div class="title">No active bag</div><div class="small muted">Add a bag so brews link to it.</div></div>
    <button class="btn sm" data-act="tab" data-tab="beans">Add bag</button></div></div>`;

  if (pend.length) h += `<div class="card" style="border-color:#4a4426"><div class="banner"><div><span class="badge warn">Pending Taste</span>
    <div class="small" style="margin-top:6px">${fmtDate(pend[0].ts)} brew${pend.length > 1 ? ` (+${pend.length - 1} more)` : ''} needs a rating</div></div>
    <button class="btn sm" data-act="edit" data-id="${pend[0].id}">Rate now</button></div></div>`;

  h += `<div class="card"><div class="small muted">Next brew suggestion</div>${sg ? suggestHtml(sg) + `<div class="small muted">Based on ${fmtDate(rated.ts)} · ${'★'.repeat(rated.rating)}</div>` : `<div class="muted" style="margin-top:6px">Rate a brew to get a suggestion.</div>`}</div>`;

  if (!S.brews.length && !S.beans.length) h += `<div class="card"><div class="muted">Fresh start. Load sample data to try the Insights chart and Clone flow.</div>
    <button class="btn gap" data-act="seed">Load sample data</button></div>`;

  h += `<button class="btn primary" data-act="clone" ${latest ? '' : 'disabled'} style="min-height:64px;font-size:1.05rem">⟲ Clone Yesterday's Brew
    ${latest ? `<div class="small" style="font-weight:400;opacity:.8">${fmtDate(latest.ts)} · grind ${latest.grind} · ${latest.coffeeDose}g</div>` : ''}</button>`;
  const ch = changedCount(d);
  if (ch.length > 1) h += `<div class="gap"><span class="badge warn" title="${esc(ch.join(', '))}">⚠ ${ch.length} variables changed vs. last brew</span></div>`;
  else if (ch.length === 1) h += `<div class="gap"><span class="badge">1 change: ${esc(ch[0])}</span></div>`;

  h += `<div class="phases">${['1 · Prep', '2 · Timer', '3 · Finish'].map((l, i) => `<button class="${d.phase === i + 1 ? 'on' : ''}" data-act="phase" data-n="${i + 1}">${l}</button>`).join('')}</div>`;

  if (d.phase === 1) {
    h += inputsForm('draft', d) + `<div class="gap"><button class="btn primary" data-act="phase" data-n="2">Next: Timer →</button></div>`;
  } else if (d.phase === 2) {
    h += timerPanel(d);
  } else {
    h += finishForm('draft', d) + tasteForm('draft', d) + `
      <div class="gap row"><button class="btn" data-act="save" data-rate="0">Save &amp; Rate Later</button>
      <button class="btn primary" data-act="save" data-rate="1">Save Brew</button></div>
      <button class="btn ghost danger gap" data-act="discard">Discard this brew</button>`;
  }
  return h;
}
function timerPanel(d) {
  const t = d.timer;
  let main = '0:00', lbl = 'Ready', btn;
  if (!t.start) btn = `<button class="btn primary bigbtn" data-act="start">START</button>`;
  else if (!t.firstDrop) { main = fmtDur((Date.now() - t.start) / 1000); lbl = 'Heat on · waiting for first drop'; btn = `<button class="btn primary bigbtn" data-act="drop">FIRST DROP</button>`; }
  else if (!t.cut) { main = fmtDur((Date.now() - t.firstDrop) / 1000); lbl = `Brewing · first drop at ${fmtDur(d.tFirstDrop ?? (t.firstDrop - t.start) / 1000)}`; btn = `<button class="btn bigbtn" style="background:#6b3a36;border-color:#8a4a45" data-act="cut">CUT HEAT</button>`; }
  else { main = fmtDur(d.tTotal); lbl = `Total brew time · first drop at ${fmtDur(d.tFirstDrop)}`; btn = `<button class="btn primary bigbtn" data-act="phase" data-n="3">NEXT: FINISH →</button>`; }
  return `<div class="card timer"><div class="big" id="t-main">${main}</div><div class="lbl">${esc(lbl)}</div></div>${btn}
    <div class="row gap"><button class="btn ghost sm grow" data-act="resetTimer">Reset timer</button><button class="btn ghost sm grow" data-act="phase" data-n="3">Skip · enter manually</button></div>`;
}

/* ---------- History view ---------- */
function viewHistory() {
  const list = sortedBrews(), asc = [...S.brews].sort((a, b) => a.ts - b.ts);
  if (!list.length) return `<h2>History</h2><div class="empty">No brews yet.</div>`;
  return `<h2>History</h2>` + list.map(b => {
    const bean = beanById(b.beanId), i = asc.findIndex(x => x.id === b.id), prev = i > 0 ? asc[i - 1] : null;
    const d = prev ? diffs(prev, b) : null;
    const dOff = daysOff(bean, b.ts);
    return `<div class="card hist"><div class="top"><div class="title">${fmtDate(b.ts)} <span class="muted small">${fmtTime(b.ts)}</span></div>
      <div class="rate">${isPending(b) ? '<span class="badge warn">Pending Taste</span>' : '★'.repeat(b.rating) + '<span class="muted">' + '★'.repeat(5 - b.rating) + '</span>'}</div></div>
      <div class="small muted">${bean ? esc(bean.name) + (dOff != null ? ` · ${dOff}d off roast` : '') : 'No bag'}${potById(b.potId) ? ' · ' + esc(potById(b.potId).name) : ''}</div>
      <div class="stat"><span>Grind <b>${b.grind ?? '–'}</b></span><span>Dose <b>${b.coffeeDose ?? '–'}g</b></span><span>Time <b>${fmtDur(b.tTotal)}</b></span>${ratio(b) ? `<span>Ratio <b>1:${ratio(b).toFixed(1)}</b></span>` : ''}</div>
      <div class="delta">${d == null ? 'First brew' : d.length ? 'Δ vs previous: <i>' + d.map(esc).join(' · ') + '</i>' : 'Same as previous'}</div>
      <div class="row gap"><button class="btn sm" data-act="edit" data-id="${b.id}">${isPending(b) ? 'Rate' : 'Edit'}</button>
      <button class="btn sm danger" data-act="del" data-id="${b.id}">Delete</button></div></div>`;
  }).join('');
}

/* ---------- charts ---------- */
const ratingColor = r => r == null ? '#7d838c' : RATING_COLORS[Math.round(r)];
function scatter(brews) {
  const pts = brews.filter(b => b.grind != null && b.tTotal > 0);
  if (!pts.length) return '<div class="empty">Log brews with a grind and timer to see the chart.</div>';
  const W = 340, H = 240, L = 38, R = 12, T = 12, B = 32;
  const gx = pts.map(p => p.grind), x0 = Math.min(...gx) - 1, x1 = Math.max(...gx) + 1;
  const ymax = Math.ceil(Math.max(...pts.map(p => p.tTotal)) * 1.1 / 10) * 10, y0 = 0;
  const X = v => L + (v - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - (v - y0) / (ymax - y0)) * (H - T - B);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grind vs brew time">`;
  for (let i = 0; i <= 4; i++) { const v = y0 + (ymax - y0) * i / 4; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 5}" y="${Y(v) + 3}" text-anchor="end">${Math.round(v)}s</text>`; }
  for (let g = Math.ceil(x0); g <= Math.floor(x1); g++) s += `<text x="${X(g)}" y="${H - B + 14}" text-anchor="middle">${g}</text>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">Grind (Encore clicks)</text>`;
  const seen = {};
  pts.forEach(p => {
    const k = p.grind + '|' + p.tTotal, n = seen[k] = (seen[k] || 0) + 1, off = (n - 1) * 7;
    s += `<circle cx="${X(p.grind) + off}" cy="${Y(p.tTotal)}" r="7" fill="${ratingColor(p.rating)}" fill-opacity=".9" stroke="#14161a" stroke-width="1.5"><title>${fmtDate(p.ts)} · grind ${p.grind} · ${p.tTotal}s · ${p.rating ?? 'unrated'}★</title></circle>`;
  });
  return s + '</svg><div class="legend"><span>poor</span><div class="bar"></div><span>good</span><span style="margin-left:auto">● unrated</span></div>';
}
function lineChart(brews) {
  const pts = [...brews].filter(b => ratio(b)).sort((a, b) => a.ts - b.ts);
  if (pts.length < 2) return '<div class="empty">Need at least 2 brews with a yield.</div>';
  const W = 340, H = 180, L = 38, R = 12, T = 14, B = 26;
  const rs = pts.map(ratio), lo = Math.floor(Math.min(...rs) * 2) / 2 - 0.5, hi = Math.ceil(Math.max(...rs) * 2) / 2 + 0.5;
  const X = i => L + i / (pts.length - 1) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Yield ratio trend">`;
  for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 5}" y="${Y(v) + 3}" text-anchor="end">${v.toFixed(1)}</text>`; }
  s += `<polyline fill="none" stroke="#c9a26b" stroke-width="2" points="${pts.map((p, i) => `${X(i)},${Y(ratio(p))}`).join(' ')}"/>`;
  pts.forEach((p, i) => s += `<circle cx="${X(i)}" cy="${Y(ratio(p))}" r="4" fill="${ratingColor(p.rating)}" stroke="#14161a"><title>${fmtDate(p.ts)} · 1:${ratio(p).toFixed(2)}</title></circle>`);
  const fd = ts => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  s += `<text x="${L}" y="${H - 6}">${fd(pts[0].ts)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${fd(pts[pts.length - 1].ts)}</text></svg>`;
  return s + `<div class="small muted">Yield ÷ dose. Latest 1:${rs[rs.length - 1].toFixed(2)}</div>`;
}

/* ---------- Insights view ---------- */
function viewInsights() {
  const all = sortedBrews(), rated = all.filter(b => !isPending(b));
  const byGrind = {};
  rated.forEach(b => { if (b.grind != null) (byGrind[b.grind] = byGrind[b.grind] || []).push(b.rating); });
  const best = Object.entries(byGrind).map(([g, r]) => [g, avg(r), r.length]).sort((a, b) => b[1] - a[1])[0];
  let h = `<h2>Insights</h2><div class="tiles">
    <div class="tile"><b>${all.length}</b><span>brews</span></div>
    <div class="tile"><b>${rated.length ? avg(rated.map(b => b.rating)).toFixed(1) : '–'}</b><span>avg rating</span></div>
    <div class="tile"><b>${best ? best[0] : '–'}</b><span>best grind${best ? ` (${best[1].toFixed(1)}★)` : ''}</span></div></div>
    <div class="card"><h3 style="margin-top:0">Grind vs. brew time ${info('scatter')}</h3>${hintOf('scatter')}${scatter(all)}</div>
    <div class="card"><h3 style="margin-top:0">Yield ratio trend ${info('ratio')}</h3>${hintOf('ratio')}${lineChart(all)}</div>
    <div class="card"><h3 style="margin-top:0">Suggestions</h3>`;
  const recent = rated.slice(0, 3);
  if (!recent.length) h += '<div class="muted">Rate a few brews to get suggestions.</div>';
  const seen = new Set();
  recent.forEach(b => {
    const sg = suggest(b), k = sg.title + sg.steps.join(); if (seen.has(k)) return; seen.add(k);
    h += suggestHtml(sg, fmtDate(b.ts));
  });
  h += `</div><div class="card"><h3 style="margin-top:0">Backup &amp; data</h3>
    <div class="row wrap"><button class="btn sm grow" data-act="expJSON">Export JSON</button><button class="btn sm grow" data-act="expCSV">Export CSV</button>
    <button class="btn sm grow" data-act="impJSON">Import JSON</button></div>
    <div class="row wrap gap">${S.brews.some(b => b.seed) ? '<button class="btn sm ghost grow danger" data-act="unseed">Remove sample data</button>' : '<button class="btn sm ghost grow" data-act="seed">Load sample data</button>'}</div>
    <div class="small muted gap">Everything is stored in this browser only. Export regularly.</div></div>`;
  return h;
}

/* ---------- Beans view ---------- */
function viewBeans() {
  return viewBags() + viewPots();
}
function viewPots() {
  let h = `<div class="row between" style="margin-top:22px"><h2>Moka pots</h2><button class="btn sm primary" data-act="potNew">+ Add pot</button></div>`;
  if (!S.pots.length) return h + '<div class="empty">No pots yet. Add the one you brew with.</div>';
  return h + S.pots.map(p => {
    const bs = S.brews.filter(x => x.potId === p.id), a = avg(bs.filter(x => x.rating != null).map(x => x.rating));
    const note = BREW_RULES.pot_materials[p.material]?.note;
    return `<div class="card${p.active ? ' accent' : ''}"><div class="banner"><div><div class="title">${esc(p.name)}</div>
      <div class="small muted">${esc(p.brand || '')}</div></div>${p.active ? '<span class="badge accent">Active</span>' : ''}</div>
      <div class="chips"><span class="badge">${potSize(p)}</span><span class="badge">${esc(p.material)}</span></div>
      ${note ? `<div class="small muted" style="margin-top:8px">${esc(note)}</div>` : ''}
      <div class="stat"><span>Avg rating <b>${a != null ? a.toFixed(1) + '★' : '–'}</b></span><span>Brews <b>${bs.length}</b></span></div>
      <div class="row gap">${p.active ? '' : `<button class="btn sm" data-act="potActive" data-id="${p.id}">Set active</button>`}
      <button class="btn sm ghost" data-act="potEdit" data-id="${p.id}">Edit</button><button class="btn sm danger" data-act="potDel" data-id="${p.id}">Delete</button></div></div>`;
  }).join('');
}
function viewBags() {
  let h = `<div class="row between"><h2>Beans</h2><button class="btn sm primary" data-act="beanNew">+ Add bag</button></div>`;
  if (!S.beans.length) return h + '<div class="empty">No bags yet. Add one to link your brews.</div>';
  return h + S.beans.map(b => {
    const bs = S.brews.filter(x => x.beanId === b.id), r = bs.filter(x => x.rating != null).map(x => x.rating), a = avg(r);
    return `<div class="card${b.active ? ' accent' : ''}"><div class="banner"><div><div class="title">${esc(b.name)}</div>
      <div class="small muted">${esc(b.roaster)}</div></div>${b.active ? '<span class="badge accent">Active</span>' : ''}</div>
      <div class="chips"><span class="badge">${esc(b.roastLevel)}</span>${b.process ? `<span class="badge">${esc(b.process)}</span>` : ''}${b.roastDate ? `<span class="badge">Roasted ${esc(b.roastDate)} · ${daysOff(b, Date.now())}d</span>` : ''}</div>
      <div class="stat"><span>Avg rating <b>${a != null ? a.toFixed(1) + '★' : '–'}</b></span><span>Brews <b>${bs.length}</b></span></div>
      <div class="row gap">${b.active ? '' : `<button class="btn sm" data-act="beanActive" data-id="${b.id}">Set active</button>`}
      <button class="btn sm ghost" data-act="beanEdit" data-id="${b.id}">Edit</button><button class="btn sm danger" data-act="beanDel" data-id="${b.id}">Delete</button></div></div>`;
  }).join('');
}

/* ---------- modal ---------- */
function renderModal() {
  const m = $('#modal'), md = ui.modal;
  if (!md) { m.hidden = true; m.innerHTML = ''; return; }
  const keep = m.firstElementChild ? m.firstElementChild.scrollTop : 0;
  const o = md.obj;
  let h;
  if (md.type === 'brew') {
    h = `<h2>${md.isNew ? 'Add' : 'Edit'} brew</h2>
      <label class="f">When</label><input type="datetime-local" data-scope="modal" data-in="ts" data-type="dt" value="${toLocalInput(o.ts)}">
      <label class="f">Bean bag</label><select data-scope="modal" data-in="beanId" data-type="text"><option value="">— none —</option>${S.beans.map(b => `<option value="${b.id}"${b.id === o.beanId ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
      <label class="f">Moka pot</label><select data-scope="modal" data-in="potId" data-type="text"><option value="">— none —</option>${S.pots.map(p => `<option value="${p.id}"${p.id === o.potId ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      ${inputsForm('modal', o)}<h3>Process</h3>${finishForm('modal', o)}<h3 style="margin-top:22px">Taste</h3>${tasteForm('modal', o)}`;
  } else if (md.type === 'pot') {
    h = `<h2>${md.isNew ? 'Add' : 'Edit'} moka pot</h2>${field('modal', 'name', o.name, 'Name (e.g. Diego 6-cup)', 'text')}${field('modal', 'brand', o.brand, 'Brand (optional)', 'text')}
      <h3>Size (cups)</h3>${pills('modal', 'cups', OPT.cups, o.cups, { req: true })}
      <div class="small muted" style="margin-top:6px">Water capacity: about ${BREW_RULES.pot_sizes_ml[o.cups] ?? '?'} ml (varies by model)</div>
      <h3>Material</h3>${pills('modal', 'material', OPT.material, o.material, { req: true })}
      <div class="tglrow gap"><span>Active pot</span><button type="button" class="pill${o.active ? ' on' : ''}" data-scope="modal" data-bool="active">${o.active ? 'Yes' : 'No'}</button></div>`;
  } else {
    h = `<h2>${md.isNew ? 'Add' : 'Edit'} bag</h2>${field('modal', 'roaster', o.roaster, 'Roaster', 'text')}${field('modal', 'name', o.name, 'Bean name', 'text')}
      <h3>Roast level</h3>${pills('modal', 'roastLevel', OPT.roast, o.roastLevel, { req: true })}
      <label class="f">Roast date</label><input type="date" data-scope="modal" data-in="roastDate" data-type="text" value="${esc(o.roastDate || '')}">
      <h3>Process (optional)</h3>${pills('modal', 'process', OPT.process, o.process)}
      <div class="tglrow gap"><span>Active bag</span><button type="button" class="pill${o.active ? ' on' : ''}" data-scope="modal" data-bool="active">${o.active ? 'Yes' : 'No'}</button></div>`;
  }
  m.innerHTML = `<div class="sheet">${h}<div class="bar"><button class="btn ghost" data-act="mClose">Cancel</button><button class="btn primary" data-act="mSave">Save</button></div></div>`;
  m.hidden = false;
  m.firstElementChild.scrollTop = keep;
}

/* ---------- render ---------- */
function render() {
  const v = ui.tab === 'brew' ? viewBrew() : ui.tab === 'history' ? viewHistory() : ui.tab === 'insights' ? viewInsights() : viewBeans();
  $('#view').innerHTML = v;
  const tabs = [['brew', '☕', 'Brew'], ['history', '📖', 'History'], ['insights', '📈', 'Insights'], ['beans', '🫘', 'Beans']];
  $('#nav').innerHTML = tabs.map(([k, i, l]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}"><span>${i}</span>${l}</button>`).join('');
  updateWake();
}
const refresh = scope => (scope === 'modal' ? renderModal() : render());
const target = scope => scope === 'modal' ? ui.modal.obj : S.draft;
function persistScope(scope) { if (scope === 'draft') save(); }

/* ---------- actions ---------- */
function cloneYesterday() {
  const l = sortedBrews()[0]; if (!l) return;
  const d = newDraft();
  INPUT_FIELDS.forEach(f => d[f] = Array.isArray(l[f]) ? [...l[f]] : l[f]);
  d.cloned = true; S.draft = d; lockOff(); save(); render();
  toast('Pre-filled from ' + fmtDate(l.ts));
}
function startBrew() { S.draft.timer = { start: Date.now(), firstDrop: null, cut: null }; S.draft.tFirstDrop = S.draft.tTotal = null; lockOn(); save(); render(); }
function firstDrop() { const t = S.draft.timer; t.firstDrop = Date.now(); S.draft.tFirstDrop = Math.round((t.firstDrop - t.start) / 1000); save(); render(); }
function cutHeat() {
  const t = S.draft.timer; t.cut = Date.now(); S.draft.tTotal = Math.round((t.cut - t.firstDrop) / 1000);
  lockOff(); S.draft.phase = 3; save(); render(); window.scrollTo(0, 0);
}
function saveBrew(rate) {
  const d = S.draft;
  const b = { id: uid(), ts: d.timer.start || Date.now(), beanId: activeBean()?.id || null, potId: activePot()?.id || null };
  [...INPUT_FIELDS, 'tFirstDrop', 'tTotal', 'endState', 'quench', 'yield', 'leftoverG', 'notes'].forEach(f => b[f] = Array.isArray(d[f]) ? [...d[f]] : d[f]);
  if (rate) { b.rating = d.rating; b.extraction = d.extraction; b.body = d.body; b.issues = [...d.issues]; }
  else { b.rating = null; b.extraction = null; b.body = null; b.issues = []; }
  S.brews.push(b); S.draft = newDraft(); lockOff(); save();
  ui.tab = rate && b.rating ? 'history' : 'brew'; render(); window.scrollTo(0, 0);
  toast(rate && b.rating ? 'Brew saved' : 'Saved · pending taste');
}
function cleanBrew(o) {
  o.coffeeDose = num(o.coffeeDose); o.grind = num(o.grind);
  ['tFirstDrop', 'tTotal', 'yield', 'leftoverG'].forEach(f => o[f] = num(o[f]));
  if (!o.waterLevel) o.waterLevel = null; if (!o.ts || isNaN(o.ts)) o.ts = Date.now();
  o.beanId = o.beanId || null; o.potId = o.potId || null; return o;
}
function saveModal() {
  const md = ui.modal, o = md.obj;
  if (md.type === 'brew') {
    cleanBrew(o);
    if (md.isNew) S.brews.push(o); else S.brews[S.brews.findIndex(b => b.id === o.id)] = o;
  } else if (md.type === 'pot') {
    if (!o.name.trim()) { toast('Enter a pot name'); return; }
    o.cups = +o.cups;
    if (o.active) S.pots.forEach(p => p.active = false);
    if (md.isNew) S.pots.push(o); else S.pots[S.pots.findIndex(p => p.id === o.id)] = o;
  } else {
    if (!o.name.trim()) { toast('Enter a bean name'); return; }
    if (o.active) S.beans.forEach(b => b.active = false);
    if (md.isNew) S.beans.push(o); else S.beans[S.beans.findIndex(b => b.id === o.id)] = o;
  }
  ui.modal = null; save(); renderModal(); render(); toast('Saved');
}

/* ---------- seed data ---------- */
function seed() {
  const bid = 'seed-bean';
  if (!beanById(bid)) {
    const rd = new Date(); rd.setDate(rd.getDate() - 14);
    S.beans.push({ id: bid, roaster: 'Sample Roasters', name: 'Brazil Cerrado', roastLevel: 'Medium-Dark', roastDate: dayStr(rd), process: 'Natural', active: !activeBean(), seed: true });
  }
  if (!potById('seed-pot')) S.pots.push({ id: 'seed-pot', name: 'Diego 6-cup', brand: 'Diego', cups: 6, material: 'Stainless steel', active: !activePot(), seed: true });
  const base = { waterLevel: 'Just below valve', coffeeDose: 24, quench: true };
  const rows = [
    // day offset, grind, temp, heatInit, heatMod, puck, first, total, end, yield, leftover, rating, ext, body, issues, notes
    [-6, 12, 'Hot', 'Med', 'Med -> Drop Low', ['Level shake'], 140, 98, 'Sputtered', 155, 18, 2, 5, 'Heavy/Muddy', ['Burnt/Metallic', 'Sputtered Early'], 'Harsh and smoky.'],
    [-5, 13, 'Hot', 'Med-Low', 'Constant Low', ['Level shake', 'Filter paper'], 165, 84, 'Blonde transition', 170, 6, 3, 4, 'Syrupy', ['Astringent'], 'Better but dry finish.'],
    [-4, 14, 'Boiling', 'Med-Low', 'Med -> Drop Low', ['Level shake', 'Filter paper'], 120, 70, 'Blonde transition', 178, 5, 4, 3, 'Syrupy', [], 'Sweet, chocolatey.'],
    [-3, 15, 'Boiling', 'Med-Low', 'Constant Low', ['Level shake', 'Filter paper'], 125, 58, 'Blonde transition', 182, 4, 3, 2, 'Watery', ['Weak/Hollow'], 'Thin.'],
    [-2, 14, 'Boiling', 'Med-Low', 'Med -> Drop Low', ['Level shake', 'Filter paper'], 118, 72, 'First gurgle', 176, 5, 5, 3, 'Syrupy', [], 'Best cup of the week.'],
    [-1, 14, 'Boiling', 'Med-Low', 'Med -> Drop Low', ['Level shake', 'Filter paper'], 122, 74, 'Blonde transition', 177, 5, null, null, null, [], ''],
  ];
  rows.forEach(r => {
    const d = new Date(); d.setDate(d.getDate() + r[0]); d.setHours(7, 10 + Math.abs(r[0]) * 3, 0, 0);
    S.brews.push({ ...base, id: uid(), seed: true, ts: d.getTime(), beanId: bid, potId: 'seed-pot', grind: r[1], waterTemp: r[2], heatInitial: r[3], heatMod: r[4], puckPrep: r[5],
      tFirstDrop: r[6], tTotal: r[7], endState: r[8], yield: r[9], leftoverG: r[10], rating: r[11], extraction: r[12], body: r[13], issues: r[14], notes: r[15] });
  });
  save(); render(); toast('Sample data loaded');
}
function unseed() {
  S.brews = S.brews.filter(b => !b.seed); S.beans = S.beans.filter(b => !b.seed); S.pots = S.pots.filter(p => !p.seed); save(); render(); toast('Sample data removed');
}

/* ---------- export / import ---------- */
function exportCSV() {
  const cols = ['id', 'date', 'pot', 'pot_cups', 'pot_material', 'bean_roaster', 'bean_name', 'roast_level', 'roast_date', 'days_off_roast', 'water_temp', 'water_level', 'coffee_dose_g', 'grind', 'puck_prep',
    'heat_initial', 'heat_modulation', 'time_to_first_drop_s', 'total_brew_time_s', 'end_state', 'quench', 'yield', 'yield_ratio', 'leftover_water_g', 'rating', 'extraction', 'body', 'issues', 'notes'];
  const q = v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const rows = [...S.brews].sort((a, b) => a.ts - b.ts).map(b => {
    const bn = beanById(b.beanId);
    const pt = potById(b.potId);
    return [b.id, new Date(b.ts).toISOString(), pt?.name, pt?.cups, pt?.material, bn?.roaster, bn?.name, bn?.roastLevel, bn?.roastDate, daysOff(bn, b.ts), b.waterTemp, b.waterLevel, b.coffeeDose, b.grind, (b.puckPrep || []).join('; '),
      b.heatInitial, b.heatMod, b.tFirstDrop, b.tTotal, b.endState, b.quench ? 'yes' : 'no', b.yield, ratio(b)?.toFixed(2), b.leftoverG, b.rating, b.extraction, b.body, (b.issues || []).join('; '), b.notes].map(q).join(',');
  });
  download(`brew-journal-${dayStr(new Date())}.csv`, [cols.join(','), ...rows].join('\n'), 'text/csv');
}
function exportJSON() {
  download(`brew-journal-${dayStr(new Date())}.json`, JSON.stringify({ app: 'brew-journal', version: 1, exportedAt: new Date().toISOString(), beans: S.beans, pots: S.pots, brews: S.brews }, null, 2), 'application/json');
}
function importJSON(text) {
  try {
    const j = JSON.parse(text);
    if (!j || !Array.isArray(j.beans) || !Array.isArray(j.brews)) throw new Error('bad shape');
    if (!confirm(`Replace current data with ${j.brews.length} brews and ${j.beans.length} bags from this file?`)) return;
    S.beans = j.beans; S.pots = Array.isArray(j.pots) ? j.pots : []; S.brews = j.brews.map(b => ({ puckPrep: [], issues: [], ...b })); save(); render(); toast('Import complete');
  } catch (e) { toast('Not a valid brew-journal JSON file'); }
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act],[data-pill],[data-multi],[data-step],[data-star],[data-bool],[data-clearex],[data-hint]'); if (!t) return;
  const sc = t.dataset.scope, ds = t.dataset;
  if (ds.hint) { ui.hints.has(ds.hint) ? ui.hints.delete(ds.hint) : ui.hints.add(ds.hint); return ui.modal ? renderModal() : render(); }
  if (ds.pill) { const o = target(sc); o[ds.pill] = (o[ds.pill] === ds.val && !ds.req) ? null : ds.val; persistScope(sc); return refresh(sc); }
  if (ds.multi) { const o = target(sc), a = o[ds.multi] || (o[ds.multi] = []), i = a.indexOf(ds.val); i < 0 ? a.push(ds.val) : a.splice(i, 1); persistScope(sc); return refresh(sc); }
  if (ds.step) {
    const o = target(sc), cur = num(o[ds.step]) ?? (ds.step === 'grind' ? 14 : 24);
    o[ds.step] = round1(Math.min(+ds.max, Math.max(+ds.min, cur + +ds.d))); persistScope(sc); return refresh(sc);
  }
  if (ds.star) { const o = target(sc); o.rating = o.rating === +ds.star ? null : +ds.star; persistScope(sc); return refresh(sc); }
  if (ds.bool) { const o = target(sc); o[ds.bool] = !o[ds.bool]; persistScope(sc); return refresh(sc); }
  if (ds.clearex) { target(sc).extraction = null; persistScope(sc); return refresh(sc); }
  switch (ds.act) {
    case 'tab': ui.tab = ds.tab; render(); window.scrollTo(0, 0); break;
    case 'clone': cloneYesterday(); break;
    case 'phase': S.draft.phase = +ds.n; save(); render(); window.scrollTo(0, 0); break;
    case 'start': startBrew(); break;
    case 'drop': firstDrop(); break;
    case 'cut': cutHeat(); break;
    case 'resetTimer': if (!S.draft.timer.start || confirm('Reset the timer?')) { S.draft.timer = { start: null, firstDrop: null, cut: null }; S.draft.tFirstDrop = S.draft.tTotal = null; lockOff(); save(); render(); } break;
    case 'save': saveBrew(ds.rate === '1'); break;
    case 'discard': if (confirm('Discard this brew in progress?')) { S.draft = newDraft(); lockOff(); save(); render(); } break;
    case 'edit': { const b = S.brews.find(x => x.id === ds.id); ui.modal = { type: 'brew', obj: clone(b) }; renderModal(); break; }
    case 'del': if (confirm('Delete this brew?')) { S.brews = S.brews.filter(b => b.id !== ds.id); save(); render(); toast('Deleted'); } break;
    case 'mClose': ui.modal = null; renderModal(); break;
    case 'mSave': saveModal(); break;
    case 'beanNew': ui.modal = { type: 'bean', isNew: true, obj: { id: uid(), roaster: '', name: '', roastLevel: 'Medium', roastDate: dayStr(new Date()), process: null, active: !S.beans.length } }; renderModal(); break;
    case 'beanEdit': ui.modal = { type: 'bean', obj: clone(beanById(ds.id)) }; renderModal(); break;
    case 'beanActive': S.beans.forEach(b => b.active = b.id === ds.id); save(); render(); toast('Active bag set'); break;
    case 'potNew': ui.modal = { type: 'pot', isNew: true, obj: { id: uid(), name: '', brand: '', cups: 6, material: 'Aluminum', active: !S.pots.length } }; renderModal(); break;
    case 'potEdit': ui.modal = { type: 'pot', obj: clone(potById(ds.id)) }; renderModal(); break;
    case 'potActive': S.pots.forEach(p => p.active = p.id === ds.id); save(); render(); toast('Active pot set'); break;
    case 'potDel': if (confirm('Delete this pot? Its brews stay in history.')) { S.pots = S.pots.filter(p => p.id !== ds.id); save(); render(); } break;
    case 'beanDel': if (confirm('Delete this bag? Its brews stay in history.')) { S.beans = S.beans.filter(b => b.id !== ds.id); save(); render(); } break;
    case 'seed': seed(); break;
    case 'unseed': if (confirm('Remove all sample brews and the sample bag?')) unseed(); break;
    case 'expJSON': exportJSON(); break;
    case 'expCSV': exportCSV(); break;
    case 'impJSON': $('#importFile').click(); break;
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'importFile') { const f = t.files[0]; if (f) f.text().then(importJSON); t.value = ''; return; }
  if (t.dataset.range) return refresh(t.dataset.scope);
  if (!t.dataset.in) return;
  const o = target(t.dataset.scope), ty = t.dataset.type;
  o[t.dataset.in] = ty === 'num' ? num(t.value) : ty === 'dt' ? new Date(t.value).getTime() : t.value;
  persistScope(t.dataset.scope);
});
document.addEventListener('input', e => {
  const t = e.target; if (!t.dataset.range) return;
  const o = target(t.dataset.scope); o[t.dataset.range] = +t.value; t.style.opacity = 1; persistScope(t.dataset.scope);
});
// Blur number/text field before a button handles the tap so the value commits first.
document.addEventListener('pointerdown', e => { const a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && !e.target.closest('input,textarea,select')) a.blur(); });

if (timerRunning()) lockOn();
render();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
