import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle } from './skin-harness.js';
import { getSkin } from '../src/skins/loader.js';
import { setSource } from '../src/data/source.js';
import { usePeriodStore } from '../src/stores/period.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

describe('DataTable period comparison', () => {
	it('shows the previous period and the change under every number, matched on the row', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT });
		const table = () => wrapper.find('.ehs-widget--table');
		expect(table().find('[data-test=cmp]').exists()).toBe(false);

		const period = usePeriodStore();
		period.compareOn = true;
		await settle(wrapper);
		await vi.waitFor(() => expect(table().find('[data-test=cmp]').exists()).toBe(true));

		const ref = await source.query({ metrics: ['sessions'], dimensions: ['channel'], period: SEPT, compare: period.compare });
		// Totals line: previous total of the compare period.
		const totalCell = table().find('td[data-metric=sessions]');
		expect(totalCell.find('.ehs-table__prev').text().replace(/\D/g, '')).toBe(String(ref.compare.totals.sessions));
		// First row: its own previous value, whatever the order of the previous period's rows.
		const firstRow = table().find('tbody tr');
		const name = firstRow.find('td.is-dimension').text();
		const sessionsCell = firstRow.findAll('td.is-metric')[1]; // users, then sessions
		const channel = ref.rows.find((r) => getSkin('style-1').values.channel?.[r.channel] === name || r.channel === name).channel;
		const prev = ref.compare.rows.find((r) => r.channel === channel).sessions;
		expect(sessionsCell.find('.ehs-table__prev').text().replace(/\D/g, '')).toBe(String(prev));
		expect(sessionsCell.find('.ehs-table__delta').classes().some((c) => /^is-(good|bad|flat)$/.test(c))).toBe(true);
		wrapper.unmount();
	});
});
