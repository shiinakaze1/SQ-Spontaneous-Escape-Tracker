// Filters, map wiring, destination panel and route table.

import {
  PROMO, SIN, DESTINATIONS, ROUTES,
  CABINS, AIRLINES, formatDays
} from '../data/escapes.js';
import { WorldMap } from './map.js';

const $ = sel => document.querySelector(sel);
const n = v => v.toLocaleString('en-US');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
                'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_SHORT = (MONTHS[PROMO.travelMonth - 1] || '').slice(0, 3);
const REGIONS = ['South East Asia', 'North Asia', 'West Asia', 'South West Pacific', 'Europe', 'USA'];
const CABIN_RANK = { J: 3, W: 2, Y: 1 };

// Spread over an empty array gives -Infinity, so guard the bounds: between
// rounds ROUTES really is empty.
const MAX_MILES = ROUTES.length ? Math.max(...ROUTES.map(r => r.miles)) : 0;
const MIN_MILES = ROUTES.length ? Math.min(...ROUTES.map(r => r.miles)) : 0;

// A round stops being useful the moment its booking window shuts, which happens
// before the travel month begins \u2014 not when travel ends. Past that point every
// fare here is unbuyable, so the page says so rather than showing prices nobody
// can act on. The date is tested in the browser as well as in the updater,
// because the cron runs once a day and the window can close hours before it
// next fires.
const bookCloseAt = PROMO.bookClose ? Date.parse(PROMO.bookClose + 'T23:59:59+08:00') : NaN;
const DORMANT = PROMO.status === 'ended'
  || ROUTES.length === 0
  || (!Number.isNaN(bookCloseAt) && Date.now() > bookCloseAt);

const DIR_LABEL = { out: 'From Singapore', in: 'To Singapore', '5th': 'Other sectors' };

/**
 * The airlines this round actually prices, in the order the chips appear.
 *
 * Read from the fares rather than from AIRLINES, which always lists both.
 * The updater can be told to skip Scoot (`includeScoot` in its config,
 * which is what the Scoot web search costs most of a run), and when it is,
 * a Scoot filter is an option that returns nothing. Driving the chips off
 * the data means turning Scoot back on brings its filter back by itself,
 * with no change here.
 */
const AIRLINES_PRESENT = Object.keys(AIRLINES).filter(code => ROUTES.some(r => r.airline === code));

const defaults = () => ({
  cabins:   { Y: true, W: true, J: true },
  airlines: { SQ: true, TR: true },
  dirs:     { out: true, in: true, '5th': true },
  region: 'all',
  maxMiles: MAX_MILES,
  balance: 0,          // KrisFlyer miles in hand; 0 means "don't ask"
  onDate: '',
  q: '',
  sortKey: 'miles',
  sortAsc: true,
  selected: null
});

let state = defaults();
let map;

// ---------------------------------------------------------------------------
// filtering
// ---------------------------------------------------------------------------

/** Day of the travel month the viewer picked, or null for "any date". */
function pickedDay() {
  if (!state.onDate) return null;
  const [y, m, d] = state.onDate.split('-').map(Number);
  if (y !== PROMO.travelYear || m !== PROMO.travelMonth) return null;
  return d;
}

/**
 * Every fare that survives the filters, optionally ignoring one of them.
 *
 * `except` is what makes the cascade work. To label the cabin chips honestly
 * we need to know how many fares each cabin *would* give, so the cabin filter
 * has to be lifted while the rest stay on. Counting with it still applied
 * would just report what is already on screen, and every unpicked option
 * would read zero.
 */
function filtered(except = null) {
  const day = pickedDay();
  const q = state.q.trim().toLowerCase();
  return ROUTES.filter(r =>
    (except === 'cabin'   || state.cabins[r.cabin]) &&
    (except === 'airline' || state.airlines[r.airline]) &&
    (except === 'dir'     || state.dirs[r.dir]) &&
    (except === 'region'  || state.region === 'all' || r.region === state.region) &&
    r.miles <= state.maxMiles &&
    (state.balance === 0 || r.miles <= state.balance) &&
    (day === null || !r.blackoutSet.has(day)) &&
    (!q ||
      r.city.toLowerCase().includes(q) ||
      r.country.toLowerCase().includes(q) ||
      r.code.toLowerCase().includes(q) ||
      r.flights.toLowerCase().includes(q))
  );
}

