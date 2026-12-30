import { QueryError } from './query.js';
import { checkScope, isAdditive } from './scope.js';
import { bucketOf, bucketsIn, daysIn, sortRows } from './rows.js';

// The only file that knows Eulerian report syntax (flat_aggregate.json, see docs/eulerian-api.md).
// A neutral query becomes one or more flat reports; their answers become one neutral result.
//
// Every KPI comes from the Dimension Explorer reports, so rows and totals are counted the same way
// everywhere; only the page-report metrics (bounce rate, time on page, entrances, exits) do not:
//   rt#deincoming  scope KPIs by lever (media_key), optionally crossed with declared dimensions and
//                  split by device (device segment). Its GLOBAL lever is the site total: KPIs, plain
//                  time series, device breakdowns and every table total come from it. Source
//                  reads one lever at a time, on that lever's publisher path (PUBLISHER_LEVERS).
//   rt#dewebsite   scope KPIs crossed with the site's declared dimensions, without the lever
//   rt#pagetree    page report by page (page-report metrics)
//   rt#website     site-wide page-report metrics (and their totals)
//
// Known API behaviour this file works around:
//   - rt#dewebsite ignores orderBy and limit: rows are sorted and cut here.
//   - A date split (dateScale + dateRangeSplitPerScale) returns one row per value per bucket, in
//     bucket order, with no date column: buckets are matched by position. Weekly splits send
//     weekStart "monday" so the API cuts the same ISO weeks as bucketsIn.
//   - Two date ranges with a split return garbage: each period is its own report.
//   - No report has a total row, except the GLOBAL lever of rt#deincoming (the sum of the levers):
//     a table's total is a second rt#deincoming report without its dimensions (rt#website for the
//     page report), unless the main report already holds it.
//   - rt#deincoming on its default path (levers) must not carry a limit.
//   - The dedimension segment is required with a declared dimension and refused without one; the
//     device segment cannot be combined with it (device then needs to be a declared dimension).

const PAGE_PATH = 'mcWEBSITE[?].mcGLOBALPAGETREE.mcPAGETREE';
const DE_SEGMENT = { name: 'dedimension', type: 'dedimension' };
const DEVICE_SEGMENT = { type: 'device' };
const SCALE = { day: 'D', week: 'W', month: 'M' };
// Date split limits from the Eulerian guide (days, weeks, months).
const SCALE_MAX_DAYS = { day: 90, week: 55 * 7, month: 15 * 30 };

/** Eulerian dimension ids (desource_id, see dictionary/canonical.yml) per neutral dimension, "_s" first. */
export const DESOURCES = Object.freeze({
	page: [1],
	page_group: [2],
	landing_page: [1], // the page dimension, queried with visit-scope KPIs
	country: [28, 53],
	city: [29, 54],
	region: [41, 60],
	device: [30, 55],
	os: [31, 56],
	browser: [32, 57],
	device_model: [33, 58],
	screen_size: [34, 59],
	language: [45, 64],
	order_type: [20],
	payment: [21],
	lead_type: [22],
	product: [10], // productlist, assumed (dictionary/canonical.yml)
});

// Marketing dimensions. Channel is the lever (media_key) of rt#deincoming on its default path.
// Source (publisher_name) never answers next to media_key: publishers only exist below one lever,
// so a source query is one rt#deincoming report per lever on PUBLISHER_LEVERS paths, and each
// report's rows carry the lever they were read under (project owner, Dec 20 2026; rt#publisher has
// its own counters and no lever, see docs/api-server-handoff.md, item 7).
// Campaigns are not offered in live mode.
const MARKETING = Object.freeze({
	channel: { field: 'media_key' },
	source: { field: 'publisher_name' },
});
const LIVE_UNAVAILABLE = ['campaign'];

// Levers that hold publishers → their path code (mcWEBSITE[?].mcDEINCOMING.mcMEDIA{code}.mcPUBLISHER).
// NATURAL, SEARCHENGINE and REFERER have none (engines and referrers are LEVER_PATHS below). An
// unknown code answers one empty-named row with the GLOBAL figures: empty publishers are dropped.
// Levers missing here (custom ones) are not read for source.
const PUBLISHER_LEVERS = Object.freeze({
	SPONSOREDLINK: 'SL',
	MAILING: 'ML',
	AFFILIATION: 'AF',
	PARTNER: 'PT',
	OFFLINE: 'OF',
	SOCIAL: 'SC',
	ADVERTISING: 'AD',
	TRUSTEDFREE: 'TF',
});
const publisherPath = (code) => `mcWEBSITE[?].mcDEINCOMING.mcMEDIA${code}.mcPUBLISHER`;
// Raw bases that do not add up across levers: a visitor reached by two levers counts once in each.
const PER_LEVER_ONLY = ['visitor', 'dvisitor'];

