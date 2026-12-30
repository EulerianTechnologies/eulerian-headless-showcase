import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { ROOT, demo } from './helpers.js';
import { ChartStub, renderSkin, settle, shownTotals } from './skin-harness.js';
import { skins, getSkin, normalizeSkin, navLeaves } from '../src/skins/loader.js';
import { validateSkin } from '../src/skins/validate.js';
import { createFormatter } from '../src/skins/format.js';
import { setSource } from '../src/data/source.js';
import { METRICS } from '../src/data/catalog.js';
import { PAGE_REPORT } from '../src/data/scope.js';
import { usePeriodStore } from '../src/stores/period.js';

// jsdom cannot render canvases or load stylesheets: stub the chart and resolve themes at once.
vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const ALL_SKINS = skins.map((s) => s.id);
const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const LAST7 = { from: '2026-09-24', to: '2026-09-30' };

const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

/** Reference totals straight from the data layer, for every metric, for a period. */
async function reference(period) {
	// Site-wide totals from both contexts: dimension KPIs, then the page report.
	const a = await source.query({ metrics: Object.keys(METRICS).filter((m) => !PAGE_REPORT.only.includes(m)), period });
	const b = await source.query({ metrics: PAGE_REPORT.only, period });
	return { ...a.totals, ...b.totals };
}

/** Expected value of one shown total: the plain reference, or a filtered query for filtered widgets. */
async function expected(ref, { metric, filters }, period) {
	if (!filters) return ref[metric];
	return (await source.query({ metrics: [metric], filters, period })).totals[metric];
}

