import { normalizeQuery } from './query.js';
import { splitQuery } from './split.js';
import { expandFormulas, parseFormula } from './formulas.js';
import { planQuery, siteContext, DESOURCES } from './translate.js';
import { DIMENSIONS } from './catalog.js';
import { apiBase } from '../config/residency.js';

// "API request (JSON)" of the export menu: the Eulerian calls behind a widget, ready to replay
// with any HTTP client. Live mode shows the exact bodies the app sent (kept in each result);
// demo mode plans the same neutral queries for a site that declares every dimension, with each
// dimension under its catalog name (a real site uses its own declared names). The token is
// always a placeholder: it never leaves the session store.

const REPORT_PATH = '/report/batch/flat_aggregate.json';

// Demo planning context: every dimension declared on its first (session-start) source.
const DEMO_CTX = siteContext(
	Object.entries(DESOURCES).map(([d, ids]) => ({ name: DIMENSIONS[d].label, desource: ids[0] })),
	[{ id: 1, name: 'Desktop' }, { id: 2, name: 'Phone' }, { id: 3, name: 'Tablet' }],
);

/** The report bodies a neutral query needs, as the live source would send them, with their roles. */
function plannedBodies(neutralQuery) {
	const plain = expandFormulas(neutralQuery)?.query ?? neutralQuery;
	const parts = splitQuery(plain);
	return parts.flatMap((part) => {
		const plan = planQuery(normalizeQuery(part), DEMO_CTX);
		return plan.bodies.map((body, i) => ({ body, role: { ...plan.roles[i], ...(parts.length > 1 ? { metrics: part.metrics } : {}) } }));
	});
}

// --- Explanations: a few plain lines per call, in the skin's own metric and dimension names.

const PER = { day: 'per day', week: 'per week', month: 'per month' };
const list = (ids, label) => ids.map(label).join(', ');

function explain(role, q, label) {
	const nq = normalizeQuery(expandFormulas(q)?.query ?? q);
	const metrics = list(role.metrics ?? nq.metrics, label);
	const dims = nq.dimensions.length ? ` by ${list(nq.dimensions, label)}` : '';
	const per = PER[nq.granularity] ? ` ${PER[nq.granularity]}` : '';
	const lines = [];
	if (role.part === 'total') {
		lines.push(`The period total of ${metrics}: the headline figure and the Total row.`);
		lines.push('Asked apart because adding up rows does not give every total: a visitor seen on two days, or in two rows, counts once.');
	} else {
		lines.push(`The widget's ${dims || per ? 'rows' : 'figures'}: ${metrics}${dims}${per}${per && !dims ? ' (the points of the chart)' : ''}.`);
		if (role.channel) lines.push(`Sources of one channel only (${role.channel}, the API's name for it): the API reads sources one channel at a time, so there is one call per channel.`);
	}
	if (role.metrics) lines.push('These metrics only: the others of this widget come from a different report (see the other calls).');
	if (role.dates) lines.push(role.period === 'previous' ? `Previous period, for the comparison: ${role.dates.from} to ${role.dates.to}.` : `Period: ${role.dates.from} to ${role.dates.to}.`);
	if (role.report) lines.push(role.report);
	return lines;
}

/** Notes that hold for every call of a query: formulas, computed in the browser. */
function queryNotes(q, label) {
	return (q.metrics ?? [])
		.map((m) => parseFormula(m))
		.filter(Boolean)
		.map((f) => `${label(`${f.num}/${f.den}${f.percent ? '%' : ''}`)} is not an API metric: the app asks for ${label(f.num)} and ${label(f.den)} and divides them in the browser.`);
}

/**
 * @param {Array<{ segment, queries, results }>} runs  what the widget ran (export registry)
 * @param {{ mode, residency, customer, site }} session
 * @param {(id: string) => string} [label]  metric and dimension names (the skin's)
 */
