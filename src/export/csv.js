// CSV for spreadsheets: UTF-8 with a byte order mark (so accents open right in Excel), comma
// separated, every text field quoted when needed. Text that a spreadsheet would run as a formula
// (=, +, -, @, tab, return at the start) gets a leading apostrophe: page names and campaign codes
// in live mode come from the site's own data (CSV injection, OWASP).

const FORMULA_START = /^[=+\-@\t\r]/;

function cell(v) {
	if (v === null || v === undefined) return '';
	if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
	let s = String(v);
	if (FORMULA_START.test(s)) s = `'${s}`;
	return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv({ columns, rows }) {
	const lines = [columns, ...rows].map((r) => r.map(cell).join(','));
	return `\uFEFF${lines.join('\r\n')}\r\n`;
}