/** Which quick pick, if any, describes the cabins currently switched on. */
function activeQuick() {
  const on = ['Y', 'W', 'J'].filter(c => state.cabins[c]);
  if (on.length === 3) return 'all';
  if (on.length === 1) return on[0];
  return null;          // two of three: no single quick pick says that
}

/**
 * How many filters the panel is holding, for the badge on its closed state.
 *
 * Cabin counts only when the quick picker above the map cannot express it:
 * "Business" is already lit up there, so counting it here too would read as
 * two filters where there is one.
 */
function activeFilterCount() {
  const d = defaults();
  let set = 0;
  if (activeQuick() === null) set++;
  if (!Object.keys(d.airlines).every(k => state.airlines[k])) set++;
  if (!Object.keys(d.dirs).every(k => state.dirs[k])) set++;
  if (state.region !== 'all') set++;
  if (state.maxMiles < MAX_MILES) set++;
  if (state.balance > 0) set++;
  if (state.onDate) set++;
  if (state.q.trim()) set++;
  return set;
}

/** Cheapest round trip, when both legs of a destination are discounted. */
function returnTrip(rows) {
  const out = rows.filter(r => r.dir === 'out');
  const back = rows.filter(r => r.dir === 'in');
  if (!out.length || !back.length) return null;
  return Math.min(...out.map(r => r.miles)) + Math.min(...back.map(r => r.miles));
}

// ---------------------------------------------------------------------------
// render
// ---------------------------------------------------------------------------

function render() {
  const rows = filtered();
  const byCode = new Map();
  for (const r of rows) {
    if (!byCode.has(r.code)) byCode.set(r.code, []);
    byCode.get(r.code).push(r);
  }

  renderCascade();
  renderTiles(rows, byCode);
  map.update(byCode, markerInfo);
  renderTable(rows);
  renderPanel(byCode);
  syncControls();

  $('#count').innerHTML = rows.length === ROUTES.length
    ? `All <b>${n(ROUTES.length)}</b> fares to <b>${n(byCode.size)}</b> destinations`
    : `<b>${n(rows.length)}</b> of ${n(ROUTES.length)} fares &middot; <b>${n(byCode.size)}</b> destinations`;
}

/**
 * Re-label every categorical filter with what is still reachable, and bar the
 * options that lead nowhere.
 *
 * Dead options are struck through rather than removed. Someone who picks Scoot
 * should be able to see that Scoot has no Business fares; a chip that silently
 * disappeared would read as a bug.
 */
/**
 * Hide the filters this round has no use for. Runs once: the dataset does
 * not change while the page is open.
 */
function setupFacets() {
  for (const b of document.querySelectorAll('[data-airline]')) {
    const present = AIRLINES_PRESENT.includes(b.dataset.airline);
    b.hidden = !present;
    // A restored session from a round that had Scoot could carry TR switched
    // off. With no Scoot fares that filters nothing, but it would still show
    // on the Filters badge as a filter the viewer cannot see or clear.
    if (!present) state.airlines[b.dataset.airline] = true;
  }
  // One airline left means the filter can only ever be "all of them".
  $('#airgroup').hidden = AIRLINES_PRESENT.length < 2;

  $('#discounts').textContent = discountLine();
}

/** "Saver awards at 30% off on Singapore Airlines and 15% off on Scoot". */
function discountLine() {
  const parts = AIRLINES_PRESENT
    .map(code => ({ pct: PROMO.discount?.[code] ?? 0, name: AIRLINES[code]?.name ?? code }))
    .filter(a => a.pct > 0)
    .sort((a, b) => b.pct - a.pct)
    .map(a => `${a.pct}% off on ${a.name}`);

  if (!parts.length) return 'Saver awards at a discount';
  const joined = parts.length === 1
    ? parts[0]
    : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
  return `Saver awards at ${joined}`;
}

