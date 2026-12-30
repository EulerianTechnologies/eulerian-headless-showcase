// Skins are data: skins/<id>/skin.yml + theme.css. Any folder dropped in skins/ is picked up
// here at build time. The yaml-modules Vite plugin turns each skin.yml into a plain object,
// so no YAML parser ships to the browser; theme.css is emitted as its own stylesheet file.
const ymlFiles = import.meta.glob('../../skins/*/skin.yml', { eager: true, import: 'default' });
const themeFiles = import.meta.glob('../../skins/*/theme.css', { eager: true, query: '?url', import: 'default' });

const dirOf = (path) => path.split('/').slice(-2, -1)[0];
const themeUrls = Object.fromEntries(Object.entries(themeFiles).map(([p, url]) => [dirOf(p), url]));

const DEFAULT_UI = {
	notSet: '(not set)',
	total: 'Total',
	others: 'Others',
	search: 'Search',
	noData: 'No data for this period',
	unavailable: 'Not available for this site',
	loading: 'Loading…',
	period: 'Date range',
	compare: 'Compare to previous period',
	vsPrevious: 'vs previous period',
	rowsPerPage: 'Rows per page',
	ofTotal: '% of total',
	dimensions: 'Dimensions',
	secondary: 'Secondary dimension',
	drillAll: 'All',
	drillClear: 'Clear selection',
	notFiltered: 'Not filtered by the current selection',
	notCompared: 'Segment comparison not shown here: all visits',
	segments: 'Segments',
	segmentAll: 'All visits',
	segmentNew: 'New segment',
	segmentEdit: 'Edit',
	segmentDelete: 'Delete',
	segmentName: 'Name',
	segmentSave: 'Save',
	segmentCancel: 'Cancel',
	segmentAdd: 'Add a condition',
	segmentIs: 'is',
	segmentIsNot: 'is not',
	segmentVisited: 'visited',
	segmentNotVisited: 'did not visit',
	segmentAnd: 'and',
	segmentHint: 'Pick one segment to filter every widget, two or more to compare them.',
	segmentLimited: 'Some widgets on this site cannot use this condition: they will show all visits.',
	metrics: 'Metrics',
	breakdown: 'Breakdown',
	none: 'None',
	sessionsLabel: 'Synthetic sessions',
	syntheticNotice: 'Synthetic sessions, not your data',
	actions: 'actions',
	duration: 'Duration',
	returning: 'Returning visitor',
	newVisitor: 'New visitor',
	visitor: 'Visitor',
	logWindow: 'The synthetic log holds the 2,000 most recent sessions. Pick a period that includes the last days of September.',
	qbMeasure: 'Measure',
	qbAnd: 'Compare with',
	qbGroupBy: 'Group by',
	qbChart: 'Chart',
	qbCharts: { line: 'Line', bar: 'Bar', table: 'Table' },
	qbInterval: 'Interval',
	qbIntervals: { day: 'Daily', week: 'Weekly', month: 'Monthly' },
	qbTableNeeds: 'Pick a group by dimension to show a table',
	funnelNote: 'Open funnel: each step counts the visits that reached it, on their own. Visits are not followed from one step to the next, so the ratios compare step totals and are not conversion rates.',
	funnelStep: 'Step',
	funnelCount: 'Count',
	funnelOfFirst: 'of step 1',
	funnelOfPrevious: 'of previous step',
	funnelEdit: 'Edit steps',
	funnelDone: 'Done',
	funnelAdd: 'Add step',
	funnelRemove: 'Remove step',
	funnelUp: 'Move up',
	funnelDown: 'Move down',
	funnelFinal: 'Final step',
	exportMenu: 'Export',
	exportCsv: 'Download CSV',
	exportXlsx: 'Download Excel',
	exportApi: 'API request (curl)',
	exportCopy: 'Copy',
	exportDownload: 'Download',
	exportClose: 'Close',
	qbFormula: 'Formula…',
	qbPercent: 'Show as a percentage',
	qbNumerator: 'Divide',
	qbDenominator: 'By',
	qbCopyLink: 'Copy link',
	qbLinkCopied: 'Link copied',
	presets: { last7: 'Last 7 days', last28: 'Last 28 days', last30: 'Last 30 days', thisMonth: 'This month', lastMonth: 'Last month', last90: 'Last 90 days', custom: 'Custom' },
};

/**
 * Fills defaults so components can rely on every key. Screens may be a bare widget list
 * (as in the HANDOFF example) or { title, widgets, columns }.
 */
export function normalizeSkin(raw, themeUrl = null) {
	const screens = {};
	for (const [id, s] of Object.entries(raw.screens ?? {})) {
		const def = Array.isArray(s) ? { widgets: s } : s;
		screens[id] = { id, title: def.title ?? null, columns: def.columns ?? 12, widgets: def.widgets ?? [] };
	}
	const nav = (raw.nav ?? []).map((n) => (n.children ? { ...n, children: n.children } : n));
	return Object.freeze({
		id: raw.id,
		label: raw.label,
		order: raw.order ?? 99,
		preselected: raw.preselected === true,
		shell: { nav: 'left', dateRange: 'header', brand: '', ...raw.shell },
		labels: raw.labels ?? {},
		values: raw.values ?? {},
		formats: raw.formats ?? {},
		ui: {
			...DEFAULT_UI,
			...raw.ui,
			presets: { ...DEFAULT_UI.presets, ...raw.ui?.presets },
			qbCharts: { ...DEFAULT_UI.qbCharts, ...raw.ui?.qbCharts },
			qbIntervals: { ...DEFAULT_UI.qbIntervals, ...raw.ui?.qbIntervals },
		},
		nav,
		screens,
		themeUrl,
	});
}

/** Flattens nav entries (groups have children) to the leaf items that open a screen. */
export function navLeaves(skin) {
	return skin.nav.flatMap((n) => (n.children ? n.children : [n]));
}

export function firstScreen(skin) {
	return navLeaves(skin)[0]?.screen ?? Object.keys(skin.screens)[0];
}

export const skins = Object.freeze(
	Object.entries(ymlFiles)
		.map(([path, raw]) => normalizeSkin(raw, themeUrls[dirOf(path)] ?? null))
		.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)),
);

export function getSkin(id) {
	return skins.find((s) => s.id === id) ?? null;
}
