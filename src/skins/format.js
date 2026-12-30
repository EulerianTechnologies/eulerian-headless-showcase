// Display formatting driven by the `formats` block of skin.yml. Patterns are written as
// examples ("1,234", "12.34%", "€1,234.56", "MMM d, yyyy") so skin authors never touch code.
// Formatting is done by hand rather than with Intl so output is identical in every browser.

const NBSP = ' '; // narrow no-break space, the French thousands separator

export const DEFAULT_FORMATS = Object.freeze({
	number: '1,234',
	decimal: '1.23',
	percent: '12.34%',
	currency: '€1,234.56',
	duration: 'hh:mm:ss',
	date: 'MMM d, yyyy',
	dateShort: 'MMM d',
});

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Parses the numeric core of an example: "1,234" / "1 234" / "1.234,56" / "12.34".
 * The last "." or "," is the decimal mark unless exactly three digits follow it and it is the
 * only separator in the core (then it groups thousands, as in "1,234" or "1.234").
 */
function parseCore(core) {
	let decimal = '';
	let decimals = 0;
	const m = /([.,])(\d+)$/.exec(core);
	if (m) {
		const onlySep = core.replace(/\d/g, '').split('').every((c) => c === m[1]);
		if (!(m[2].length === 3 && onlySep)) {
			decimal = m[1];
			decimals = m[2].length;
		}
	}
	const g = [...core].find((c) => !/\d/.test(c) && c !== decimal) ?? '';
	return { group: /\s/.test(g) || g === NBSP ? NBSP : g, decimal: decimal || (g === ',' ? '.' : ','), decimals };
}

function group(intStr, sep) {
	if (!sep) return intStr;
	return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

function fixed(value, { group: g, decimal: d, decimals }) {
	const neg = value < 0;
	const [i, f] = Math.abs(value).toFixed(decimals).split('.');
	return (neg ? '-' : '') + group(i, g) + (f ? d + f : '');
}

/** Splits an example into prefix, numeric core and suffix: "€1,234.56" → ["€", "1,234.56", ""]. */
function affixes(pattern) {
	const m = /^([^0-9]*)([0-9](?:[0-9.,\s\u202f]*[0-9])?)([^0-9]*)$/.exec(pattern);
	return m ? [m[1], m[2], m[3]] : ['', pattern, ''];
}

function numberFormatter(pattern, scale = 1) {
	const [prefix, core, suffix] = affixes(pattern);
	const spec = parseCore(core);
	return (v) => {
		const out = fixed(v * scale, spec);
		return (out === '-' + fixed(0, spec) ? fixed(0, spec) : out).replace(/^(-?)/, `$1${prefix}`) + suffix;
	};
}

function durationFormatter(pattern) {
	return (seconds) => {
		const s = Math.round(seconds);
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		const r = s % 60;
		const pad = (n) => String(n).padStart(2, '0');
		switch (pattern) {
			case 'm s': // "2m 19s"
				return h ? `${h}h ${m}m ${r}s` : m ? `${m}m ${pad(r)}s` : `${r}s`;
			case 'min s': // "2 min 19s"
				return h ? `${h} h ${m} min ${r}s` : m ? `${m} min ${r}s` : `${r}s`;
			case 's': // "139 s"
				return `${s} s`;
			default: // hh:mm:ss
				return `${pad(h)}:${pad(m)}:${pad(r)}`;
		}
	};
}

/** Date patterns: yyyy, yy, MMMM, MMM, MM, M, dd, d, EEEE, EEE. Input is an ISO YYYY-MM-DD string. */
function dateFormatter(pattern) {
	return (iso) => {
		if (!iso) return '';
		const [y, mo, d] = iso.split('-').map(Number);
		const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
		return pattern.replace(/yyyy|yy|MMMM|MMM|MM|M|dd|d|EEEE|EEE|'[^']*'/g, (t) => {
			switch (t) {
				case 'yyyy': return String(y);
				case 'yy': return String(y).slice(2);
				case 'MMMM': return MONTHS[mo - 1];
				case 'MMM': return MONTHS[mo - 1].slice(0, 3);
				case 'MM': return String(mo).padStart(2, '0');
				case 'M': return String(mo);
				case 'dd': return String(d).padStart(2, '0');
				case 'd': return String(d);
				case 'EEEE': return DAYS[wd];
				case 'EEE': return DAYS[wd].slice(0, 3);
				default: return t.slice(1, -1); // 'quoted literal'
			}
		});
	};
}

/**
 * @param {object} formats  skin.yml `formats` block (missing keys fall back to DEFAULT_FORMATS)
 * @returns formatter with one function per format kind, plus `metric(format, value)`.
 */
export function createFormatter(formats = {}) {
	const f = { ...DEFAULT_FORMATS, ...formats };
	const fmt = {
		number: numberFormatter(f.number),
		decimal: numberFormatter(f.decimal),
		percent: numberFormatter(f.percent, 100), // values are 0..1 fractions
		currency: numberFormatter(f.currency),
		duration: durationFormatter(f.duration),
		date: dateFormatter(f.date),
		dateShort: dateFormatter(f.dateShort),
	};
	fmt.metric = (kind, value) => (value === null || value === undefined || Number.isNaN(value) ? '–' : fmt[kind](value));
	return fmt;
}