function renderCascade() {
  const tally = (rows, key) => {
    const m = new Map();
    for (const r of rows) m.set(r[key], (m.get(r[key]) || 0) + 1);
    return m;
  };

  const byCabin   = tally(filtered('cabin'), 'cabin');
  const byAirline = tally(filtered('airline'), 'airline');
  const byDir     = tally(filtered('dir'), 'dir');
  const byRegion  = tally(filtered('region'), 'region');
  const anyCabin  = filtered('cabin').length;

  const mark = (btn, count) => {
    btn.querySelector('.cnt').textContent = n(count);
    btn.disabled = count === 0;
  };

  for (const b of document.querySelectorAll('[data-cabin]'))   mark(b, byCabin.get(b.dataset.cabin) || 0);
  for (const b of document.querySelectorAll('[data-airline]')) mark(b, byAirline.get(b.dataset.airline) || 0);
  for (const b of document.querySelectorAll('[data-dir]'))     mark(b, byDir.get(b.dataset.dir) || 0);
  for (const b of document.querySelectorAll('[data-quick]')) {
    mark(b, b.dataset.quick === 'all' ? anyCabin : (byCabin.get(b.dataset.quick) || 0));
  }

  // The region list is rebuilt only when its labels actually change, so that
  // typing in another field does not reset an open dropdown.
  const opts = [['all', `All regions (${n(filtered('region').length)})`]].concat(
    REGIONS.filter(rg => DESTINATIONS.some(d => d.region === rg))
      .map(rg => [rg, `${rg} (${n(byRegion.get(rg) || 0)})`]));
  const sig = opts.map(o => o.join('\u0000')).join('|') + '|' + state.region;
  const sel = $('#region');
  if (sel.dataset.sig !== sig) {
    sel.innerHTML = opts.map(([v, label]) =>
      `<option value="${esc(v)}"${
        (v === 'all' || v === state.region || byRegion.get(v)) ? '' : ' disabled'
      }>${esc(label)}</option>`).join('');
    sel.dataset.sig = sig;
  }
  sel.value = state.region;

  // What the balance buys, said in the same terms as the table below it.
  $('#balnote').innerHTML = state.balance > 0
    ? `<b>${n(new Set(filtered().map(r => r.code)).size)}</b> destinations bookable `
      + `with <b>${n(state.balance)}</b> miles.`
    : 'Leave blank to see every fare.';
}

