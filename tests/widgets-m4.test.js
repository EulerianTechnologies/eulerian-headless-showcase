import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle, shownTotals } from './skin-harness.js';
import { getSkin } from '../src/skins/loader.js';
import { setSource } from '../src/data/source.js';
import { useSessionStore } from '../src/stores/session.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

const totalsOf = (w) => Object.fromEntries(shownTotals(w).filter((x) => !x.filters).map((x) => [x.metric, x.raw]));

describe('FreeformTable', () => {
	it('the rail changes rows and metrics, and the totals stay the data layer totals', async () => {
		const { wrapper } = await renderSkin(getSkin('style-3'), { screen: 'overview', period: SEPT });
		const ff = () => wrapper.find('.ehs-widget--freeform');
		const ref = (await source.query({ metrics: ['sessions', 'users', 'conversions', 'revenue', 'pages_per_session'], period: SEPT })).totals;

		// Rows: switch from channel to device.
		await ff().find('[data-dim="device"]').trigger('click');
		await settle(wrapper);
		expect(ff().findAll('tbody tr')).toHaveLength(3);
		expect(ff().find('th.is-dimension').text()).toBe('Mobile Device Type');

		// Metrics: add pages per visit, remove revenue.
		await ff().find('[data-metric-toggle="pages_per_session"]').trigger('click');
		await ff().find('[data-metric-toggle="revenue"]').trigger('click');
		await settle(wrapper);
		const shown = totalsOf(ff());
		expect(Object.keys(shown).sort()).toEqual(['conversions', 'pages_per_session', 'sessions', 'users']);
		for (const [m, v] of Object.entries(shown)) expect(v, m).toBe(ref[m]);
		wrapper.unmount();
	});

	it('greys out rail items the scope rules refuse', async () => {
		const { wrapper } = await renderSkin(getSkin('style-3'), { screen: 'overview', period: SEPT });
		const ff = wrapper.find('.ehs-widget--freeform');
		// Rows are channel (visit level): page metrics and bounces (page level only) cannot join.
		expect(ff.find('[data-metric-toggle="entrances"]').attributes('disabled')).toBeDefined();
		expect(ff.find('[data-metric-toggle="bounce_rate"]').attributes('disabled')).toBeDefined();
		expect(ff.find('[data-metric-toggle="leads"]').attributes('disabled')).toBeUndefined();
		// Pages cross visits, users, sales and revenue (scopehit); landing pages carry no sales.
		expect(ff.find('[data-dim="page"]').attributes('disabled')).toBeUndefined();
		expect(ff.find('[data-dim="landing_page"]').attributes('disabled')).toBeDefined();
		wrapper.unmount();
	});

	it('pivots: cells, column totals and the grand total agree', async () => {
		const { wrapper } = await renderSkin(getSkin('style-6'), { screen: 'report', period: SEPT });
		const ff = wrapper.find('.ehs-widget--freeform');
		const byDevice = await source.query({ metrics: ['sessions'], dimensions: ['device'], period: SEPT });
		const heads = ff.findAll('.ehs-ff__colhead').map((h) => h.text());
		expect(heads).toEqual(['Smartphone', 'Desktop', 'Tablet', 'Total']);
		// Totals row: one cell per column value per metric, sessions first.
		const totalsRow = ff.findAll('.ehs-table__totals td.is-metric').map((td) => td.text().replace(/,/g, ''));
		expect(totalsRow[0]).toBe(String(byDevice.rows[0].sessions));
		expect(Number(ff.find('td[data-metric="sessions"]').attributes('data-raw'))).toBe(byDevice.totals.sessions);
		wrapper.unmount();
	});
});

describe('SessionLog', () => {
	it('lists synthetic sessions newest first and expands a visit', async () => {
		const { wrapper } = await renderSkin(getSkin('style-6'), { screen: 'sessions', period: SEPT });
		const visits = wrapper.findAll('.ehs-log__visit');
		expect(visits).toHaveLength(20);
		expect(wrapper.find('[data-test=synthetic-notice]').text()).toBe('Synthetic sessions');
		const first = (await source.sessions(1))[0];
		expect(visits[0].text()).toContain(first.visitor_id);
		expect(visits[0].find('.ehs-log__events').exists()).toBe(false);
		await visits[0].find('.ehs-log__summary').trigger('click');
		expect(wrapper.findAll('.ehs-log__visit')[0].findAll('.ehs-log__event')).toHaveLength(first.events.length);
		wrapper.unmount();
	});

	it('says "Synthetic sessions, not your data" in live mode', async () => {
		const { wrapper } = await renderSkin(getSkin('style-5'), { screen: 'visitslog', period: SEPT });
		useSessionStore().$patch({ mode: 'live', check: { status: 'verified', result: { grid: 'g' } } });
		await flushPromises();
		expect(wrapper.find('[data-test=synthetic-notice]').text()).toBe('Synthetic sessions, not your data');
		wrapper.unmount();
	});

	it('shows the whole synthetic log in live mode, whatever the live period', async () => {
		// Live periods (this month of the real calendar) never cover the synthetic dates.
		const { wrapper } = await renderSkin(getSkin('style-5'), { screen: 'visitslog', period: { from: '2026-07-03', to: '2026-07-31' } });
		useSessionStore().$patch({ mode: 'live', check: { status: 'verified', result: { grid: 'g' } } });
		await flushPromises();
		expect(wrapper.find('.ehs-log__empty').exists()).toBe(false);
		expect(wrapper.findAll('.ehs-log__visit').length).toBeGreaterThan(0);
		wrapper.unmount();
	});

	it('explains the log window when the period has no logged sessions', async () => {
		const { wrapper } = await renderSkin(getSkin('style-5'), { screen: 'visitslog', period: { from: '2026-07-03', to: '2026-07-31' } });
		expect(wrapper.find('.ehs-log__empty').exists()).toBe(true);
		expect(wrapper.findAll('.ehs-log__visit')).toHaveLength(0);
		wrapper.unmount();
	});
});
