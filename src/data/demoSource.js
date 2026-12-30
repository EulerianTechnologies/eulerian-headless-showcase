import { normalizeQuery } from './query.js';
import { checkScope, PAGE_REPORT } from './scope.js';
import { bucketOf, bucketsIn, sortRows } from './rows.js';

// Demo source: computes any neutral query in JavaScript from public/demo-data/visits.json, one
// row per visit with its pages, sales, leads and time on page (see tools/make-demo-data.pl).
// Counting follows Eulerian's rules (src/data/scope.js), so the demo answers exactly what live
// mode can, page report included.

const VISIT_DIMS = ['channel', 'source', 'campaign', 'device', 'browser', 'os', 'country', 'city'];

export { bucketOf } from './rows.js';

// --- Decoding ---

/** Turns visits.json into flat typed arrays once, so each query is a tight loop. */
export function decode(raw) {
	const n = raw.rows.length;
	const col = Object.fromEntries(raw.columns.map((c, i) => [c, i]));
	const dims = {};
	for (const d of ['date', ...VISIT_DIMS]) dims[d] = new Int32Array(n);
	const visitor = new Int32Array(n);
	const hitStart = new Int32Array(n + 1);
	let hits = 0;
	for (const r of raw.rows) hits += r[col.pages].length;
	const hitPage = new Int32Array(hits);
	const hitSale = new Float64Array(hits); // cents, 0 when the hit carries no sale
	const hitSales = new Int32Array(hits); // number of sales on the hit
	const hitLead = new Float64Array(hits);
	const hitLeads = new Int32Array(hits);
	const hitTime = new Float64Array(hits); // seconds on page

	let h = 0;
	raw.rows.forEach((r, i) => {
		for (const d of ['date', ...VISIT_DIMS]) dims[d][i] = r[col[d]];
		visitor[i] = r[col.visitor];
		hitStart[i] = h;
		r[col.times].forEach((t, k) => (hitTime[h + k] = t));
		for (const p of r[col.pages]) hitPage[h++] = p;
		for (const [at, cents] of r[col.sales]) {
			hitSale[hitStart[i] + at] += cents;
			hitSales[hitStart[i] + at]++;
		}
		for (const [at, cents] of r[col.leads]) {
			hitLead[hitStart[i] + at] += cents;
			hitLeads[hitStart[i] + at]++;
		}
	});
	hitStart[n] = h;

	const dict = { ...raw.dict };
	// Month and day number per date index: unique visitors are bound to the calendar month.
	const monthOf = dict.date.map((d) => +d.slice(0, 4) * 12 + +d.slice(5, 7));
	return { n, dims, visitor, hitStart, hitPage, hitSale, hitSales, hitLead, hitLeads, hitTime, dict, groupOf: raw.page_group_of, monthOf };
}

// --- Aggregation ---

function matcher(values, f) {
	const wanted = new Set(f.op === 'in' || f.op === 'nin' ? f.value : [f.value]);
	const keep = f.op === 'eq' || f.op === 'in';
	// Precompute per dictionary index so the row loop is a single array lookup.
	return values.map((v) => wanted.has(v) === keep);
}

const newAcc = () => ({ visits: 0, hits: 0, bounces: 0, time: 0, sales: 0, cents: 0, leads: 0, leadCents: 0, entrances: 0, exits: 0, users: null, daily: null, lastVisit: -1 });

const FORMULAS = {
	sessions: (a) => a.visits,
	pageviews: (a) => a.hits,
	users: (a) => a.users.size,
	daily_users: (a) => a.daily.size,
	// Page report: bounces are single-page visits counted on their entry page, so a page's bounce
	// rate is bounces / entrances; site-wide, every visit has one entrance.
	bounce_rate: (a) => (a.entrances ? a.bounces / a.entrances : null),
	avg_time_on_page: (a) => (a.hits ? a.time / a.hits : null),
	pages_per_session: (a) => (a.visits ? a.hits / a.visits : null),
	conversions: (a) => a.sales,
	// Money is summed in integer cents, then converted, so totals never drift.
	revenue: (a) => a.cents / 100,
	conversion_rate: (a) => (a.visits ? a.sales / a.visits : null),
	avg_order_value: (a) => (a.sales ? a.cents / 100 / a.sales : null),
	leads: (a) => a.leads,
	lead_revenue: (a) => a.leadCents / 100,
	entrances: (a) => a.entrances,
	exits: (a) => a.exits,
};

