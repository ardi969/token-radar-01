// Token Radar — the board page.
//
// Reads window.RADAR (written by main.ts from the snapshot), renders the
// ranked board with search, category filter, pre-token / live tabs and
// sortable columns, and opens a detail view per protocol. The page never
// fetches anything: all of its data ships in data.js beside it.

const DATA = window.RADAR || null;

// ---------------------------------------------------------------- formatting

function fmtUsd(value) {
  return '$' + Math.round(value).toLocaleString('en-US');
}

function fmtCompact(value) {
  if (value >= 1e9) return '$' + (value / 1e9).toFixed(2) + 'B';
  if (value >= 1e6) return '$' + (value / 1e6).toFixed(1) + 'M';
  if (value >= 1e3) return '$' + (value / 1e3).toFixed(1) + 'K';
  return fmtUsd(value);
}

function fmtPct(value) {
  if (value === null || value === undefined) return '—';
  return (value > 0 ? '+' : '') + value.toFixed(1) + '%';
}

function fmtAge(days) {
  if (days === null || days === undefined) return '—';
  if (days >= 365) return (days / 365).toFixed(1) + 'y';
  return days + 'd';
}

function esc(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------------------------------------------------------------- state

const state = {
  q: '',
  category: 'All categories',
  tab: 'pre',
  sort: 'rank',
  dir: 1,
  selected: null,
};

const grid = document.querySelector('#grid');
const countEl = document.querySelector('#count');
const searchEl = document.querySelector('#q');
const categoryEl = document.querySelector('#category');
const tabPre = document.querySelector('#tab-pre');
const tabLive = document.querySelector('#tab-live');
const dialogEl = document.querySelector('#detail');

function rowsForTab() {
  return state.tab === 'live' ? DATA.live : DATA.rows;
}

function valueOf(row) {
  return state.tab === 'live' ? row.mcap_usd : row.implied_value_usd;
}

// ---------------------------------------------------------------- hash

function readHash() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  state.q = params.get('q') || '';
  state.category = params.get('category') || 'All categories';
  state.selected = params.get('p') || null;
}

function writeHash() {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.category !== 'All categories') params.set('category', state.category);
  if (state.selected) params.set('p', state.selected);
  const hash = params.toString();
  history.replaceState(null, '', hash ? '#' + hash : window.location.pathname);
}

// ---------------------------------------------------------------- filtering

function visibleRows() {
  const needle = state.q.trim().toLowerCase();
  let rows = rowsForTab().filter((row) => {
    if (state.category !== 'All categories' && (row.category || 'Uncategorised') !== state.category) return false;
    if (needle && !row.name.toLowerCase().includes(needle) && !row.slug.toLowerCase().includes(needle)) return false;
    return true;
  });
  const key = state.sort;
  const dir = state.dir;
  const pick = (row) => {
    if (key === 'name') return row.name.toLowerCase();
    if (key === 'tvl') return row.tvl_usd;
    if (key === 'change') return row.change_7d === null ? -Infinity : row.change_7d;
    if (key === 'age') return row.age_days === null ? -Infinity : row.age_days;
    if (key === 'value') return valueOf(row);
    return row.rank;
  };
  rows = rows.slice().sort((a, b) => {
    const va = pick(a);
    const vb = pick(b);
    if (va < vb) return -1 * dir;
    if (va > vb) return 1 * dir;
    return a.slug < b.slug ? -1 : 1;
  });
  return rows;
}

// ---------------------------------------------------------------- table

const COLUMNS = [
  { key: 'rank', label: 'Rank', cls: 'num' },
  { key: 'name', label: 'Protocol', cls: '' },
  { key: 'category', label: 'Category', cls: '', sortable: false },
  { key: 'tvl', label: 'TVL', cls: 'num' },
  { key: 'change', label: '7d', cls: 'num' },
  { key: 'age', label: 'Age', cls: 'num' },
  { key: 'value', label: 'Implied value', cls: 'num' },
];

function renderHead() {
  const valueLabel = state.tab === 'live' ? 'Market cap' : 'Implied value';
  const head = document.querySelector('#grid thead');
  head.innerHTML = '<tr>' + COLUMNS.map((col) => {
    const label = col.key === 'value' ? valueLabel : col.label;
    const sortable = col.sortable !== false;
    const arrow = sortable && state.sort === col.key ? (state.dir === 1 ? ' ▲' : ' ▼') : '';
    return '<th class="' + col.cls + (sortable ? ' sortable' : '') + '" data-sort="' + col.key + '">' +
      esc(label) + arrow + '</th>';
  }).join('') + '</tr>';
}

