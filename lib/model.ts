// Token Radar — model radar-2.
//
// The implied value of a protocol that records no token, fitted from the
// snapshot itself. A log-log (power-law) fit of market cap on TVL across
// the protocols that already trade gives the base curve; three small
// adjustments then bend it for the protocol's own category, its seven-day
// TVL growth and how long it has run. Nothing here names a protocol: every
// number comes from the snapshot's own figures at run time.

export const MODEL_VERSION = 'radar-2';

// The fitted curve and the adjustment knobs, all in one place so the
// dashboard can print them and the page can recompute from them.
export const MODEL_CONSTANTS = {
  power_coefficient: 1058,
  power_exponent: 0.522,
  growth_weight: 0.25,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.85,
  maturity_range: 0.15,
  maturity_days: 1095,
  unknown_age_days: 365,
  range_factor: 8,
};

// TVL bands used for the category adjustment: a protocol is compared with
// the token-bearing protocols in its own size band, never with giants.
export const TVL_BANDS = [
  { label: '$5-50M', low: 5000000, high: 50000000 },
  { label: '$50-200M', low: 50000000, high: 200000000 },
  { label: '$200M-1B', low: 200000000, high: 1000000000 },
  { label: '$1B+', low: 1000000000, high: Number.POSITIVE_INFINITY },
];

// A name ending in a version marker (a space, then V2, v2, 2.0 or the like)
// is a versioned product, not a fresh protocol.
export const VERSION_MARKER = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BandMedian {
  band: string;
  median: number | null;
  n: number;
}

export interface CategoryMedian {
  category: string;
  n: number;
  median: number;
}

export interface FitReport {
  coefficient: number;
  exponent: number;
  intercept: number;
  residual_sd: number;
  n: number;
  band_medians: BandMedian[];
  category_medians: CategoryMedian[];
}

// Everything the scoring pass needs, computed once per snapshot: the
// runtime fit, the per-band medians and the per-category medians.
export interface ModelContext {
  asOf: string;
  floor: number;
  fit: FitReport;
  bandMedians: (number | null)[];
  categoryMedians: Map<string, { n: number; median: number }>;
}

export interface ModelBreakdown {
  power_coefficient: number;
  power_exponent: number;
  category_multiplier: number;
  growth_pct: number | null;
  growth_multiplier: number;
  maturity_multiplier: number;
  age_days: number | null;
  implied_low_usd: number;
  implied_high_usd: number;
}

// One ranked pre-token protocol, as the board and the page both read it.
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  category_multiplier: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  explanation: string;
  farm_steps: string[];
}

export interface BoardRow extends RadarRow {
  farm_steps: string[];
  model: ModelBreakdown;
}

// One protocol whose token already trades, shown apart from the board.
export interface LiveRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number;
  listed_at: string | null;
  age_days: number | null;
}

export interface CategorySummary {
  category: string;
  count: number;
  median_tvl_usd: number;
  top_protocol: string;
}

export interface RadarData {
  model: {
    version: string;
    power_coefficient: number;
    power_exponent: number;
    growth_weight: number;
    growth_floor: number;
    growth_cap: number;
    maturity_floor: number;
    maturity_range: number;
    maturity_days: number;
    unknown_age_days: number;
    range_factor: number;
  };
  as_of: string;
  floor_usd: number;
  watchlist_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  fit: FitReport;
  categories: CategorySummary[];
}

// ---------------------------------------------------------------- parsing

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bad(message: string): never {
  throw new SnapshotError(message);
}