// Dimensions that exist below one lever only: rt#deincoming on that lever's path. Their rows add
// up to the lever, which is their total; orderBy and limit work there (unlike the default path).
// `fields` are read in order and joined (the referrer URL is the domain followed by its path).
const LEVER_PATHS = Object.freeze({
	referrer: { lever: 'REFERER', path: 'mcWEBSITE[?].mcDEINCOMING.mcMEDIARF.mcREFERERDOMAIN', fields: ['refererdomain_name'] },
	referrer_url: { lever: 'REFERER', path: 'mcWEBSITE[?].mcDEINCOMING.mcMEDIARF.mcREFERERDOMAINURI', fields: ['refererdomain_name', 'refererdomainuri_uri'] },
	search_engine: { lever: 'SEARCHENGINE', path: 'mcWEBSITE[?].mcDEINCOMING.mcMEDIASE.mcSEARCHENGINE', fields: ['searchengine_name'] },
	search_keyword: { lever: 'SEARCHENGINE', path: 'mcWEBSITE[?].mcDEINCOMING.mcMEDIASE.mcSEARCHENGINEKEYWORD', fields: ['searchenginekeyword_name'] },
});
// Server-side sort field per metric on a lever path (raw counts only; ratios are sorted here).
const PATH_SORT = { sessions: 'visit', pageviews: 'hit', conversions: 'scartvalid', revenue: 'scartvalidamount', leads: 'estimatevalid', lead_revenue: 'estimatevalidamount' };
// The lever holding the sum of all levers on the default path.
const GLOBAL_LEVER = 'GLOBAL';
/** Eulerian device type name (Phone, Desktop...) → neutral device value (mobile, desktop...). */
const neutralDevice = (name) => {
	const n = String(name).toLowerCase();
	return n === 'phone' ? 'mobile' : n;
};
// Eulerian lever keys → the neutral channel values the skins rename (dictionary, demo data).
// One to one, so no two levers merge into a row (visitors would not add up). Levers missing here
// (custom levers, TRUSTEDFREE...) keep their Eulerian key.
export const CHANNELS = Object.freeze({
	NATURAL: 'Direct',
	SEARCHENGINE: 'SEO',
	SPONSOREDLINK: 'SEA',
	REFERER: 'Referral',
	SOCIALFREE: 'Social',
	SOCIAL: 'Paid Social',
	ADVERTISING: 'Display',
	AFFILIATION: 'Affiliation',
});

const ratio = (a, b) => (b ? a / b : null);