function aggregate(data, q, mode, period) {
	const { dims, dict, hitStart, hitPage, groupOf, visitor, monthOf } = data;
	const needUsers = q.metrics.includes('users');
	const needDaily = q.metrics.includes('daily_users');
	const fresh = () => {
		const a = newAcc();
		if (needUsers) a.users = new Set();
		if (needDaily) a.daily = new Set();
		return a;
	};

	const inPeriod = dict.date.map((d) => d >= period.from && d <= period.to);
	const timed = q.granularity !== 'none';
	const dateLabel = timed ? dict.date.map((d) => bucketOf(d, q.granularity)) : null;

	// Filters by level: visit filters test the visit row, page filters the hit, landing filters the first hit.
	const visitFilters = [];
	const hitFilters = [];
	for (const f of q.filters) {
		if (f.scope === 'visit') {
			// Visits that saw (eq, in) or never saw (neq, nin) a page or page group: test every hit.
			const want = matcher(f.dim === 'page_group' ? dict.page_group : dict.page, { ...f, op: f.op === 'neq' ? 'eq' : f.op === 'nin' ? 'in' : f.op });
			visitFilters.push({ anyHit: want, group: f.dim === 'page_group', keep: f.op === 'eq' || f.op === 'in' });
		} else if (f.dim === 'page' || f.dim === 'landing_page') {
			(f.dim === 'page' ? hitFilters : visitFilters).push({ entry: f.dim === 'landing_page', ok: matcher(dict.page, f) });
		} else if (f.dim === 'page_group') {
			hitFilters.push({ ok: matcher(dict.page_group, f), group: true });
		} else visitFilters.push({ col: dims[f.dim], ok: matcher(dict[f.dim], f) });
	}
	const hitPasses = (h) => hitFilters.every((f) => f.ok[f.group ? groupOf[hitPage[h]] : hitPage[h]]);

	// Grouping: value index of each dimension for a visit (and hit, in hit mode).
	const valueOf = (d, i, h) => {
		if (d === 'page') return hitPage[h];
		if (d === 'page_group') return groupOf[hitPage[h]];
		if (d === 'landing_page') return hitPage[hitStart[i]];
		return dims[d][i];
	};
	const dictOf = (d) => (d === 'landing_page' ? dict.page : dict[d]);

	const total = fresh();
	const groups = new Map();
	const groupFor = (i, h) => {
		const parts = q.dimensions.map((d) => valueOf(d, i, h));
		if (timed) parts.unshift(dateLabel[dims.date[i]]);
		const key = parts.join('|');
		let acc = groups.get(key);
		if (!acc) {
			acc = fresh();
			acc.dims = [...(timed ? [dateLabel[dims.date[i]]] : []), ...q.dimensions.map((d) => dictOf(d)[valueOf(d, i, h)] ?? null)];
			groups.set(key, acc);
		}
		return acc;
	};
	const countVisitor = (acc, i) => {
		const di = dims.date[i];
		if (acc.users) acc.users.add(monthOf[di] * 1e7 + visitor[i]);
		if (acc.daily) acc.daily.add(di * 1e7 + visitor[i]);
	};
	const addVisit = (acc, i) => {
		const first = hitStart[i];
		const last = hitStart[i + 1] - 1;
		acc.visits++;
		acc.hits += last - first + 1;
		for (let h = first; h <= last; h++) {
			acc.sales += data.hitSales[h];
			acc.cents += data.hitSale[h];
			acc.leads += data.hitLeads[h];
			acc.leadCents += data.hitLead[h];
		}
		countVisitor(acc, i);
	};
	const addHit = (acc, i, h) => {
		acc.hits++;
		if (acc.lastVisit !== i) {
			// scopehit: a visit counts once per row, however many matching hits it has.
			acc.lastVisit = i;
			acc.visits++;
			countVisitor(acc, i);
		}
		if (h === hitStart[i]) acc.entrances++;
		if (h === hitStart[i + 1] - 1) acc.exits++;
		if (h === hitStart[i] && hitStart[i + 1] - hitStart[i] === 1) acc.bounces++;
		acc.time += data.hitTime[h];
		acc.sales += data.hitSales[h];
		acc.cents += data.hitSale[h];
		acc.leads += data.hitLeads[h];
		acc.leadCents += data.hitLead[h];
	};

	for (let i = 0; i < data.n; i++) {
		if (!inPeriod[dims.date[i]]) continue;
		let pass = true;
		for (const f of visitFilters) {
			if (f.anyHit) {
				let seen = false;
				for (let h = hitStart[i]; h < hitStart[i + 1] && !seen; h++) seen = f.anyHit[f.group ? groupOf[hitPage[h]] : hitPage[h]];
				if (seen !== f.keep) {
					pass = false;
					break;
				}
				continue;
			}
			if (!(f.entry ? f.ok[hitPage[hitStart[i]]] : f.ok[f.col[i]])) {
				pass = false;
				break;
			}
		}
		if (!pass) continue;

		// Page report and page dimensions both count hit by hit.
		if (mode === 'hit' || mode === 'page') {
			for (let h = hitStart[i]; h < hitStart[i + 1]; h++) {
				if (!hitPasses(h)) continue;
				addHit(total, i, h);
				addHit(groupFor(i, h), i, h);
			}
		} else {
			addVisit(total, i);
			addVisit(groupFor(i, -1), i);
		}
	}

	// A plain time series gets every bucket of the period, zero-filled, so charts stay continuous.
	if (timed && !q.dimensions.length) {
		for (const b of bucketsIn(period, q.granularity)) {
			if (!groups.has(b)) groups.set(b, Object.assign(fresh(), { dims: [b] }));
		}
	}

	const outDims = [...(timed ? ['date'] : []), ...q.dimensions];
	const finish = (acc) => Object.fromEntries(q.metrics.map((m) => [m, FORMULAS[m](acc)]));
	let rows = [...groups.values()].map((acc) => ({
		...Object.fromEntries(outDims.map((d, i) => [d, acc.dims[i]])),
		...finish(acc),
	}));
	rows = sortRows(rows, q.sort);
	// The page report returns at most 50 rows by page (totals come from a query without pages).
	const cap = mode === 'page' && q.dimensions.length ? PAGE_REPORT.maxRows : Infinity;
	rows = rows.slice(0, Math.min(q.limit ?? Infinity, cap));
	return { rows, totals: finish(total) };
}