function checkProtocol(raw: unknown, index: number): Protocol {
  if (!isRecord(raw)) bad(`protocols[${index}] is not an object`);
  const needStr = (key: string): string => {
    const v = raw[key];
    if (typeof v !== 'string' || v.length === 0) bad(`protocols[${index}].${key} must be a non-empty string`);
    return v;
  };
  const needNumOrNull = (key: string): number | null => {
    const v = raw[key];
    if (v === null) return null;
    if (typeof v !== 'number' || !Number.isFinite(v)) bad(`protocols[${index}].${key} must be a number or null`);
    return v;
  };
  const needStrOrNull = (key: string): string | null => {
    const v = raw[key];
    if (v === null) return null;
    if (typeof v !== 'string') bad(`protocols[${index}].${key} must be a string or null`);
    return v;
  };
  const chainsRaw = raw.chains;
  if (!Array.isArray(chainsRaw) || chainsRaw.some((c) => typeof c !== 'string')) {
    bad(`protocols[${index}].chains must be an array of strings`);
  }
  const tvl = raw.tvl_usd;
  if (typeof tvl !== 'number' || !Number.isFinite(tvl) || tvl < 0) {
    bad(`protocols[${index}].tvl_usd must be a non-negative number`);
  }
  return {
    slug: needStr('slug'),
    name: needStr('name'),
    category: needStrOrNull('category'),
    chains: chainsRaw as string[],
    tvl_usd: tvl,
    change_7d: needNumOrNull('change_7d'),
    mcap_usd: needNumOrNull('mcap_usd'),
    listed_at: needStrOrNull('listed_at'),
    gecko_id: needStrOrNull('gecko_id'),
    symbol: needStrOrNull('symbol'),
  };
}

// Read a snapshot's JSON text and check its shape. Anything off throws
// SnapshotError; a good file keeps all ten protocol fields.
export function parseSnapshot(text: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    bad('snapshot is not valid JSON');
  }
  if (!isRecord(parsed)) bad('snapshot must be a JSON object');
  if (typeof parsed.as_of !== 'string' || parsed.as_of.length === 0) bad('snapshot.as_of must be a string');
  if (typeof parsed.source !== 'string') bad('snapshot.source must be a string');
  if (typeof parsed.floor_usd !== 'number' || !Number.isFinite(parsed.floor_usd) || parsed.floor_usd <= 0) {
    bad('snapshot.floor_usd must be a positive number');
  }
  if (!Array.isArray(parsed.protocols)) bad('snapshot.protocols must be an array');
  if (!Array.isArray(parsed.watchlist) || parsed.watchlist.some((s) => typeof s !== 'string')) {
    bad('snapshot.watchlist must be an array of strings');
  }
  return {
    as_of: parsed.as_of,
    source: parsed.source,
    floor_usd: parsed.floor_usd,
    protocols: parsed.protocols.map((p, i) => checkProtocol(p, i)),
    watchlist: parsed.watchlist as string[],
  };
}

// ---------------------------------------------------------------- small maths

function clampNum(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] as number;
  return ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

function dayNumber(dateText: string): number {
  const parts = dateText.split('-').map((s) => Number(s));
  return Date.UTC(parts[0] as number, (parts[1] as number) - 1, parts[2] as number);
}

// Whole days from the day DefiLlama began tracking a protocol to the
// snapshot's date; null when the listing day is unknown.
export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const days = Math.floor((dayNumber(asOf) - dayNumber(listedAt)) / 86400000);
  return Math.max(0, days);
}

function bandIndex(tvl: number): number {
  for (let i = 0; i < TVL_BANDS.length; i++) {
    if (tvl < (TVL_BANDS[i] as { high: number }).high) return i;
  }
  return TVL_BANDS.length - 1;
}