// Per report kind: the raw fields each neutral metric needs, and how the metric is computed from
// them. Money from rt#dewebsite arrives in cents (affinity float100).
const KINDS = {
	pagetree: {
		need: { pageviews: ['hit'], sessions: ['visit'], bounce_rate: ['visitone', 'visitin'], avg_time_on_page: ['duration', 'hit'], entrances: ['visitin'], exits: ['visitout'] },
		calc: {
			pageviews: (b) => b.hit,
			sessions: (b) => b.visit,
			// Bounces are counted on the entry page: a page's bounce rate is over its entrances.
			bounce_rate: (b) => ratio(b.visitone, b.visitin),
			avg_time_on_page: (b) => ratio(b.duration, b.hit),
			entrances: (b) => b.visitin,
			exits: (b) => b.visitout,
		},
	},
	website: {
		need: {
			pageviews: ['hit'], sessions: ['visit'], users: ['visitor'], daily_users: ['dvisitor'], pages_per_session: ['hit', 'visit'],
			bounce_rate: ['visitone', 'visit'], avg_time_on_page: ['duration', 'hit'], entrances: ['visit'], exits: ['visit'],
			conversions: ['realscartvalid'], revenue: ['realscartvalidamount'], conversion_rate: ['realscartvalid', 'visit'],
			avg_order_value: ['realscartvalidamount', 'realscartvalid'], leads: ['realestimatevalid'], lead_revenue: ['realestimatevalidamount'],
		},
		calc: {
			pageviews: (b) => b.hit,
			sessions: (b) => b.visit,
			users: (b) => b.visitor,
			daily_users: (b) => b.dvisitor,
			pages_per_session: (b) => ratio(b.hit, b.visit),
			// Site-wide, every visit has exactly one entrance and one exit.
			bounce_rate: (b) => ratio(b.visitone, b.visit),
			avg_time_on_page: (b) => ratio(b.duration, b.hit),
			entrances: (b) => b.visit,
			exits: (b) => b.visit,
			conversions: (b) => b.realscartvalid,
			revenue: (b) => b.realscartvalidamount,
			conversion_rate: (b) => ratio(b.realscartvalid, b.visit),
			avg_order_value: (b) => ratio(b.realscartvalidamount, b.realscartvalid),
			leads: (b) => b.realestimatevalid,
			lead_revenue: (b) => b.realestimatevalidamount,
		},
	},
	dewebsite: {
		need: {
			sessions: ['visit'], pageviews: ['hit'], users: ['visitor'], daily_users: ['dvisitor'], pages_per_session: ['hit', 'visit'],
			conversions: ['scartvalid'], revenue: ['scartvalidamount'], conversion_rate: ['scartvalid', 'visit'],
			avg_order_value: ['scartvalidamount', 'scartvalid'], leads: ['estimatevalid'], lead_revenue: ['estimatevalidamount'],
		},
		calc: {
			sessions: (b) => b.visit,
			pageviews: (b) => b.hit,
			users: (b) => b.visitor,
			daily_users: (b) => b.dvisitor,
			pages_per_session: (b) => ratio(b.hit, b.visit),
			conversions: (b) => b.scartvalid,
			revenue: (b) => b.scartvalidamount / 100,
			conversion_rate: (b) => ratio(b.scartvalid, b.visit),
			avg_order_value: (b) => ratio(b.scartvalidamount / 100, b.scartvalid),
			leads: (b) => b.estimatevalid,
			lead_revenue: (b) => b.estimatevalidamount / 100,
		},
		// Scope KPI per raw base: hit scope, or visit scope for landing pages (first page of the visit).
		field: (base, mode) => (mode === 'entry' && ['visit', 'visitor', 'dvisitor'].includes(base) ? `scopevisit${base}` : `scopehit${base}`),
	},
};
// Same scope KPIs, money in cents too.
KINDS.deincoming = KINDS.dewebsite;

/**
 * Site context from discovery: the declared Dimension Explorer dimensions and the device types.
 * @param {Array<{ name: string, desource: number }>} dedimensions  from dedimension/search.json
 * @param {Array<{ id: number, name: string }>} devices              from mdevicetype/getall.json
 */
export function siteContext(dedimensions, devices) {
	const dims = {};
	for (const [neutral, ids] of Object.entries(DESOURCES)) {
		for (const id of ids) {
			const d = dedimensions.find((x) => x.desource === id);
			if (d) {
				dims[neutral] = d.name;
				break;
			}
		}
	}
	// Neutral device values (desktop, mobile, tablet) → Eulerian device type ids.
	const deviceIds = Object.fromEntries(devices.map((d) => [neutralDevice(d.name), d.id]));
	const deviceId = (v) => deviceIds[String(v).toLowerCase()] ?? null;
	return { dims, deviceId, allDeviceIds: devices.map((d) => d.id) };
}

/**
 * Neutral dimensions the site does not declare in Dimension Explorer: their reports stay empty in
 * live mode until the site declares them. Landing page reads the page dimension (listed as page);
 * device is left out, as the site's device types answer it without a declaration.
 */
export function undeclaredDimensions(ctx) {
	return Object.keys(DESOURCES).filter((d) => d !== 'landing_page' && d !== 'device' && !ctx.dims[d]);
}

/**
 * How the dimensions of a Dimension Explorer query are carried: declared dimensions as report
 * dimensions, device as the device segment when nothing declared is crossed with it.
 */