function renderTiles(rows, byCode) {
  const cheapest = rows.length ? rows.reduce((a, b) => (b.miles < a.miles ? b : a)) : null;
  const best = rows.length ? rows.reduce((a, b) => (b.saved > a.saved ? b : a)) : null;

  const close = new Date(PROMO.bookClose + 'T23:59:59+08:00');
  const days = Math.ceil((close - Date.now()) / 86400000);

  const tiles = [
    state.balance > 0
      ? { k: 'Within your balance', v: n(byCode.size),
          note: `destinations \u00b7 ${n(state.balance)} miles in hand` }
      : { k: 'Destinations', v: n(byCode.size), note: `${n(rows.length)} priced fares` },
    cheapest
      ? { k: 'Cheapest fare', v: n(cheapest.miles), note: `${cheapest.dirLabel} \u00b7 ${cheapest.cabinName}` }
      : { k: 'Cheapest fare', v: '\u2014', note: 'No fares match' },
    best
      ? { k: 'Biggest saving', v: n(best.saved), note: `${best.city} \u00b7 ${best.cabinName}` }
      : { k: 'Biggest saving', v: '\u2014', note: '' },
    state.balance > 0
      ? { k: 'Fares in reach', v: n(rows.length), note: `of ${n(ROUTES.length)} in the round` }
      : { k: 'Travel window', v: `1\u201331 ${MONTH_SHORT}`, note: String(PROMO.travelYear) },
    {
      k: 'Booking closes',
      v: days > 0 ? `${days} day${days === 1 ? '' : 's'}` : 'Closed',
      note: days > 0 ? `31 Dec, 11.59pm SGT` : `Closed 31 Dec ${new Date(PROMO.bookClose).getFullYear()}`,
      cls: days <= 0 ? 'crit' : days <= 3 ? 'warn' : ''
    }
  ];

  $('#tiles').innerHTML = tiles.map(t => `
    <div class="tile">
      <span class="v"${t.cls === 'crit' ? ' style="color:var(--crit)"' : t.cls === 'warn' ? ' style="color:var(--warn)"' : ''}>${t.v}</span>
      <span class="k">${t.k}</span>
      ${t.note ? `<span class="n">${t.note}</span>` : ''}
    </div>`).join('');
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function blackoutHtml(r) {
  const day = pickedDay();
  if (!r.blackoutDays.length) return '<span class="d none">None \u2014 all month</span>';
  const txt = formatDays(r.blackoutDays, MONTH_SHORT);
  const hit = day !== null && r.blackoutSet.has(day);
  return `<span class="d">${esc(txt)}</span>${hit ? ' <strong>(includes your date)</strong>' : ''}`;
}

// ---- destination panel ----

function renderPanel(byCode) {
  const box = $('#panel');
  const code = state.selected;

  if (!code || !byCode.has(code)) {
    box.innerHTML = `
      <p class="empty">
        <strong>Pick a destination</strong>
        Click any dot on the map, or any row in the table, to see its tier, miles
        cost, direction of travel and blackout dates.
      </p>`;
    map.drawArcs([]);
    return;
  }

  const rows = byCode.get(code);
  const dest = rows[0].dest;
  const groups = ['out', 'in', '5th']
    .map(dir => [dir, rows.filter(r => r.dir === dir)])
    .filter(([, rs]) => rs.length);

  // With a balance entered, the single most useful number is whether you can
  // get home again: two affordable one-ways do not make an affordable return.
  const rt = returnTrip(rows);
  const short = rt !== null && state.balance > 0 ? rt - state.balance : 0;
  const rtrip = rt === null ? '' : `
    <p class="rtrip${state.balance > 0 ? (short <= 0 ? ' ok' : ' short') : ''}">
      <span class="t">Cheapest return</span>
      <b>${n(rt)}</b> miles${state.balance > 0
        ? (short <= 0
            ? ` <span class="tag">within your balance</span>`
            : ` <span class="tag">${n(short)} miles short</span>`)
        : ''}
    </p>`;

  box.innerHTML = `
    <div class="phead">
      <h3>${esc(dest.city)}</h3>
      <p class="meta">${esc(dest.country)} &middot; ${esc(dest.region)}
        <span class="code">${esc(dest.code)}</span></p>
    </div>
    ${rtrip}
    ${groups.map(([dir, rs]) => `
      <div class="leg">
        <p class="dir">${dir === 'out'
            ? 'Singapore <span class="ar">\u2192</span> ' + esc(dest.city)
            : dir === 'in'
              ? esc(dest.city) + ' <span class="ar">\u2192</span> Singapore'
              : esc(rs[0].from.city) + ' <span class="ar">\u2192</span> ' + esc(dest.city)}</p>
        ${rs.slice().sort((a, b) => CABIN_RANK[b.cabin] - CABIN_RANK[a.cabin] || a.miles - b.miles)
            .map(fareHtml).join('')}
      </div>`).join('')}`;

  map.drawArcs(rows.map(r => ({ from: r.from, to: r.to, dir: r.dir })));
}

function fareHtml(r) {
  return `
    <div class="fare c-${r.cabin}">
      <div class="r1">
        <span class="cab">${esc(r.cabinName)}</span>
        <span class="mi">${n(r.miles)} <span style="font-weight:400;font-size:.72em;color:var(--ink-3)">miles</span></span>
      </div>
      <div class="r2">
        <span class="op${r.airline === 'TR' ? ' tr' : ''}">${esc(r.airlineName)}</span>
        <span class="was">${n(r.saver)}</span>
        <span class="save">\u2212${n(r.saved)} (${r.pct}%)</span>
      </div>
      <p class="bo"><span class="t">Blackout</span><br>${blackoutHtml(r)}</p>
      <p class="fl"><span class="t">Eligible flights</span><br>${esc(r.flights)}</p>
    </div>`;
}

// ---- table ----

const COLUMNS = [
  { key: 'city',      label: 'Destination', sort: r => r.city },
  { key: 'region',    label: 'Region',      sort: r => r.region },
  { key: 'dir',       label: 'Direction',   sort: r => r.dirLabel },
  { key: 'cabin',     label: 'Cabin',       sort: r => CABIN_RANK[r.cabin] },
  { key: 'airline',   label: 'Operated by', sort: r => r.airlineName },
  { key: 'miles',     label: 'Escape miles', sort: r => r.miles, right: true },
  { key: 'saver',     label: 'Usual saver', sort: r => r.saver, right: true },
  { key: 'saved',     label: 'You save',    sort: r => r.saved, right: true },
  { key: 'open',      label: 'Open days',   sort: r => r.openDays, right: true },
  { key: 'blackout',  label: 'Blackout dates', sort: r => r.blackoutDays.length },
  { key: 'flights',   label: 'Eligible flights', sort: r => r.flights }
];

function renderTable(rows) {
  const col = COLUMNS.find(c => c.key === state.sortKey) || COLUMNS[5];
  const sorted = rows.slice().sort((a, b) => {
    const x = col.sort(a), y = col.sort(b);
    const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return (state.sortAsc ? c : -c) || a.city.localeCompare(b.city) || a.miles - b.miles;
  });

  $('#thead').innerHTML = '<tr>' + COLUMNS.map(c =>
    `<th class="sortable${c.right ? ' r' : ''}" data-key="${c.key}" scope="col"
         aria-sort="${state.sortKey === c.key ? (state.sortAsc ? 'ascending' : 'descending') : 'none'}">${c.label}${
      state.sortKey === c.key ? ` <span class="ind">${state.sortAsc ? '\u25b2' : '\u25bc'}</span>` : ''
    }</th>`).join('') + '</tr>';

  const day = pickedDay();

  $('#tbody').innerHTML = sorted.length ? sorted.map(r => `
    <tr data-code="${r.code}" class="${r.code === state.selected ? 'hit' : ''}">
      <td class="city">${esc(r.city)}<span class="co">${esc(r.country)} \u00b7 ${esc(r.code)}</span></td>
      <td class="region">${esc(r.region)}</td>
      <td class="dir">${r.dir === 'out'
          ? 'Singapore <span class="ar">\u2192</span> ' + esc(r.city)
          : r.dir === 'in'
            ? esc(r.city) + ' <span class="ar">\u2192</span> Singapore'
            : esc(r.from.city) + ' <span class="ar">\u2192</span> ' + esc(r.city)}</td>
      <td><span class="cabtag ${r.cabin}">${esc(r.cabinName)}</span></td>
      <td>${esc(r.airlineName)}</td>
      <td class="r mi">${n(r.miles)}</td>
      <td class="r was">${n(r.saver)}</td>
      <td class="r save">${n(r.saved)}</td>
      <td class="r open">${r.openDays}/${PROMO.travelDays}</td>
      <td class="bo${r.blackoutDays.length ? '' : ' none'}">${
        r.blackoutDays.length ? esc(formatDays(r.blackoutDays, MONTH_SHORT)) : 'None'
      }${day !== null && r.blackoutSet.has(day) ? ' <strong>\u2190 your date</strong>' : ''}</td>
      <td class="fl">${esc(r.flights)}</td>
    </tr>`).join('')
    : `<tr><td colspan="${COLUMNS.length}" class="nores">No fares match these filters. Try widening the miles cap or clearing the date.</td></tr>`;

  $('#nores').hidden = sorted.length > 0;
}

// ---------------------------------------------------------------------------
// controls
// ---------------------------------------------------------------------------

function syncControls() {
  const quick = activeQuick();
  for (const b of document.querySelectorAll('[data-quick]')) {
    b.setAttribute('aria-pressed', String(b.dataset.quick === quick));
  }
  for (const b of document.querySelectorAll('[data-cabin]')) b.setAttribute('aria-pressed', state.cabins[b.dataset.cabin]);
  for (const b of document.querySelectorAll('[data-airline]')) b.setAttribute('aria-pressed', state.airlines[b.dataset.airline]);
  for (const b of document.querySelectorAll('[data-dir]')) b.setAttribute('aria-pressed', state.dirs[b.dataset.dir]);
  $('#region').value = state.region;
  $('#maxmiles').value = state.maxMiles;
  $('#maxmilesv').textContent = state.maxMiles >= MAX_MILES ? 'Any' : n(state.maxMiles) + ' max';
  $('#ondate').value = state.onDate;
  $('#q').value = state.q;

  // Reformatting mid-keystroke would move the caret, so the balance box is
  // left alone while it has focus and tidied up on the way out.
  const bal = $('#balance');
  if (document.activeElement !== bal) bal.value = state.balance ? n(state.balance) : '';

  const set = activeFilterCount();
  const badge = $('#filbadge');
  badge.textContent = String(set);
  badge.hidden = set === 0;
  $('#filtoggle').setAttribute('aria-label', set ? `Filters \u2014 ${set} set` : 'Filters');
}

function wire() {
  const touch = () => { render(); save(); };

  // The panel opens closed, so the map and the picker above it are the first
  // things on screen rather than nine rows of controls. Deliberately not part
  // of the saved state: "Reset filters" should not slam the panel shut while
  // someone is still working inside it.
  const body = $('#filterbody');
  const toggle = $('#filtoggle');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!open));
    body.hidden = open;
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('.chip, .segbtn');
    if (!b || b.disabled) return;

    // One cabin at a time: a quick pick sets the cabin filter outright rather
    // than toggling into it, so it can never end up combined with another.
    if (b.dataset.quick) {
      const k = b.dataset.quick;
      state.cabins = k === 'all'
        ? { Y: true, W: true, J: true }
        : { Y: k === 'Y', W: k === 'W', J: k === 'J' };
      touch();
      return;
    }

    if (b.dataset.cabin)   state.cabins[b.dataset.cabin]     = !state.cabins[b.dataset.cabin];
    if (b.dataset.airline) state.airlines[b.dataset.airline] = !state.airlines[b.dataset.airline];
    if (b.dataset.dir)     state.dirs[b.dataset.dir]         = !state.dirs[b.dataset.dir];
    touch();
  });

  $('#region').addEventListener('change', e => { state.region = e.target.value; touch(); });
  $('#maxmiles').addEventListener('input', e => { state.maxMiles = +e.target.value; touch(); });
  $('#ondate').addEventListener('input', e => { state.onDate = e.target.value; touch(); });

  $('#balance').addEventListener('input', e => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
    state.balance = digits ? parseInt(digits, 10) : 0;
    touch();
  });
  $('#balance').addEventListener('blur', () => {
    $('#balance').value = state.balance ? n(state.balance) : '';
  });
  $('#q').addEventListener('input', e => { state.q = e.target.value; touch(); });

  $('#reset').addEventListener('click', () => {
    const sel = state.selected;
    state = defaults();
    state.selected = sel;
    map.reset();
    touch();
  });

  $('#thead').addEventListener('click', e => {
    const th = e.target.closest('th[data-key]');
    if (!th) return;
    const col = COLUMNS.find(c => c.key === th.dataset.key);
    if (state.sortKey === col.key) state.sortAsc = !state.sortAsc;
    else { state.sortKey = col.key; state.sortAsc = !col.right || col.key === 'miles' || col.key === 'saver'; }
    touch();
  });

  $('#tbody').addEventListener('click', e => {
    const tr = e.target.closest('tr[data-code]');
    if (!tr) return;
    map.select(tr.dataset.code);
    $('#mapsec').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

// ---------------------------------------------------------------------------
// keep filters across a republish (which reloads every open page)
// ---------------------------------------------------------------------------

function save() { window.claude?.hot?.snapshot?.(() => state); }

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

/**
 * How a destination's dot should look, given the fares that passed the filter.
 * Colour is the best cabin still on offer, size the number of fares, so the
 * map always describes what you are actually looking at.
 */
function markerInfo(routes) {
  const best = routes.reduce((a, r) => (CABIN_RANK[r.cabin] > CABIN_RANK[a] ? r.cabin : a), 'Y');
  const cheap = Math.min(...routes.map(r => r.miles));
  const city = routes[0].city;
  return {
    cabin: best,
    r: Math.min(7.5, 2.6 + Math.sqrt(routes.length) * 1.35),
    tip: `${city} \u00b7 from ${n(cheap)} miles \u00b7 ${routes.length} fare${routes.length === 1 ? '' : 's'}`
  };
}

/**
 * The page between rounds: no map, no filters, no table \u2014 just which round
 * ended, when the next one is due, and a way through to the official page.
 *
 * The dates are worked out from today rather than from the data file, because
 * by this point the file has deliberately been emptied.
 */
function renderDormant() {
  document.body.classList.add('is-dormant');
  for (const sel of ['#summarysec', '#filtersec', '#mapsec', '#tablesec',
                     '#termshead', '#terms', '#compiledline']) {
    const el = $(sel);
    if (el) el.hidden = true;
  }

  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nextCycle = `${MONTHS[next.getMonth()]} ${next.getFullYear()}`;
  const thisMonth = MONTHS[now.getMonth()];
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  const long = iso => new Date(iso + 'T00:00:00')
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  const cleared = PROMO.status === 'ended';
  const lastCycle = PROMO.lastCycle || (cleared ? null : PROMO.cycle) || null;
  const lastClose = PROMO.lastBookClose || (cleared ? null : PROMO.bookClose) || null;

  // header
  const cycle = $('#cycle');
  cycle.textContent = 'No round open';
  cycle.classList.add('quiet');
  $('.sub').textContent = 'Singapore Airlines publishes KrisFlyer Spontaneous Escapes in '
    + 'monthly rounds, and none is on sale at the moment. The next one is expected '
    + 'later this month.';
  $('#dlbig').textContent = 'Nothing to book';
  $('#dlwhen').textContent = `next round due by ${lastDay} ${thisMonth}`;
  $('#deadline').classList.remove('urgent', 'soon');
  $('#deadline').classList.add('quiet');

  // card
  $('#dormlede').innerHTML = lastCycle && lastClose
    ? `The <b>${esc(lastCycle)}</b> round closed for booking on <b>${esc(long(lastClose))}</b>, `
      + 'and Singapore Airlines has not published the next one yet. Its fares have been '
      + 'cleared from this page because none of them can be booked any more.'
    : 'No round has been published yet. This page fills in as soon as one appears.';

  $('#dormlast').textContent = lastCycle || '\u2014';
  $('#dormlastn').textContent = lastClose ? `closed ${long(lastClose)}` : 'none on record';
  $('#dormnext').textContent = nextCycle;
  $('#dormnextn').textContent = `usually published 15\u2013${lastDay} ${thisMonth}`;
  $('#dormcheck').textContent = cleared && PROMO.compiled
    ? `fares cleared ${long(PROMO.compiled)}`
    : 'the next round lands here on its own';

  const src = PROMO.sourceUrl
    || 'https://www.singaporeair.com/en_UK/sg/ppsclub-krisflyer/krisflyer-spontaneous-escapes/';
  $('#dormlink').href = src;
  $('#srclink').href = src;
  $('#dormant').hidden = false;

  addEventListener('claude:export', e => e.detail.setRows?.('#routes', []));
}

function start(restored) {
  if (DORMANT) { renderDormant(); return; }

  if (restored && restored.cabins) {
    state = Object.assign(defaults(), restored);
    state.cabins = Object.assign(defaults().cabins, restored.cabins);
    state.airlines = Object.assign(defaults().airlines, restored.airlines);
    state.dirs = Object.assign(defaults().dirs, restored.dirs);
  }

  // header + static copy
  $('#cycle').textContent = PROMO.cycle;
  $('#travelwin').textContent = `travel 1\u2013${PROMO.travelDays} ${MONTH_SHORT} ${PROMO.travelYear}`;
  $('#ondate').min = PROMO.travelFrom;
  $('#ondate').max = PROMO.travelTo;
  $('#ondate').value = '';
  $('#maxmiles').max = MAX_MILES;
  $('#maxmiles').min = MIN_MILES;
  $('#maxmiles').step = 25;
  $('#terms').innerHTML = PROMO.terms.map(t => `<li>${esc(t)}</li>`).join('');
  $('#srclink').href = PROMO.sourceUrl;
  $('#compiled').textContent = new Date(PROMO.compiled + 'T00:00:00')
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  const close = new Date(PROMO.bookClose + 'T23:59:59+08:00');
  const days = Math.ceil((close - Date.now()) / 86400000);
  const dl = $('#deadline');
  $('#dlbig').textContent = days > 0 ? `${days} day${days === 1 ? '' : 's'} left` : 'Booking closed';
  $('#dlwhen').textContent = days > 0
    ? `to book \u2014 closes 31 Dec, 11.59pm SGT`
    : `this cycle closed on 31 Dec`;
  dl.classList.toggle('urgent', days <= 0);
  dl.classList.toggle('soon', days > 0 && days <= 3);

  map = new WorldMap($('#mapbox'), {
    hub: SIN,
    onSelect: code => { state.selected = code; render(); save(); },
    onBlank: () => { state.selected = null; map.clearSelection(); render(); save(); }
  });
  map.setHome([SIN, ...DESTINATIONS]);
  map.setDestinations(DESTINATIONS);
  map.reset();

  setupFacets();
  wire();
  render();

  // Exporting the page to Markdown should hand over every fare, not just the
  // rows that pass the current filters.
  addEventListener('claude:export', e => {
    e.detail.setRows('#routes', ROUTES.map(r => ({
      Destination: r.city,
      Country: r.country,
      Airport: r.code,
      Region: r.region,
      Direction: r.dirLabel,
      Cabin: r.cabinName,
      'Operated by': r.airlineName,
      'Escape miles': n(r.miles),
      'Usual saver miles': n(r.saver),
      'You save': n(r.saved) + ` (${r.pct}%)`,
      'Blackout dates': r.blackoutDays.length ? formatDays(r.blackoutDays, MONTH_SHORT) : 'None',
      'Open days': `${r.openDays}/${PROMO.travelDays}`,
      'Eligible flights': r.flights
    })));
  });
}

if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start({});