// --- Loading ---

function defaultLoad(file) {
	return fetch(`${import.meta.env.BASE_URL}demo-data/${file}`).then((r) => {
		if (!r.ok) throw new Error(`Could not load demo data ${file}: HTTP ${r.status}`);
		return r.json();
	});
}

/**
 * @param {{ load?: (file: string) => Promise<any> }} [options]
 *   `load` reads a file under public/demo-data/. Tests pass a filesystem loader.
 */
export function createDemoSource({ load = defaultLoad } = {}) {
	const cache = new Map(); // file → Promise, so each file is fetched once and only when needed
	const get = (file) => {
		if (!cache.has(file)) {
			const p = load(file);
			p.catch(() => cache.delete(file)); // allow a retry after a failed fetch
			cache.set(file, p);
		}
		return cache.get(file);
	};
	let visits = null;
	const data = () => (visits ??= get('visits.json').then(decode)).catch((e) => {
		visits = null;
		throw e;
	});

	return {
		id: 'demo',

		async query(neutralQuery) {
			const q = normalizeQuery(neutralQuery);
			const mode = checkScope(q);
			const d = await data();
			const main = aggregate(d, q, mode, q.period);
			const result = {
				columns: [
					...(q.granularity !== 'none' ? [{ id: 'date', kind: 'dimension' }] : []),
					...q.dimensions.map((id) => ({ id, kind: 'dimension' })),
					...q.metrics.map((id) => ({ id, kind: 'metric' })),
				],
				rows: main.rows,
				totals: main.totals,
				meta: { source: 'demo', query: q, request: null, scope: mode },
			};
			if (q.compare) result.compare = aggregate(d, q, mode, q.compare);
			return result;
		},

		/** Whether this source can answer a query, without running it (FreeformTable greys out the rest). */
		supports(neutralQuery) {
			try {
				checkScope(normalizeQuery(neutralQuery));
				return true;
			} catch {
				return false;
			}
		},

		/** Dataset description and generator-side totals (anatomy page, tests). */
		meta: () => get('meta.json'),

		/** One page (1-based) of the synthetic session log, newest first. */
		sessions: (page) => get(`sessions/page-${String(page).padStart(3, '0')}.json`),
	};
}

export const demoSource = createDemoSource();