function deLayout(q, ctx) {
	for (const d of q.dimensions) if (LIVE_UNAVAILABLE.includes(d)) throw new QueryError(`${d} is not available in live mode yet`);
	const traffic = (d) => MARKETING[d] || LEVER_PATHS[d];
	const others = q.dimensions.filter((d) => !traffic(d) && d !== 'device');
	const deviceSegment = q.dimensions.includes('device') && !others.length;
	const declared = q.dimensions.filter((d) => !traffic(d) && !(d === 'device' && deviceSegment));
	for (const d of declared) {
		if (ctx.dims[d]) continue;
		if (d === 'device') throw new QueryError(`device cannot be crossed with ${others.join(', ')}: device is not a declared Dimension Explorer dimension on this site`);
		throw new QueryError(`${d} is not a declared Dimension Explorer dimension on this site`);
	}
	return { declared, deviceSegment, path: leverPath(q) };
}

/**
 * The lever path a query reads, from its lever-path dimensions (referrer, search engine...): the
 * deepest one asked, which also carries the levels above it. Null when there is none.
 */
function leverPath(q) {
	const asked = q.dimensions.filter((d) => LEVER_PATHS[d]);
	if (!asked.length) return null;
	const levers = new Set(asked.map((d) => LEVER_PATHS[d].lever));
	if (levers.size > 1) throw new QueryError(`${asked.join(' and ')} cannot be crossed in one query`);
	const clash = q.dimensions.filter((d) => MARKETING[d]);
	if (clash.length || q.filters.some((f) => f.dim === 'channel')) {
		throw new QueryError(`${asked.join(', ')} already belong to one channel: they cannot be crossed with ${clash.join(', ') || 'a channel filter'}`);
	}
	// The URL path also carries the domain, the keyword path also carries the engine.
	const deepest = asked.includes('referrer_url') ? 'referrer_url' : asked.includes('search_keyword') ? 'search_keyword' : asked[0];
	return { ...LEVER_PATHS[deepest], asked };
}

function kindOf(q, mode, ctx) {
	if (mode === 'page') return q.dimensions.length ? 'pagetree' : 'website';
	// rt#dewebsite only for declared dimensions without the lever (smaller answers); anything
	// with channel, device alone, or no dimension at all reads rt#deincoming.
	const { declared, path } = deLayout(q, ctx);
	const lever = path || q.dimensions.some((d) => MARKETING[d]) || q.filters.some((f) => f.dim === 'channel');
	return declared.length && !lever && !q.dimensions.includes('device') ? 'dewebsite' : 'deincoming';
}

/** Splits filters into what the report can carry and what is applied to the returned rows. */
function planFilters(q, kind, ctx) {
	const segment = [];
	const client = [];
	let lever = null; // channel filter without channel among the dimensions: keep that lever's rows
	for (const f of q.filters) {
		const values = Array.isArray(f.value) ? f.value : [f.value];
		// "Visits that saw page X" needs a visit-level segment the flat reports do not offer.
		if (f.scope === 'visit') throw new QueryError(`Visits that saw a ${f.dim === 'page_group' ? 'page group' : 'page'} cannot be filtered in live mode yet`);
		if (f.dim === 'device') {
			const ids = values.map(ctx.deviceId);
			if (ids.some((id) => id === null)) throw new QueryError(`Unknown device type in the filter: ${values.join(', ')}`);
			const keep = f.op === 'eq' || f.op === 'in' ? ids : ctx.allDeviceIds.filter((id) => !ids.includes(id));
			segment.push({ field: 'device', operator: 'IN', value: keep });
		} else if (q.dimensions.includes(f.dim)) {
			client.push({ dim: f.dim, op: f.op, values: new Set(values) }); // the rows carry the value
		} else if (f.dim === 'channel' && kind === 'deincoming' && (f.op === 'eq' || (f.op === 'in' && values.length === 1))) {
			lever = String(values[0]);
		} else if ((kind === 'dewebsite' || kind === 'deincoming') && ctx.dims[f.dim] && (f.op === 'eq' || (f.op === 'in' && values.length === 1))) {
			segment.push({ field: 'dedimension_name', name: ctx.dims[f.dim], operator: 'IS', value: String(values[0]) });
		} else {
			throw new QueryError(`Filtering on ${f.dim} (${f.op}) is not available for this site`);
		}
	}
	return { segment, client, lever };
}

function bases(kind, metrics) {
	return [...new Set(metrics.flatMap((m) => KINDS[kind].need[m]))];
}