export function apiRequest(runs, session, label = (id) => id) {
	const live = session.mode === 'live';
	const calls = [];
	const notes = new Set();
	const formulas = new Set(); // said once, for the whole script
	for (const run of runs) {
		run.queries.forEach((q, i) => {
			let sent = null;
			if (live) {
				const meta = run.results[i]?.meta;
				sent = (meta?.request ?? []).map((body, k) => ({ body, role: meta.roles?.[k] ?? {} }));
			} else {
				try {
					sent = plannedBodies(q);
				} catch (e) {
					notes.add(e.message); // a question the API cannot ask yet (campaign, page conditions...)
				}
			}
			for (const note of queryNotes(q, label)) formulas.add(note);
			for (const { body, role } of sent ?? []) {
				let about;
				try {
					about = explain(role, q, label);
				} catch {
					about = []; // a query the explanation cannot read: the call alone
				}
				calls.push({ ...(run.segment ? { segment: run.segment.name ?? 'All visits' } : {}), about, body });
			}
		});
	}
	const site = live ? encodeURIComponent(session.site) : '{site}';
	const base = live ? apiBase(session.residency, session.customer) : 'https://{customer}.api.eulerian.{com|ca}/ea/v2';
	return {
		method: 'POST',
		url: `${base}/ea/${site}${REPORT_PATH}`, // the same address the live source calls
		headers: { Authorization: 'Bearer {your API token}', 'Content-Type': 'application/json' },
		about: live
			? `The calls this widget sent to ${session.site}.`
			: 'Demo data: the calls this widget would send to a live site. Dimension names are placeholders: use the names your site declares.',
		...(formulas.size ? { formulas: [...formulas] } : {}),
		...(notes.size ? { notAvailable: [...notes] } : {}),
		calls,
	};
}

// --- As curl commands: what the export panel shows and downloads.

/** Comment text wrapped at about 96 characters, on one line each (no line breaks of its own). */
function wrap(text, width = 96) {
	const out = [''];
	for (const word of String(text).replace(/[\r\n]+/g, ' ').split(' ')) {
		if (out[out.length - 1] && (out[out.length - 1] + ' ' + word).length > width) out.push(word);
		else out[out.length - 1] = out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word;
	}
	return out;
}

/** Shell single quotes: safe for any text (a quote becomes '\''). */
const sq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/**
 * The request as a shell script: one `curl` per report body. The token is read from
 * $EULERIAN_TOKEN, never written; in demo mode the host and the site are variables too.
 */
export function toCurl(req, session) {
	const live = session.mode === 'live';
	const lines = ['#!/bin/sh', ...wrap(req.about).map((l) => `# ${l}`), ...(req.formulas ?? []).flatMap((f) => wrap(f).map((l) => `# ${l}`)), '# Set your API token first: export EULERIAN_TOKEN=...'];
	// Demo: the address has placeholders, turned into variables the reader sets once.
	const url = live ? sq(req.url) : `"https://\${EULERIAN_HOST}/ea/v2/ea/\${EULERIAN_SITE}/report/batch/flat_aggregate.json"`;
	if (!live) lines.push('# and your host and site: export EULERIAN_HOST=<customer>.api.eulerian.com EULERIAN_SITE=<site>');
	for (const note of req.notAvailable ?? []) lines.push(...wrap(`Not available through the API yet: ${note}`).map((l) => `# ${l}`));
	req.calls.forEach((call, i) => {
		lines.push('', `# Call ${i + 1} of ${req.calls.length}${call.segment ? ` (segment: ${call.segment.replace(/[\r\n]/g, ' ')})` : ''}`);
		for (const text of call.about ?? []) lines.push(...wrap(text).map((l) => `#   ${l}`));
		lines.push(
			`curl -sS -X POST ${url} \\`,
			'  -H "Authorization: Bearer ${EULERIAN_TOKEN}" \\',
			"  -H 'Content-Type: application/json' \\",
			`  --data-raw ${sq(JSON.stringify(call.body, null, 2))}`,
		);
	});
	return `${lines.join('\n')}\n`;
}