function renderTable() {
  renderHead();
  const rows = visibleRows();
  const body = document.querySelector('#grid tbody');
  if (rows.length === 0) {
    body.innerHTML = '<tr><td class="empty" colspan="7">No protocols match this filter.</td></tr>';
  } else {
    body.innerHTML = rows.map((row) => {
      const growth = row.change_7d;
      const growthCls = growth === null ? '' : growth >= 0 ? 'growth up' : 'growth down';
      const chains = row.chains.slice(0, 3).join(', ');
      return '<tr data-slug="' + esc(row.slug) + '">' +
        '<td class="rank num">' + row.rank + '</td>' +
        '<td class="name">' + esc(row.name) + '<small>' + esc(row.slug) + ' · ' + esc(chains) + '</small></td>' +
        '<td>' + esc(row.category || 'Uncategorised') + '</td>' +
        '<td class="num">' + fmtCompact(row.tvl_usd) + '</td>' +
        '<td class="num ' + growthCls + '">' + fmtPct(growth) + '</td>' +
        '<td class="num">' + fmtAge(row.age_days) + '</td>' +
        '<td class="value num">' + fmtCompact(valueOf(row)) + '</td>' +
        '</tr>';
    }).join('');
  }
  const total = rowsForTab().length;
  const noun = state.tab === 'live' ? 'live protocols' : 'pre-token protocols';
  countEl.textContent = rows.length === total
    ? total + ' ' + noun + ' — ranked by ' + (state.tab === 'live' ? 'market cap' : 'implied value') + '.'
    : rows.length + ' of ' + total + ' ' + noun + ' match.';
}

// ---------------------------------------------------------------- controls

function fillCategorySelect() {
  const names = new Set();
  for (const row of DATA.rows) names.add(row.category || 'Uncategorised');
  for (const row of DATA.live) names.add(row.category || 'Uncategorised');
  const options = ['All categories'].concat([...names].sort());
  categoryEl.innerHTML = options.map((name) =>
    '<option value="' + esc(name) + '"' + (name === state.category ? ' selected' : '') + '>' + esc(name) + '</option>'
  ).join('');
  if (!options.includes(state.category)) {
    state.category = 'All categories';
    categoryEl.value = 'All categories';
  }
}

function setTab(tab) {
  state.tab = tab;
  tabPre.classList.toggle('on', tab === 'pre');
  tabLive.classList.toggle('on', tab === 'live');
  tabPre.setAttribute('aria-selected', tab === 'pre' ? 'true' : 'false');
  tabLive.setAttribute('aria-selected', tab === 'live' ? 'true' : 'false');
  renderTable();
}

searchEl.addEventListener('input', () => {
  state.q = searchEl.value;
  writeHash();
  renderTable();
});

categoryEl.addEventListener('change', () => {
  state.category = categoryEl.value;
  writeHash();
  renderTable();
});

tabPre.addEventListener('click', () => setTab('pre'));
tabLive.addEventListener('click', () => setTab('live'));

grid.addEventListener('click', (event) => {
  const th = event.target.closest('th.sortable');
  if (th) {
    const key = th.getAttribute('data-sort');
    if (state.sort === key) {
      state.dir = -state.dir;
    } else {
      state.sort = key;
      state.dir = key === 'name' ? 1 : -1;
      if (key === 'rank') state.dir = 1;
    }
    renderTable();
    return;
  }
  const tr = event.target.closest('tr[data-slug]');
  if (tr) openDetail(tr.getAttribute('data-slug'));
});

// ---------------------------------------------------------------- detail

function findRow(slug) {
  const pre = DATA.rows.find((row) => row.slug === slug);
  if (pre) return { row: pre, live: false };
  const live = DATA.live.find((row) => row.slug === slug);
  if (live) return { row: live, live: true };
  return null;
}