/**
 * One flat report for one period. Returns the request body and a parser for its answer; `collect`
 * and `finish` are the two halves of `parse`, so several reports can be merged before finishing.
 * `publisher`: a PUBLISHER_LEVERS key; the report reads that lever's publishers, its rows carry
 * the lever as their channel.
 */
function report(q, mode, kind, period, ctx, { timed, publisher = null }) {
	const def = KINDS[kind];
	for (const m of q.metrics) if (!def.need[m]) throw new QueryError(`${m} is not available in ${kind === 'website' ? 'site totals' : 'this report'}`);
	const { segment, client, lever } = planFilters(q, kind, ctx);
	const raw = bases(kind, q.metrics);
	const field = (b) => (def.field ? def.field(b, mode) : b);

	const r = {
		kind: `rt#${kind}`,
		dateRanges: [{ dateFrom: period.from, dateTo: period.to, dateFormat: 'YYYY-MM-DD' }],
		dimensions: [],
		metrics: raw.map((b) => ({ name: b, field: field(b) })),
	};
	if (kind === 'website') r.dimensions = [{ name: 'site', field: 'website_name' }];
	if (kind === 'pagetree') {
		r.path = PAGE_PATH;
		r.dimensions = [{ name: 'page', field: 'pageinfo_name' }];
		// The page report sorts and cuts server side (at most 50 pages, see scope.js).
		const sortField = { pageviews: 'hit', sessions: 'visit', entrances: 'visitin', exits: 'visitout' }[q.sort.by];
		r.orderBy = [{ field: sortField && raw.includes(sortField) ? sortField : raw.includes('hit') ? 'hit' : raw[0], direction: q.sort.dir === 'asc' ? 'ASC' : 'DESC' }];
		r.limit = { start: 0, maxEntries: Math.min(q.limit ?? 50, 50) };
	}
	// Where each neutral dimension is read in the answer: { name, field }.
	let cols = q.dimensions.map((d) => ({ name: d, field: null }));
	if (kind === 'pagetree') cols = [{ name: 'page', field: 'pageinfo_name' }];
	if (kind === 'dewebsite' || kind === 'deincoming') {
		const { declared, deviceSegment, path } = deLayout(q, ctx);
		// rt#deincoming carries the lever on its default path (GLOBAL is the row when channel is not
		// asked); on a lever path the rows are the entries of that lever, without a lever column.
		const pathFields = path ? [...new Set(path.asked.flatMap((d) => LEVER_PATHS[d].fields))] : [];
		r.dimensions = [
			...(kind === 'deincoming' && !path && !publisher ? [{ name: 'channel', field: MARKETING.channel.field }] : []),
			...(q.dimensions.includes('source') ? [{ name: 'source', field: MARKETING.source.field }] : []),
			...pathFields.map((f) => ({ name: f, field: f })),
			...declared.map((d) => ({ name: d, field: ctx.dims[d] })),
		];
		if (path) {
			r.path = path.path;
			// Lever paths sort and cut server side (the default path does not): top rows by a raw count.
			const sortBase = PATH_SORT[q.sort.by];
			if (q.limit && !timed && !client.length && sortBase && raw.includes(sortBase)) {
				r.orderBy = [{ field: field(sortBase), direction: q.sort.dir === 'asc' ? 'ASC' : 'DESC' }];
				r.limit = { start: 0, maxEntries: q.limit };
			}
		}
		if (publisher) r.path = publisherPath(PUBLISHER_LEVERS[publisher]);
		const segments = [...(declared.length ? [DE_SEGMENT] : []), ...(deviceSegment ? [DEVICE_SEGMENT] : [])];
		if (segments.length) r.segments = segments;
		// The device segment adds a "device" column before the metrics. A lever-path dimension may
		// read several fields (referrer URL = domain + path), joined.
		cols = q.dimensions.map((d) => {
			if (LEVER_PATHS[d]) return { name: d, fields: LEVER_PATHS[d].fields };
			return { name: d, field: MARKETING[d] ? MARKETING[d].field : d === 'device' && deviceSegment ? 'device' : ctx.dims[d] };
		});
		// One rule per report, as a segment filter (the attributionrule segment form adds a rule-name
		// column to the answer). Only lever rows depend on it: GLOBAL is the same under every
		// rule, so other reports leave it out and share the cache. None = the site's default rule.
		if (kind === 'deincoming' && q.attribution !== null && (path || q.dimensions.some((d) => MARKETING[d]) || lever !== null)) {
			segment.push({ field: 'attributionrule', operator: 'IN', value: [q.attribution] });
		}
	}
	if (segment.length) r.segmentFilterClauses = segment;
	let buckets = null;
	if (timed) {
		if (daysIn(period) > SCALE_MAX_DAYS[q.granularity]) throw new QueryError(`Period too long for a ${q.granularity} split`);
		r.dateScale = SCALE[q.granularity];
		r.dateRangeSplitPerScale = true;
		if (q.granularity === 'week') {
			// Without weekStart the API cuts 7-day chunks from dateFrom; "monday" gives ISO weeks
			// clipped to the period, the same buckets as bucketsIn. With the dedimension segment the
			// API refuses a period that does not start on a Monday (docs/api-server-handoff.md, item 2).
			if (r.segments?.includes(DE_SEGMENT) && bucketOf(period.from, 'week') !== period.from) {
				throw new QueryError('Weekly view of this dimension needs a period starting on a Monday');
			}
			r.weekStart = 'monday';
		}
		buckets = bucketsIn(period, q.granularity);
	}

	// The lever a publisher report was read under: its rows' channel.
	const fixed = publisher ? { channel: CHANNELS[publisher] ?? publisher } : {};
	const sourceAt = q.dimensions.indexOf('source');

	const collect = (content) => {
		const head = content.columnHeader.map((c) => c.field);
		const at = (f) => head.indexOf(f);
		const dimCols = cols.map((c) => ({ name: c.name, is: (c.fields ?? [c.field]).map(at) }));
		const baseCols = raw.map((b) => ({ b, i: at(field(b)) }));
		const value = (name, v) => {
			if (v === null || v === undefined || v === 'N/A') return null;
			// rt#dewebsite prefixes each value with the dimension's request name: "page : homepage".
			const s = String(v);
			const prefix = `${name} : `;
			const out = s.startsWith(prefix) ? s.slice(prefix.length) : s;
			if (out === 'N/A') return null;
			if (name === 'channel') return CHANNELS[out] ?? out;
			if (name === 'device') return neutralDevice(out);
			return out;
		};
		// Several fields of one dimension (domain + path): empty parts dropped, null when all are.
		const joined = (name, parts) => {
			const kept = parts.filter((x) => x !== null && x !== '');
			return kept.length ? kept.join('') : null;
		};
		// rt#deincoming: the lever column decides which rows count (see the row loop).
		const leverAt = kind === 'deincoming' ? at(MARKETING.channel.field) : -1;
		const channelShown = q.dimensions.includes('channel');
		const global = Object.fromEntries(raw.map((x) => [x, 0]));
		let hasGlobal = false;
		if (buckets && content.data.length % buckets.length) throw new Error('Unexpected row count in a date split');

		const groups = new Map();
		content.data.forEach((row, n) => {
			if (leverAt >= 0) {
				const key = value('channel', row[leverAt]);
				if (channelShown) {
					// The GLOBAL lever is the sum of the others: a total, never a row.
					if (key === GLOBAL_LEVER) {
						hasGlobal = true;
						for (const c of baseCols) global[c.b] += Number(row[c.i]) || 0;
						return;
					}
				} else if (key !== (lever ?? GLOBAL_LEVER)) return; // one lever, or all of them (GLOBAL)
			}
			const dims = kind === 'website' ? [] : dimCols.map((c) => (c.name in fixed ? fixed[c.name] : joined(c.name, c.is.map((i) => value(c.name, row[i])))));
			// No publisher: a lever row (unknown path code) or an untracked publisher.
			if (publisher && dims[sourceAt] === null) return;
			if (buckets) dims.unshift(buckets[n % buckets.length]);
			const key = JSON.stringify(dims);
			let g = groups.get(key);
			if (!g) groups.set(key, (g = { dims, b: Object.fromEntries(raw.map((x) => [x, 0])) }));
			for (const c of baseCols) g.b[c.b] += Number(row[c.i]) || 0;
		});
		return { groups, global, hasGlobal };
	};

	const finish = ({ groups, global, hasGlobal }) => {
		const outDims = [...(buckets ? ['date'] : []), ...q.dimensions];
		// Filters on a returned dimension apply to the groups first, so the rows and the summed
		// fallback totals (sums) both count only what the filter keeps.
		const kept = [...groups.values()].filter((g) =>
			client.every((f) => f.values.has(g.dims[outDims.indexOf(f.dim)]) === (f.op === 'eq' || f.op === 'in')),
		);
		const rows = kept.map((g) => ({
			...Object.fromEntries(outDims.map((d, i) => [d, g.dims[i]])),
			...Object.fromEntries(q.metrics.map((m) => [m, def.calc[m](g.b)])),
		}));
		// A plain time series keeps every bucket, as in the demo.
		if (buckets && !q.dimensions.length) {
			const have = new Set(rows.map((x) => x.date));
			for (const b of buckets) if (!have.has(b)) rows.push({ date: b, ...Object.fromEntries(q.metrics.map((m) => [m, null])) });
		}
		const totals = hasGlobal ? Object.fromEntries(q.metrics.map((m) => [m, def.calc[m](global)])) : null;
		return { rows, totals, sums: kept.reduce((acc, g) => (raw.forEach((x) => (acc[x] += g.b[x] ?? 0)), acc), Object.fromEntries(raw.map((x) => [x, 0]))) };
	};
	return { body: { async: false, reports: [r] }, parse: (content) => finish(collect(content)), collect, finish, kind };
}

