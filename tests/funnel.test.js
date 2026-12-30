import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle } from './skin-harness.js';
import { getSkin } from '../src/skins/loader.js';
import { setSource, query, supports } from '../src/data/source.js';
import { widgetQuery } from '../src/skins/widgetQuery.js';
import { funnelSteps } from '../src/skins/funnel.js';
import { validateSkin } from '../src/skins/validate.js';
import { planQuery, siteContext } from '../src/data/translate.js';
import { normalizeQuery } from '../src/data/query.js';
import { useSegmentsStore } from '../src/stores/segments.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const W = { component: 'FunnelChart', dimension: 'page_group', steps: ['home', 'product', 'cart', 'checkout'], final: 'conversions' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

const counts = (wrapper) => wrapper.findAll('[data-test=funnel-count]').map((c) => Number(c.attributes('data-raw')));

describe('open funnel', () => {
	it('counts each step on its own: the visits that viewed it, then the final metric', async () => {
		const [stepsQ, finalQ] = widgetQuery(W, { period: SEPT, compare: null });
		const [r, f] = await Promise.all([query(stepsQ), query(finalQ)]);
		const steps = funnelSteps(W, r, f);
		for (const st of steps.slice(0, 4)) {
			const alone = await query({ metrics: ['sessions'], filters: [{ dim: 'page_group', op: 'eq', value: st.key }], period: SEPT });
			expect(st.count).toBe(alone.totals.sessions);
		}
		expect(steps[4]).toMatchObject({ key: 'conversions', kind: 'metric', count: f.totals.conversions });
		expect(steps[1].ofPrevious).toBeCloseTo(steps[1].count / steps[0].count, 10);
		expect(steps[3].ofFirst).toBeCloseTo(steps[3].count / steps[0].count, 10);
		expect(steps[0].ofFirst).toBeNull();
	});

	it('a value with no visits is a zero step, not a missing one', () => {
		const steps = funnelSteps({ ...W, final: null }, { rows: [{ page_group: 'home', sessions: 10 }] });
		expect(steps.map((s) => s.count)).toEqual([10, 0, 0, 0]);
		expect(steps[2].ofPrevious).toBeNull(); // 0 ÷ 0
	});

	it('is checked in skin files and answerable live for a declared page group', () => {
		const bad = { ...W, steps: ['home'] };
		const skin = { ...getSkin('style-7'), screens: { s: { id: 's', widgets: [bad] } } };
		expect(validateSkin(skin).some((p) => /2 to 6 steps/.test(p))).toBe(true);
		const ctx = siteContext([{ name: 'Groupe', desource: 2 }], []);
		const [stepsQ] = widgetQuery(W, { period: SEPT, compare: null });
		expect(supports(stepsQ)).toBe(true);
		expect(planQuery(normalizeQuery(stepsQ), ctx).bodies.length).toBeGreaterThan(0);
	});

	it('renders the steps in order, edits them, and compares segments', async () => {
		const { wrapper, pinia } = await renderSkin(getSkin('style-7'), { screen: 'funnels', period: SEPT });
		await vi.waitFor(async () => {
			await settle(wrapper);
			expect(wrapper.findAll('.ehs-funnel__step')).toHaveLength(4);
		});
		expect(wrapper.findAll('.ehs-funnel__step').map((s) => s.attributes('data-step'))).toEqual(['product', 'cart', 'checkout', 'conversions']);
		expect(wrapper.find('[data-test=funnel-note]').text()).toContain('not conversion rates');
		const before = counts(wrapper);

		// Edit: drop "cart", add a step (the first unused value), the final step becomes leads.
		await wrapper.find('[data-test=funnel-edit]').trigger('click');
		await vi.waitFor(() => expect(wrapper.find('[data-test=funnel-step-0] option[value=search]').exists()).toBe(true));
		await wrapper.find('[data-test=funnel-remove-1]').trigger('click');
		await wrapper.find('[data-test=funnel-step-1]').setValue('home');
		await wrapper.find('[data-test=funnel-final]').setValue('leads');
		await vi.waitFor(async () => {
			await settle(wrapper);
			expect(wrapper.findAll('.ehs-funnel__step').map((s) => s.attributes('data-step'))).toEqual(['product', 'home', 'leads']);
		});
		expect(counts(wrapper)[0]).toBe(before[0]);

		// Two segments: one line per segment on every step.
		const segs = useSegmentsStore(pinia);
		segs.toggle('p-mobile');
		segs.toggle('p-desktop');
		await vi.waitFor(async () => {
			await settle(wrapper);
			expect(wrapper.findAll('.ehs-funnel__step')[0].findAll('.ehs-funnel__line')).toHaveLength(2);
		});
		const [mobile, desktop] = wrapper.findAll('.ehs-funnel__step')[0].findAll('[data-test=funnel-count]').map((c) => Number(c.attributes('data-raw')));
		expect(mobile + desktop).toBeLessThanOrEqual(before[0]);
		wrapper.unmount();
	});
});