// Recompute a row's implied value from the model constants and the row's
// own multipliers, the same arithmetic main.ts ran. The board and the page
// should agree exactly.
function recomputeImplied(row) {
  const model = DATA.model;
  const raw = model.power_coefficient *
    row.tvl_usd ** model.power_exponent *
    row.category_multiplier * row.growth_multiplier * row.maturity_multiplier;
  return Math.max(1, Math.round(raw));
}

function stepParts(step) {
  const cut = step.indexOf(' Cost: ');
  if (cut === -1) return { action: step, cost: '' };
  return { action: step.slice(0, cut), cost: step.slice(cut + 1) };
}

function openDetail(slug) {
  const found = findRow(slug);
  if (!found) return;
  const row = found.row;
  state.selected = slug;
  writeHash();

  const chains = row.chains.join(', ');
  const meta = esc(row.category || 'Uncategorised') + ' · ' + esc(chains);
  let inner = '<div class="detail-body">' +
    '<button class="detail-close" data-close>Close ✕</button>' +
    '<h2>' + esc(row.name) + '</h2>' +
    '<p class="detail-sub">Rank ' + row.rank + ' · ' + meta + '</p>' +
    '<dl class="kv">' +
    '<div><dt>TVL</dt><dd>' + fmtUsd(row.tvl_usd) + '</dd></div>' +
    '<div><dt>7-day growth</dt><dd>' + fmtPct(row.change_7d) + '</dd></div>' +
    '<div><dt>Age</dt><dd>' + fmtAge(row.age_days) + '</dd></div>' +
    '<div><dt>Listed</dt><dd>' + esc(row.listed_at || 'unknown') + '</dd></div>' +
    '</dl>';

  if (found.live) {
    inner += '<section class="range"><h3>Market cap — a fact, not an estimate</h3>' +
      '<p class="range-centre">This protocol’s token already trades: market cap <strong>' +
      fmtUsd(row.mcap_usd) + '</strong>. It is shown apart from the board because the ' +
      'board ranks protocols that record no token.</p></section>';
  } else {
    const recomputed = recomputeImplied(row);
    const matches = recomputed === row.implied_value_usd;
    inner += '<section class="range"><h3>Implied value range</h3>' +
      '<div class="range-track"><div class="range-fill"></div><div class="range-mark" style="left:50%"></div></div>' +
      '<div class="range-labels"><span>' + fmtCompact(row.implied_low_usd) + '</span>' +
      '<span class="mid">' + fmtCompact(row.implied_value_usd) + ' central</span>' +
      '<span>' + fmtCompact(row.implied_high_usd) + '</span></div>' +
      '<p class="range-centre">Central estimate <strong>' + fmtUsd(row.implied_value_usd) +
      '</strong> — between ' + fmtUsd(row.implied_low_usd) + ' and ' + fmtUsd(row.implied_high_usd) +
      '. The range is 8x either way because the fit’s residual spread is about 8x.</p>' +
      '<dl class="kv">' +
      '<div><dt>Category ×</dt><dd>' + row.category_multiplier.toFixed(2) + '</dd></div>' +
      '<div><dt>Growth ×</dt><dd>' + row.growth_multiplier.toFixed(2) + '</dd></div>' +
      '<div><dt>Maturity ×</dt><dd>' + row.maturity_multiplier.toFixed(2) + '</dd></div>' +
      '</dl>' +
      '<p class="recompute ' + (matches ? 'ok' : 'bad') + '">Recomputed in this page from the model constants: ' +
      fmtUsd(recomputed) + ' — ' + (matches ? 'matches the board.' : 'does NOT match the board.') + '</p>' +
      '</section>' +
      '<section class="explain"><h3>Why this number</h3><p>' + esc(row.explanation) + '</p></section>';
  }

  // Farm steps ride along in the board data; live rows carry none.
  const steps = found.live ? null : row.farm_steps;
  if (steps) {
    inner += '<section class="steps"><h3>Farm plan — 7 steps</h3><ol>' +
      steps.map((step) => {
        const parts = stepParts(step);
        return '<li><b>' + esc(parts.action) + '</b>' +
          (parts.cost ? '<span class="cost">' + esc(parts.cost) + '</span>' : '') + '</li>';
      }).join('') + '</ol></section>';
  }

  inner += '</div>';
  dialogEl.innerHTML = inner;
  if (!dialogEl.open) dialogEl.showModal();
}