/** A single report as a group of one: { bodies, parse(answers) }. */
const single1 = (rep) => ({ bodies: [rep.body], parse: (answers) => rep.parse(answers[0]) });

/** The PUBLISHER_LEVERS keys a source query reads: all of them, or those its channel filters keep. */
function publisherLevers(q) {
	return Object.keys(PUBLISHER_LEVERS).filter((key) => {
		const channel = CHANNELS[key] ?? key;
		return q.filters.every((f) => {
			if (f.dim !== 'channel') return true;
			const values = (Array.isArray(f.value) ? f.value : [f.value]).map(String);
			return values.includes(channel) === (f.op === 'eq' || f.op === 'in');
		});
	});
}

/**
 * Source: one rt#deincoming report per lever on its publisher path, merged into one answer. With
 * channel asked, rows of different levers never meet. Without it, a publisher found under several
 * levers sums into one row, except unique visitors, which do not add up across levers (null).
 */
function publisherReports(q, mode, kind, period, ctx, { timed, levers }) {
	// The channel filter is carried by the choice of levers; the reports themselves keep the rest.
	const ql = { ...q, filters: q.filters.filter((f) => f.dim !== 'channel') };
	const parts = levers.map((publisher) => report(ql, mode, kind, period, ctx, { timed, publisher }));
	// finish() only depends on the query, so any lever's report can finish the merge (even with none sent).
	const finisher = parts[0] ?? report(ql, mode, kind, period, ctx, { timed, publisher: Object.keys(PUBLISHER_LEVERS)[0] });
	return {
		bodies: parts.map((p) => p.body),
		parse: (answers) => {
			const groups = new Map();
			answers.forEach((content, i) => {
				for (const [key, g] of parts[i].collect(content).groups) {
					const m = groups.get(key);
					if (!m) groups.set(key, { dims: g.dims, b: { ...g.b } });
					else for (const x of Object.keys(g.b)) m.b[x] = PER_LEVER_ONLY.includes(x) || m.b[x] === null ? null : m.b[x] + g.b[x];
				}
			});
			return finisher.finish({ groups, global: {}, hasGlobal: false });
		},
	};
}