describe('skin files', () => {
	it('every folder in skins/ is registered, with nothing but skin.yml and theme.css', async () => {
		const dirs = (await readdir(join(ROOT, 'skins'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
		expect(skins.map((s) => s.id).sort()).toEqual(dirs.sort());
		for (const d of dirs) expect((await readdir(join(ROOT, 'skins', d))).sort()).toEqual(['skin.yml', 'theme.css']);
	});

	it.each(skins.map((s) => [s.id, s]))('%s validates against the catalog, widgets and demo tables', (_, skin) => {
		expect(validateSkin(skin)).toEqual([]);
	});

	it.each(skins.map((s) => [s.id]))('%s theme.css scopes every rule to its own [data-skin]', async (id) => {
		const css = (await readFile(join(ROOT, 'skins', id, 'theme.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
		const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));
		expect(selectors.length).toBeGreaterThan(0);
		for (const sel of selectors) expect(sel, sel).toMatch(new RegExp(`^\\[data-skin='${id}'\\]`));
		// No remote resources: fonts and images must be bundled (and none are used yet).
		expect(css).not.toMatch(/url\(|@import|@font-face/);
	});

	it('the skin engine never branches on a skin id', async () => {
		const files = [];
		const walk = async (dir) => {
			for (const e of await readdir(dir, { withFileTypes: true })) {
				const p = join(dir, e.name);
				if (e.isDirectory()) await walk(p);
				else if (/\.(js|vue)$/.test(e.name)) files.push(p);
			}
		};
		await walk(join(ROOT, 'src'));
		const ids = skins.map((s) => s.id);
		for (const f of files) {
			const code = await readFile(f, 'utf8');
			for (const id of ids) expect(code, `${f} mentions skin id ${id}`).not.toMatch(new RegExp(`['"\`]${id}['"\`]`));
		}
	});
});

describe('same numbers in every skin', () => {
	it('every skin shows users on its overview', () => {
		for (const id of ALL_SKINS) {
			const metrics = getSkin(id).screens.overview.widgets.flatMap((w) => w.metrics ?? []);
			expect(metrics, id).toContain('users');
		}
	});

	for (const period of [SEPT, LAST7]) {
		describe(`${period.from} → ${period.to}`, () => {
			let ref;
			beforeAll(async () => (ref = await reference(period)));

			for (const id of ALL_SKINS) {
				for (const screen of navLeaves(getSkin(id)).map((n) => n.screen)) {
					it(`${id} / ${screen}: every total shown equals the data layer`, async () => {
						const skin = getSkin(id);
						const fmt = createFormatter(skin.formats);
						const { wrapper } = await renderSkin(skin, { screen, period });
						const shown = shownTotals(wrapper);
						for (const item of shown) {
							const want = await expected(ref, item, period);
							expect(item.raw, `${id}/${screen} ${item.metric}`).toBe(want);
							// The visible text is the same number in the skin's own format.
							expect(item.text).toContain(fmt.metric(METRICS[item.metric].format, want));
						}
						wrapper.unmount();
					});
				}
			}
		});
	}

	it('changing the period updates the numbers', async () => {
		const { wrapper } = await renderSkin(getSkin('style-1'), { screen: 'overview', period: SEPT });
		const before = shownTotals(wrapper).find((x) => x.metric === 'sessions').raw;
		usePeriodStore().setPreset('last7');
		await vi.waitFor(async () => {
			await settle(wrapper);
			expect(shownTotals(wrapper).find((x) => x.metric === 'sessions').raw).not.toBe(before);
		});
		expect(shownTotals(wrapper).find((x) => x.metric === 'sessions').raw).toBe((await reference(LAST7)).sessions);
		wrapper.unmount();
	});
});

describe('a new skin needs no code change', () => {
	let skin;
	beforeAll(async () => {
		const raw = parse(await readFile(join(ROOT, 'tests/fixtures/skins/test/skin.yml'), 'utf8'));
		skin = normalizeSkin(raw);
	});

	it('validates', () => {
		expect(validateSkin(skin)).toEqual([]);
	});

	it('refuses a chart height that has no CSS class (it would render 0px tall)', () => {
		const bad = normalizeSkin({
			...skin,
			screens: { ...skin.screens, overview: { widgets: [{ component: 'TimeSeriesChart', metrics: ['sessions'], height: 260 }] } },
		});
		expect(validateSkin(bad).join('\n')).toContain('height 260 must be one of');
	});

	it('renders with its own labels, formats, values and layout', async () => {
		const ref = await reference(SEPT);
		const { wrapper, router } = await renderSkin(skin, { override: true, period: SEPT });
		expect(wrapper.find('[data-skin="test"]').classes()).toContain('ehs-skin--nav-top');
		expect(wrapper.find('.ehs-skin__brand').text()).toBe('Test console');
		expect(wrapper.findAll('.ehs-kpi__label').map((l) => l.text())).toEqual(['Trips', 'Cash in', 'Bounce rate']);
		const sessions = wrapper.find('.ehs-kpi[data-metric="sessions"] .ehs-kpi__value');
		expect(Number(sessions.attributes('data-raw'))).toBe(ref.sessions);
		expect(sessions.text()).toBe(createFormatter({ number: '1.234' }).number(ref.sessions)); // "18.492"
		expect(sessions.text()).toMatch(/^\d{1,3}(\.\d{3})+$/);

		await router.push({ name: 'app', params: { screen: 'channels' } });
		await settle(wrapper);
		const cells = wrapper.findAll('tbody td.is-dimension').map((c) => c.text());
		expect(cells).toContain('Search');
		expect(cells).toContain('Typed');
		expect(wrapper.find('th').text()).toContain('Way in');
		wrapper.unmount();
	});
});

describe('formatter', () => {
	it('reads example patterns', () => {
		const us = createFormatter({ number: '1,234', percent: '12.34%', currency: '€1,234.56', duration: 'hh:mm:ss', date: 'MMM d, yyyy' });
		expect(us.number(1234567)).toBe('1,234,567');
		expect(us.percent(0.44)).toBe('44.00%');
		expect(us.currency(1738.3)).toBe('€1,738.30');
		expect(us.duration(139)).toBe('00:02:19');
		expect(us.date('2026-09-30')).toBe('Sep 30, 2026');
		const fr = createFormatter({ number: '1 234', percent: '12,3 %', currency: '1 234,56 €', duration: 'min s', date: 'dd/MM/yyyy' });
		expect(fr.number(18492)).toBe('18\u202f492'); // narrow no-break space
		expect(fr.percent(0.4417)).toBe('44,2 %');
		expect(fr.currency(60832.4)).toBe('60\u202f832,40 €');
		expect(fr.duration(139)).toBe('2 min 19s');
		expect(fr.date('2026-09-01')).toBe('01/09/2026');
		expect(createFormatter({ duration: 'm s' }).duration(139)).toBe('2m 19s');
		expect(createFormatter({ percent: '12%' }).percent(0.4417)).toBe('44%');
		expect(us.metric('percent', null)).toBe('–');
	});
});
