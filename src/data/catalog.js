// Neutral metric and dimension ids, shared by every source and skin. They follow the KPIs and
// dimensions the Eulerian dedimension API exposes (dictionary/canonical.yml holds the mapping;
// a test keeps both in sync). Which metric combines with which dimension, and how it is counted,
// is decided by src/data/scope.js.
// `format` drives display: number | percent (stored as a 0..1 fraction) | currency | decimal |
// duration (seconds).
// `lowerIsBetter` flips the colour of period-over-period deltas.

// Null-prototype objects: ids come from skins, queries and shared links, and a lookup such as
// METRICS['constructor'] must not find anything.
const table = (entries) => Object.freeze(Object.assign(Object.create(null), entries));

export const METRICS = table({
	sessions: { label: 'Sessions', format: 'number' },
	pageviews: { label: 'Page views', format: 'number' },
	users: { label: 'Unique visitors', format: 'number' },
	daily_users: { label: 'Daily unique visitors', format: 'number' },
	bounce_rate: { label: 'Bounce rate', format: 'percent', lowerIsBetter: true },
	avg_time_on_page: { label: 'Avg. time on page', format: 'duration' },
	pages_per_session: { label: 'Pages / session', format: 'decimal' },
	conversions: { label: 'Sales', format: 'number' },
	revenue: { label: 'Revenue', format: 'currency' },
	conversion_rate: { label: 'Conversion rate', format: 'percent' },
	avg_order_value: { label: 'Avg. order value', format: 'currency' },
	leads: { label: 'Leads', format: 'number' },
	lead_revenue: { label: 'Lead value', format: 'currency' },
	entrances: { label: 'Entrances', format: 'number' },
	exits: { label: 'Exits', format: 'number' },
});

// `level`: visit = captured once per visit (marketing, and the "_s" session-start dimensions);
// hit = varies along the visit (pages); entry = the first page of the visit.
export const DIMENSIONS = table({
	date: { label: 'Date', level: 'time' },
	channel: { label: 'Channel', level: 'visit' },
	source: { label: 'Source', level: 'visit' },
	campaign: { label: 'Campaign', level: 'visit' },
	referrer: { label: 'Referrer', level: 'visit' },
	referrer_url: { label: 'Referrer URL', level: 'visit' },
	search_engine: { label: 'Search engine', level: 'visit' },
	search_keyword: { label: 'Search keyword', level: 'visit' },
	device: { label: 'Device', level: 'visit' },
	device_model: { label: 'Device model', level: 'visit' },
	screen_size: { label: 'Screen size', level: 'visit' },
	browser: { label: 'Browser', level: 'visit' },
	os: { label: 'Operating system', level: 'visit' },
	language: { label: 'Language', level: 'visit' },
	country: { label: 'Country', level: 'visit' },
	region: { label: 'Region', level: 'visit' },
	city: { label: 'City', level: 'visit' },
	// Order and lead attributes sit on the hit that carries the sale or the lead.
	order_type: { label: 'Order type', level: 'hit' },
	payment: { label: 'Payment method', level: 'hit' },
	lead_type: { label: 'Lead type', level: 'hit' },
	product: { label: 'Product', level: 'hit' },
	page: { label: 'Page', level: 'hit' },
	page_group: { label: 'Page group', level: 'hit' },
	landing_page: { label: 'Landing page', level: 'entry' },
});