// What each report kind is, for the explanations next to exported calls (API request panel).
const REPORT_NOTES = {
	deincoming: 'Report rt#deincoming (visits by marketing channel).',
	// rt#deincoming read for its all-channels row (no channel breakdown, no channel picked).
	deincomingGlobal:
		'Report rt#deincoming (visits by marketing channel). It always splits by channel (media_key): without a channel breakdown, the app reads its GLOBAL row, the all-channels total.',
	dewebsite: 'Report rt#dewebsite (visits by the dimensions the site declares), without the channel split.',
	website: 'Report rt#website (page report, site level): page metrics such as bounce rate or time on page are only counted there.',
	pagetree: 'Report rt#website on the page tree (page report, one row per page or page group).',
};

/**
 * Plans a neutral query: the report bodies to send, and `assemble(answers)` to build the result.
 * Throws a QueryError when the site cannot answer it.
 * @param {object} q    normalized neutral query
 * @param {object} ctx  siteContext()
 */
export function planQuery(q, ctx) {
	const mode = checkScope(q);
	const kind = kindOf(q, mode, ctx);
	const timed = q.granularity !== 'none';
	// Totals: the same metrics and filters without dimensions, in the same counting (GLOBAL of
	// rt#deincoming, or rt#website for the page report).
	const totalsQ = { ...q, dimensions: [], granularity: 'none', sort: { by: q.metrics[0], dir: 'desc' }, limit: null };
	const totalsKind = mode === 'page' ? 'website' : 'deincoming';

	// A lever path totals to its lever: the lever row of the default path, under the same rule.
	const path = mode === 'page' ? null : leverPath(q);
	if (path) totalsQ.filters = [...q.filters.filter((f) => !LEVER_PATHS[f.dim]), { dim: 'channel', op: 'eq', value: CHANNELS[path.lever] ?? path.lever }];

	// Reports that already hold their total: no dimension (the single row), or channel alone (GLOBAL).
	const single = !timed && !q.dimensions.length;
	// Not when a filter keeps only some channels: GLOBAL would still count all of them.
	const ownTotal =
		kind === 'deincoming' && !timed && q.dimensions.length === 1 && q.dimensions[0] === 'channel' && !q.filters.some((f) => f.dim === 'channel');
	// Source: one report per lever that holds publishers (a channel filter picks the levers).
	const levers = mode !== 'page' && q.dimensions.includes('source') ? publisherLevers(q) : null;
	const forPeriod = (period) => {
		const main = levers ? publisherReports(q, mode, kind, period, ctx, { timed, levers }) : single1(report(q, mode, kind, period, ctx, { timed }));
		let totals = null;
		if (!single && !ownTotal) {
			try {
				totals = report(totalsQ, mode, totalsKind, period, ctx, { timed: false });
			} catch {
				totals = null; // a filter the totals report cannot carry: fall back to summing additive rows
			}
		}
		return { main, totals };
	};
	const periods = [forPeriod(q.period), ...(q.compare ? [forPeriod(q.compare)] : [])];
	const bodies = periods.flatMap((p) => [...p.main.bodies, ...(p.totals ? [p.totals.body] : [])]);
	// What each body is for, in the same order (neutral words: shown next to exported calls).
	const roles = periods.flatMap((p, i) => {
		const period = i === 0 ? 'current' : 'previous';
		const dates = i === 0 ? q.period : q.compare;
		// GLOBAL is read when no channel is broken down or picked (see report()).
		const note = (k, query) =>
			REPORT_NOTES[k === 'deincoming' && !query.dimensions.includes('channel') && !query.filters.some((f) => f.dim === 'channel') && !leverPath(query) ? 'deincomingGlobal' : k];
		const main = levers
			? levers.map((l) => ({ part: 'rows', period, dates, channel: CHANNELS[l] ?? l, report: REPORT_NOTES.deincoming }))
			: [{ part: 'rows', period, dates, report: note(kind, q) }];
		return [...main, ...(p.totals ? [{ part: 'total', period, dates, report: note(totalsKind, totalsQ) }] : [])];
	});

	const assemble = (answers) => {
		let n = 0;
		const sets = periods.map((p) => {
			const main = p.main.parse(answers.slice(n, (n += p.main.bodies.length)));
			let totals;
			if (p.totals) totals = p.totals.parse(answers[n++]).rows[0] ?? {};
			else if (single) totals = main.rows[0] ?? {};
			else if (ownTotal && main.totals) totals = main.totals;
			else {
				const def = KINDS[kind];
				totals = Object.fromEntries(q.metrics.map((m) => [m, isAdditive(m, q) ? def.calc[m](main.sums) : null]));
			}
			let rows = sortRows(main.rows, q.sort);
			if (q.limit) rows = rows.slice(0, q.limit);
			return { rows, totals: Object.fromEntries(q.metrics.map((m) => [m, totals[m] ?? null])) };
		});
		return { main: sets[0], compare: sets[1] ?? null };
	};
	return { mode, kind, bodies, roles, assemble };
}
