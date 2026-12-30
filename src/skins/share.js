import { segmentError, MAX_SELECTED } from '../stores/segments.js';
import { CHARTS, INTERVALS } from './queryBuilder.js';
import { METRICS, DIMENSIONS } from '../data/catalog.js';
import { parseFormula } from '../data/formulas.js';

// Shareable query builder links: the question (measures, group by, chart, interval), the picked
// segments and the period, as base64url JSON in the page address (`?q=`). Nothing is stored in
// the browser, and the link never holds credentials or the mode: whoever opens it logs in first.
// A link can come from anyone, so decoding checks every field and caps every size.

const MAX_LENGTH = 6000; // characters of the encoded link part
const MAX_CONDITIONS = 6;
const MAX_VALUES = 50;
const MAX_TEXT = 200;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PRESETS = ['last7', 'last28', 'last30', 'thisMonth', 'lastMonth', 'last90'];

function toBase64Url(text) {
	const bytes = new TextEncoder().encode(text);
	let bin = '';
	for (const b of bytes) bin += String.fromCharCode(b);
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s) {
	const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
	return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/**
 * @param {{ choice, segments: Array<{ id, name, conditions }>, period: { preset, from, to } }} state
 *   segments: the picked ones, in order ("all visits" has id 'all').
 */
export function encodeShare({ choice, segments, period }) {
	const payload = {
		v: 1,
		q: { m: choice.metrics, b: choice.breakdown, c: choice.chart, i: choice.interval },
		s: segments.map((seg) => (seg.id === 'all' ? { all: true } : { n: seg.name, c: seg.conditions.map((c) => [c.dim, c.op, c.values]) })),
		p: period.preset !== 'custom' ? { preset: period.preset } : { from: period.from, to: period.to },
	};
	return toBase64Url(JSON.stringify(payload));
}

const isText = (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT;
const isMeasure = (m) => typeof m === 'string' && (!!METRICS[m] || !!parseFormula(m));

/** The decoded link, or null when anything in it is malformed (the link is then ignored). */
export function decodeShare(text) {
	if (typeof text !== 'string' || !text || text.length > MAX_LENGTH || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
	let p;
	try {
		p = JSON.parse(fromBase64Url(text));
	} catch {
		return null;
	}
	if (!p || p.v !== 1 || !p.q || typeof p.q !== 'object' || !Array.isArray(p.s) || !p.p || typeof p.p !== 'object') return null;

	const { m, b, c, i } = p.q;
	if (!Array.isArray(m) || m.length < 1 || m.length > 2 || !m.every(isMeasure)) return null;
	// The builder also checks that the measures and breakdown are among the ones it offers.
	if (b !== null && (typeof b !== 'string' || !DIMENSIONS[b] || b === 'date')) return null;
	if (!CHARTS.includes(c) || !INTERVALS.includes(i)) return null;
	const choice = { metrics: [...m], breakdown: b, chart: c, interval: i };

	if (p.s.length > MAX_SELECTED) return null;
	const segments = [];
	for (const s of p.s) {
		if (s?.all === true) {
			segments.push({ all: true });
			continue;
		}
		if (!isText(s?.n) || s.n.length > 40 || !Array.isArray(s.c) || s.c.length > MAX_CONDITIONS) return null;
		const conditions = [];
		for (const cond of s.c) {
			if (!Array.isArray(cond) || cond.length !== 3) return null;
			const [dim, op, values] = cond;
			if (!Array.isArray(values) || values.length > MAX_VALUES || !values.every(isText)) return null;
			conditions.push({ dim, op, values: [...values] });
		}
		const seg = { name: s.n, conditions };
		if (segmentError(seg)) return null;
		segments.push(seg);
	}

	let period = null;
	if (PRESETS.includes(p.p.preset)) period = { preset: p.p.preset };
	else if (ISO_DATE.test(p.p.from) && ISO_DATE.test(p.p.to) && p.p.from <= p.p.to) period = { from: p.p.from, to: p.p.to };
	return { choice, segments, period };
}