// Compact dollars for prose: 2,754,000,000 becomes $2.75B.
function compactUsd(value: number): string {
  if (value >= 1000000000) return `$${(value / 1000000000).toFixed(2)}B`;
  if (value >= 1000000) return `$${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `$${(value / 1000).toFixed(1)}K`;
  return `$${Math.round(value)}`;
}

// ---------------------------------------------------------------- the fit

// Ordinary least squares on log market cap against log TVL, over the
// protocols that trade with a positive market cap, plus the band and
// category medians the adjustments read. Everything is recomputed from the
// snapshot on every run, so the numbers the dashboard prints are the
// numbers this snapshot supports.
export function fitReport(snapshot: Snapshot): FitReport {
  const traded = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const xs = traded.map((p) => Math.log(p.tvl_usd));
  const ys = traded.map((p) => Math.log(p.mcap_usd as number));
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += ((xs[i] as number) - meanX) ** 2;
    sxy += ((xs[i] as number) - meanX) * ((ys[i] as number) - meanY);
  }
  const exponent = sxy / sxx;
  const intercept = meanY - exponent * meanX;
  let squared = 0;
  for (let i = 0; i < n; i++) {
    const residual = (ys[i] as number) - (intercept + exponent * (xs[i] as number));
    squared += residual * residual;
  }
  const residualSd = Math.sqrt(squared / Math.max(1, n - 2));

  const bandMedians: BandMedian[] = TVL_BANDS.map((band, i) => {
    const ratios = traded
      .filter((p) => bandIndex(p.tvl_usd) === i)
      .map((p) => (p.mcap_usd as number) / p.tvl_usd);
    return { band: band.label, median: medianOf(ratios), n: ratios.length };
  });

  const byCategory = new Map<string, number[]>();
  for (const p of traded) {
    if (p.category === null) continue;
    const list = byCategory.get(p.category) ?? [];
    list.push((p.mcap_usd as number) / p.tvl_usd);
    byCategory.set(p.category, list);
  }
  const categoryMedians: CategoryMedian[] = [...byCategory.entries()]
    .map(([category, ratios]) => ({ category, n: ratios.length, median: medianOf(ratios) as number }))
    .sort((a, b) => b.n - a.n || a.category.localeCompare(b.category));

  return {
    coefficient: Math.exp(intercept),
    exponent,
    intercept,
    residual_sd: residualSd,
    n,
    band_medians: bandMedians,
    category_medians: categoryMedians,
  };
}

export function modelContext(snapshot: Snapshot): ModelContext {
  const fit = fitReport(snapshot);
  const categoryMedians = new Map<string, { n: number; median: number }>();
  for (const entry of fit.category_medians) {
    categoryMedians.set(entry.category, { n: entry.n, median: entry.median });
  }
  return {
    asOf: snapshot.as_of,
    floor: snapshot.floor_usd,
    fit,
    bandMedians: fit.band_medians.map((b) => b.median),
    categoryMedians,
  };
}

// ---------------------------------------------------------------- adjustments

// How a protocol's category trades against its own size band: the median
// mcap/TVL of its category over the median of its TVL band, clamped to
// [0.5, 2.0]. Categories with fewer than four traded protocols, or no
// category at all, get no adjustment.
export function categoryMultiplier(ctx: ModelContext, category: string | null, tvl: number): number {
  if (category === null) return 1;
  const entry = ctx.categoryMedians.get(category);
  if (!entry || entry.n < 4) return 1;
  const bandMedian = ctx.bandMedians[bandIndex(tvl)];
  if (bandMedian === null || bandMedian === undefined || bandMedian <= 0) return 1;
  return clampNum(entry.median / bandMedian, 0.5, 2.0);
}

// Seven-day TVL growth bends the estimate a little: the growth is clamped
// to [-60, +120] per cent and weighted at 0.25, so it can never flip a
// ranking on its own. Unknown growth counts as zero.
export function growthMultiplier(change7d: number | null): number {
  const growth = change7d === null
    ? 0
    : clampNum(change7d, MODEL_CONSTANTS.growth_floor, MODEL_CONSTANTS.growth_cap);
  return 1 + (growth / 100) * MODEL_CONSTANTS.growth_weight;
}

// Age bends the estimate a little too: 0.85 for a brand-new protocol,
// rising to 1.00 at three years. Unknown age counts as one year.
export function maturityMultiplier(age: number | null): number {
  const days = age === null ? MODEL_CONSTANTS.unknown_age_days : age;
  const capped = Math.min(days, MODEL_CONSTANTS.maturity_days);
  return MODEL_CONSTANTS.maturity_floor + (capped / MODEL_CONSTANTS.maturity_days) * MODEL_CONSTANTS.maturity_range;
}

// The central implied value: the power law, bent by the three adjustments.
export function impliedValue(proto: Protocol, ctx: ModelContext): number {
  const age = ageDays(proto.listed_at, ctx.asOf);
  const raw =
    MODEL_CONSTANTS.power_coefficient *
    proto.tvl_usd ** MODEL_CONSTANTS.power_exponent *
    categoryMultiplier(ctx, proto.category, proto.tvl_usd) *
    growthMultiplier(proto.change_7d) *
    maturityMultiplier(age);
  return Math.max(1, Math.round(raw));
}

// The full scoring of one protocol: implied value, its range, and every
// multiplier that produced it.
export function scoreProtocol(proto: Protocol, ctx: ModelContext): BoardRow {
  const age = ageDays(proto.listed_at, ctx.asOf);
  const catMult = categoryMultiplier(ctx, proto.category, proto.tvl_usd);
  const growMult = growthMultiplier(proto.change_7d);
  const matMult = maturityMultiplier(age);
  const implied = impliedValue(proto, ctx);
  const low = Math.max(1, Math.round(implied / MODEL_CONSTANTS.range_factor));
  const high = Math.round(implied * MODEL_CONSTANTS.range_factor);
  const row: BoardRow = {
    rank: 0,
    slug: proto.slug,
    name: proto.name,
    category: proto.category,
    chains: [...proto.chains],
    tvl_usd: proto.tvl_usd,
    change_7d: proto.change_7d,
    mcap_usd: proto.mcap_usd,
    listed_at: proto.listed_at,
    age_days: age,
    implied_value_usd: implied,
    implied_low_usd: low,
    implied_high_usd: high,
    category_multiplier: catMult,
    growth_multiplier: growMult,
    maturity_multiplier: matMult,
    explanation: '',
    farm_steps: [],
    model: {
      power_coefficient: MODEL_CONSTANTS.power_coefficient,
      power_exponent: MODEL_CONSTANTS.power_exponent,
      category_multiplier: catMult,
      growth_pct: proto.change_7d,
      growth_multiplier: growMult,
      maturity_multiplier: matMult,
      age_days: age,
      implied_low_usd: low,
      implied_high_usd: high,
    },
  };
  row.explanation = explainRow(row);
  row.farm_steps = farmSteps(proto, age);
  return row;
}

// Two or three plain sentences saying where one row's number comes from,
// built only from that row's own inputs.
export function explainRow(row: RadarRow): string {
  const base = Math.max(
    1,
    Math.round(MODEL_CONSTANTS.power_coefficient * row.tvl_usd ** MODEL_CONSTANTS.power_exponent),
  );
  const first =
    `${row.name} holds ${compactUsd(row.tvl_usd)} of TVL, so the fitted curve ` +
    `alone (${MODEL_CONSTANTS.power_coefficient} x TVL^${MODEL_CONSTANTS.power_exponent}) puts its token near ${compactUsd(base)}.`;
  const catWord = row.category === null ? 'uncategorised protocols' : `${row.category} protocols`;
  const catNote =
    row.category_multiplier === 1
      ? `Its category (${catWord}) has too few traded peers to adjust, so the category multiplier stays 1.00.`
      : `Traded ${catWord} carry a ${row.category_multiplier.toFixed(2)}x category multiplier against their size band.`;
  const growthWord = row.change_7d === null
    ? 'no seven-day growth was reported'
    : `seven-day growth of ${row.change_7d.toFixed(1)}%`;
  const ageWord = row.age_days === null
    ? 'an unknown age, counted as one year'
    : `${row.age_days} days of history`;
  const third =
    `With ${growthWord} and ${ageWord}, the growth multiplier is ${row.growth_multiplier.toFixed(2)} ` +
    `and the maturity multiplier is ${row.maturity_multiplier.toFixed(2)}, giving a central estimate of ` +
    `${compactUsd(row.implied_value_usd)} inside a ${compactUsd(row.implied_low_usd)} to ` +
    `${compactUsd(row.implied_high_usd)} range.`;
  return `${first} ${catNote} ${third}`;
}

// ---------------------------------------------------------------- board

// A protocol records no token when DefiLlama carries no market cap and no
// CoinGecko id or symbol for it. "Records" is the honest word: the record
// can miss a token that exists.
export function isPreToken(proto: Protocol): boolean {
  return proto.mcap_usd === null && proto.gecko_id === null && proto.symbol === null;
}

// A protocol the radar ranks: pre-token, not a centralised exchange, and
// not a versioned product of something else.
export function isRankable(proto: Protocol): boolean {
  return isPreToken(proto) && proto.category !== 'CEX' && !VERSION_MARKER.test(proto.name);
}

// The on-protocol action for one farm step, picked by matching the
// category's words — never the protocol's name.
function categoryAction(category: string | null): string {
  const words = (category ?? '').toLowerCase();
  if (words.includes('lend') || words.includes('cdp') || words.includes('collateral')) {
    return 'supply USDC to its lending market';
  }
  if (words === 'dexs' || words.includes('yield') || words.includes('leveraged farm')) {
    return 'provide liquidity to its main pool';
  }
  if (words.includes('bridge')) {
    return 'bridge USDC to the chain and use it inside the app';
  }
  if (words.includes('stak') || words.includes('restak')) {
    return 'stake the chain’s staking asset and keep the receipt';
  }
  if (words.includes('perpetual') || words.includes('derivative')) {
    return 'deposit USDC as margin and open one small hedge';
  }
  if (words.includes('prediction')) {
    return 'fund your account and place one market position';
  }
  if (words.includes('curator') || words.includes('allocator')) {
    return 'deposit into one of its vaults and keep the shares';
  }
  if (words.includes('stable')) {
    return 'mint or deposit its stable asset';
  }
  if (words.includes('rwa')) {
    return 'mint its yield-bearing asset and hold it';
  }
  if (words.includes('insurance')) {
    return 'buy cover and keep the policy';
  }
  return 'deposit USDC and keep the position open';
}

// Seven concrete steps for farming one protocol. Every step carries what
// it costs and how long it takes, in the shape "<action> Cost: <cost>.
// Time: <time>." Capital follows TVL; the holding time follows age.
export function farmSteps(proto: Protocol, age: number | null): string[] {
  const capital = proto.tvl_usd >= 5000000000
    ? 250
    : proto.tvl_usd >= 1000000000
      ? 150
      : proto.tvl_usd >= 100000000
        ? 100
        : 50;
  const holdDays = age === null || age >= 365 ? 30 : age < 180 ? 60 : 45;
  return [
    `Check ${proto.name} on its own site and its DefiLlama record first: confirm no token is listed (no CoinGecko id or symbol) before you deposit anything, because this snapshot is frozen 14 Nov 2026 and on-chain facts can change. Cost: free to check. Time: 5 minutes.`,
    `Open a fresh wallet you use only for ${proto.name} and keep its seed phrase offline on paper, never in a screenshot or a chat. Cost: under $3 in gas to fund it. Time: 5 minutes.`,
    `Put $${capital} to work: ${categoryAction(proto.category)} on ${proto.name} and leave the position open. Cost: $${capital} capital plus about $2 gas. Time: 10 minutes.`,
    `Do one qualifying action every week on ${proto.name} — a deposit, borrow, swap or vote — so the wallet stays visibly active. Cost: about $2 gas per week. Time: 10 minutes per week.`,
    `Hold the position for at least ${holdDays} days so your activity spans more than one snapshot window. Cost: nothing extra to hold. Time: ${holdDays} days of holding.`,
    `Before you withdraw, open ${proto.name}’s own points or rewards page and claim only from the link it publishes; never pay a fee to claim a reward. Cost: no fee to check. Time: 10 minutes.`,
    `Write the wallet address, the dates and every transaction hash for ${proto.name} in a farm log you keep yourself. Cost: nothing but the log. Time: 5 minutes.`,
  ];
}

// The board: every watchlist slug, plus the 160 largest pre-token
// protocols below the floor, ranked by implied value, highest first.
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const ctx = modelContext(snapshot);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const picked = new Map<string, Protocol>();
  for (const slug of snapshot.watchlist) {
    const found = bySlug.get(slug);
    if (found) picked.set(slug, found);
  }
  const early = snapshot.protocols
    .filter((p) => isPreToken(p) && p.tvl_usd < snapshot.floor_usd && p.category !== 'CEX' && !VERSION_MARKER.test(p.name))
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, 160);
  for (const proto of early) picked.set(proto.slug, proto);
  const scored = [...picked.values()]
    .map((p) => scoreProtocol(p, ctx))
    .sort((a, b) => b.implied_value_usd - a.implied_value_usd || a.slug.localeCompare(b.slug));
  scored.forEach((row, i) => {
    row.rank = i + 1;
  });
  return scored;
}

// The live view, kept apart from the board: the 24 largest protocols
// whose token already trades, by market cap, shown as fact.
export function liveRows(snapshot: Snapshot): LiveRow[] {
  const ctx = modelContext(snapshot);
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd as number) - (a.mcap_usd as number))
    .slice(0, 24)
    .map((p, i) => ({
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: [...p.chains],
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd as number,
      listed_at: p.listed_at,
      age_days: ageDays(p.listed_at, ctx.asOf),
    }));
}

// A board row stripped to what the page needs.
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: [...row.chains],
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    category_multiplier: row.category_multiplier,
    growth_multiplier: row.growth_multiplier,
    maturity_multiplier: row.maturity_multiplier,
    explanation: row.explanation,
    farm_steps: [...row.farm_steps],
  };
}

// One category's footprint on the board: how many rows, their median TVL
// and the top protocol by implied value.
export function categorySummaries(board: BoardRow[]): CategorySummary[] {
  const groups = new Map<string, BoardRow[]>();
  for (const row of board) {
    const key = row.category ?? 'Uncategorised';
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .map(([category, rows]) => {
      const tvls = rows.map((r) => r.tvl_usd);
      const top = [...rows].sort((a, b) => b.implied_value_usd - a.implied_value_usd)[0] as BoardRow;
      return {
        category,
        count: rows.length,
        median_tvl_usd: medianOf(tvls) as number,
        top_protocol: top.name,
      };
    })
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}

// Everything the dashboard reads: the model, the ranked rows, the live
// view, the fit report and the category summaries.
export function buildRadar(snapshot: Snapshot): RadarData {
  const board = buildBoard(snapshot);
  const ctx = modelContext(snapshot);
  return {
    model: {
      version: MODEL_VERSION,
      power_coefficient: MODEL_CONSTANTS.power_coefficient,
      power_exponent: MODEL_CONSTANTS.power_exponent,
      growth_weight: MODEL_CONSTANTS.growth_weight,
      growth_floor: MODEL_CONSTANTS.growth_floor,
      growth_cap: MODEL_CONSTANTS.growth_cap,
      maturity_floor: MODEL_CONSTANTS.maturity_floor,
      maturity_range: MODEL_CONSTANTS.maturity_range,
      maturity_days: MODEL_CONSTANTS.maturity_days,
      unknown_age_days: MODEL_CONSTANTS.unknown_age_days,
      range_factor: MODEL_CONSTANTS.range_factor,
    },
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    watchlist_size: snapshot.watchlist.length,
    rows: board.map((row) => radarRow(row)),
    live: liveRows(snapshot),
    fit: ctx.fit,
    categories: categorySummaries(board),
  };
}

// The board's own checks: watchlist coverage, ranks 1..N, implied values
// non-increasing and not all equal, farm steps in shape, implied values
// positive integers. The first problem found, or null when the board is
// sound.
export function boardIssue(snapshot: Snapshot, board: BoardRow[]): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `watchlist coverage: missing ${missing.slice(0, 5).join(', ')}`;
  if (new Set(board.map((r) => r.slug)).size !== board.length) return 'board has duplicate slugs';
  const ranks = [...board.map((r) => r.rank)].sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `ranks are not exactly 1..${board.length}`;
  }
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if ((byRank[i] as BoardRow).implied_value_usd > (byRank[i - 1] as BoardRow).implied_value_usd) {
      return `implied value rises from rank ${i} to rank ${i + 1}`;
    }
  }
  if (board.length > 1 && board.every((r) => r.implied_value_usd === board[0]?.implied_value_usd)) {
    return 'all implied values are equal';
  }
  for (const row of board) {
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `${row.slug}: implied value is not a positive integer`;
    }
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug}: ${row.farm_steps.length} farm steps, need 3 to 12`;
    }
    for (const step of row.farm_steps) {
      const trimmed = step.trim();
      if (trimmed.length < 20 || trimmed.length > 600) {
        return `${row.slug}: a farm step is ${trimmed.length} characters, need 20 to 600`;
      }
    }
  }
  return null;
}

// The dashboard's data file: one global, one line, valid JavaScript.
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