dialogEl.addEventListener('click', (event) => {
  if (event.target.closest('[data-close]')) {
    state.selected = null;
    writeHash();
    dialogEl.close();
  }
});

dialogEl.addEventListener('close', () => {
  if (state.selected) {
    state.selected = null;
    writeHash();
  }
});

// ---------------------------------------------------------------- panels

function renderFitPanel() {
  const fit = DATA.fit;
  const factor = Math.exp(fit.residual_sd).toFixed(1);
  const bandRows = fit.band_medians.map((band) =>
    '<tr><td>' + esc(band.band) + '</td><td class="num">' +
    (band.median === null ? '—' : band.median.toFixed(4)) + '</td><td class="num">' + band.n + '</td></tr>'
  ).join('');
  const catRows = DATA.categories.map((cat) =>
    '<tr><td>' + esc(cat.category) + '</td><td class="num">' + cat.count + '</td>' +
    '<td class="num">' + fmtCompact(cat.median_tvl_usd) + '</td><td>' + esc(cat.top_protocol) + '</td></tr>'
  ).join('');
  document.querySelector('#fit-panel').innerHTML =
    '<h2>How the fit was made</h2>' +
    '<p>Fitted at run time from this snapshot alone: ordinary least squares of log market cap ' +
    'on log TVL across <b>' + fit.n + '</b> protocols that trade with a positive market cap. ' +
    'The fit gives <code>mcap = ' + fit.coefficient.toFixed(1) + ' × TVL^' + fit.exponent.toFixed(4) + '</code>, ' +
    'with a residual log standard deviation of <b>' + fit.residual_sd.toFixed(2) + '</b> — a spread of about ' +
    '<b>' + factor + 'x</b>, which is why every estimate is shown as a range of 8x either way.</p>' +
    '<p>Median mcap/TVL falls as protocols get bigger, which is why the curve is a power law and not a flat ratio:</p>' +
    '<table><thead><tr><th>TVL band</th><th class="num">Median mcap / TVL</th><th class="num">Traded</th></tr></thead>' +
    '<tbody>' + bandRows + '</tbody></table>' +
    '<p style="margin-top:14px">Board rows by category — median TVL and the top protocol in each:</p>' +
    '<table><thead><tr><th>Category</th><th class="num">Rows</th><th class="num">Median TVL</th><th>Top protocol</th></tr></thead>' +
    '<tbody>' + catRows + '</tbody></table>';
}

function renderModelPanel() {
  const model = DATA.model;
  document.querySelector('#model-panel').innerHTML =
    '<h2>The model</h2>' +
    '<p class="formula">implied = ' + model.power_coefficient + ' × TVL^' + model.power_exponent +
    ' × category × growth × maturity</p>' +
    '<p>Category compares a protocol with traded protocols in its own TVL band (only when its category ' +
    'has at least 4 traded peers, clamped to 0.5–2.0). Growth is the 7-day TVL change clamped to ' +
    model.growth_floor + '%…+' + model.growth_cap + '% and weighted at ' + model.growth_weight +
    '. Maturity runs from ' + model.maturity_floor + ' for a new protocol to 1.00 at ' +
    model.maturity_days + ' days; an unknown age counts as ' + model.unknown_age_days + ' days.</p>' +
    '<p>Snapshot date: <b>' + esc(DATA.as_of) + '</b>. The watchlist floor is ' + fmtUsd(DATA.floor_usd) +
    '; the board holds all ' + DATA.watchlist_size + ' watchlist protocols plus the 160 largest pre-token ' +
    'protocols below the floor, ' + DATA.rows.length + ' rows in all.</p>' +
    '<p class="note">No protocol name is special-cased anywhere in this model: every number follows from ' +
    'the snapshot’s own figures. A protocol “records no token” when its DefiLlama record carries no ' +
    'CoinGecko id or symbol — the record can miss a token that exists, so check before you deposit.</p>';
}

// ---------------------------------------------------------------- init

function init() {
  if (!DATA) {
    document.querySelector('#board').innerHTML =
      '<p class="note">No radar data loaded: data.js is missing.</p>';
    return;
  }
  readHash();
  searchEl.value = state.q;
  fillCategorySelect();
  renderFitPanel();
  renderModelPanel();
  renderTable();
  if (state.selected) openDetail(state.selected);
}

init();
