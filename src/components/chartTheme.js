// Charts take their colours and fonts from the skin's theme.css custom properties, read off
// the rendered skin root. Skins restyle charts by editing CSS only.

const FALLBACK = ['#3a5bd9', '#e07b39', '#2a9d8f', '#c44569', '#8c7ae6', '#f6b93b', '#4a69bd', '#78e08f'];

export function readChartTheme(el) {
	const root = el?.closest('[data-skin]') ?? el;
	const css = root ? getComputedStyle(root) : null;
	const v = (name, fallback) => css?.getPropertyValue(name).trim() || fallback;
	return {
		colors: FALLBACK.map((c, i) => v(`--chart-${i + 1}`, c)),
		compare: v('--chart-compare', '#9aa0a6'),
		grid: v('--chart-grid', '#e6e8eb'),
		axis: v('--chart-axis', '#5f6470'),
		text: v('--chart-text', '#1b1d22'),
		font: v('--skin-font', 'system-ui, sans-serif'),
		fontSize: parseFloat(v('--chart-font-size', '11')),
		areaOpacity: parseFloat(v('--chart-area-opacity', '0')),
		lineWidth: parseFloat(v('--chart-line-width', '2')),
		tooltipBg: v('--chart-tooltip-bg', '#ffffff'),
		tooltipBorder: v('--chart-tooltip-border', '#dde0e6'),
	};
}

// Tooltip HTML is built from data values (channel names, pages, and in live mode the user's own
// data), so everything is escaped. Colours are validated and passed as SVG presentation
// attributes, because the CSP blocks style="" attributes.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i;
export const dot = (color) =>
	`<svg class="ehs-tt__dot" width="8" height="8" aria-hidden="true"><circle cx="4" cy="4" r="4" fill="${SAFE_COLOR.test(color) ? color : '#999'}"/></svg>`;

export function tooltipRow(color, name, value) {
	return `<div class="ehs-tt__row">${dot(color)}<span class="ehs-tt__name">${escapeHtml(name)}</span><b class="ehs-tt__val">${escapeHtml(value)}</b></div>`;
}

/** Short axis labels: 18.5K, 1.2M; other formats use the skin formatter as is. */
export function compactAxis(fmt, format) {
	return (v) => {
		if (format !== 'number' && format !== 'currency') return fmt.metric(format, v);
		const a = Math.abs(v);
		if (a >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
		if (a >= 1e3) return `${+(v / 1e3).toFixed(1)}K`;
		return String(v);
	};
}
