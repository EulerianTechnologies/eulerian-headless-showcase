import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { unzipSync, strFromU8 } from './unzip.js';
import { demo } from './helpers.js';
import { ChartStub, renderSkin, settle } from './skin-harness.js';
import { skins, getSkin } from '../src/skins/loader.js';
import { setSource } from '../src/data/source.js';
import { toCsv } from '../src/export/csv.js';
import { toXlsx } from '../src/export/xlsx.js';
import { fileName } from '../src/export/download.js';
import { apiRequest, toCurl } from '../src/data/apiRequest.js';
import { execFileSync } from 'node:child_process';
import { useSegmentsStore } from '../src/stores/segments.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

const SEPT = { from: '2026-09-01', to: '2026-09-30' };
const source = demo();
beforeAll(() => setSource(source));
afterAll(() => setSource(null));

// Downloads: capture the Blob handed to the object URL instead of saving a file.
let saved = [];
beforeAll(() => {
	URL.createObjectURL = (blob) => {
		saved.push(blob);
		return 'blob:test';
	};
	URL.revokeObjectURL = () => {};
	HTMLAnchorElement.prototype.click = function () {
		saved[saved.length - 1].filename = this.download;
	};
});
afterEach(() => (saved = []));

describe('file formats', () => {
	it('CSV quotes text, keeps numbers raw and defuses formulas', () => {
		const csv = toCsv({ columns: ['Page', 'Views'], rows: [['=HYPERLINK("x")', 12], ['a, "b"', 3.5], ['-1', null]] });
		expect(csv.startsWith('\uFEFF')).toBe(true);
		expect(csv.slice(1).split('\r\n')).toEqual(['Page,Views', `"'=HYPERLINK(""x"")",12`, '"a, ""b""",3.5', "'-1,", '']);
	});

	it('Excel writes a valid workbook: text inline, numbers as numbers', async () => {
		const blob = toXlsx({ columns: ['Ville', 'Visites'], rows: [['Montréal & <Laval>', 42]] }, 'Cities/2026');
		const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
		expect(Object.keys(files).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
		const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
		expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Montréal &amp; &lt;Laval&gt;</t></is></c><c r="B2"><v>42</v></c>');
		expect(strFromU8(files['xl/workbook.xml'])).toContain('name="Cities 2026"');
	});

	it('file names are plain ASCII', () => {
		expect(fileName(['Style #1', 'Pays / Région', '2026-09-01'], 'csv')).toBe('Style-1-Pays-Region-2026-09-01.csv');
	});
});

describe('the API request', () => {
	it('plans the Eulerian calls in demo mode, with placeholders for the token and the site', () => {
		const q = { metrics: ['sessions', 'revenue/users'], dimensions: ['channel'], filters: [], period: SEPT };
		const req = apiRequest([{ segment: null, queries: [q], results: [] }], { mode: 'demo' });
		expect(req.headers.Authorization).toBe('Bearer {your API token}');
		expect(req.url).toBe('https://{customer}.api.eulerian.{com|ca}/ea/v2/ea/{site}/report/batch/flat_aggregate.json');
		expect(req.calls.length).toBeGreaterThan(0);
		const body = JSON.stringify(req.calls[0].body);
		expect(body).toContain('2026-09-01');
		// The formula's two parts are asked, not the formula.
		expect(body).not.toContain('revenue/users');
	});

	it('repeats the exact bodies in live mode and never holds the token', () => {
		const sent = [{ reports: [{ kind: 'rt#deincoming' }] }];
		const req = apiRequest([{ segment: { name: 'Mobile' }, queries: [{}], results: [{ meta: { request: sent } }] }], {
			mode: 'live',
			residency: 'eu',
			customer: 'acme',
			site: 'demo-fr',
			token: 'SECRET',
		});
		expect(req.calls).toMatchObject([{ segment: 'Mobile', body: sent[0] }]);
		expect(req.url).toMatch(/^https:\/\/acme\.api\.eulerian\.[a-z]+\/ea\/v2\/ea\/demo-fr\/report\/batch\/flat_aggregate\.json$/);
		expect(JSON.stringify(req)).not.toContain('SECRET');
	});
});

describe('the curl script', () => {
	it('runs in a shell: the token comes from the environment, bodies arrive intact', () => {
		const body = { reports: [{ name: "it's \"quoted\" $HOME `x`" }] };
		const where = { mode: 'live', residency: 'eu', customer: 'acme', site: 'demo-fr' };
		const req = apiRequest([{ segment: { name: "Bob's" }, queries: [{}], results: [{ meta: { request: [body] } }] }], where);
		const script = toCurl(req, where);
		expect(script).not.toContain('SECRET');
		// A stub curl prints the arguments it receives, one per line.
		const stub = 'curl() { for a in "$@"; do printf "%s\\n--\\n" "$a"; done; }\n';
		const out = execFileSync('sh', ['-c', stub + script.replace('#!/bin/sh\n', '')], { env: { EULERIAN_TOKEN: 'SECRET', PATH: process.env.PATH } }).toString();
		const args = out.split('\n--\n');
		expect(args).toContain('Authorization: Bearer SECRET');
		expect(args).toContain(req.url);
		expect(JSON.parse(args[args.indexOf('--data-raw') + 1])).toEqual(body);
	});

	it('explains each call: the rows, the period total, the period and the report', () => {
		const q = { metrics: ['pageviews', 'revenue/users'], dimensions: [], granularity: 'day', filters: [], period: SEPT, compare: { from: '2026-08-02', to: '2026-08-31' } };
		const req = apiRequest([{ segment: null, queries: [q], results: [] }], { mode: 'demo' }, (id) => id.toUpperCase());
		const roles = req.calls.map((c) => c.about.join(' '));
		expect(roles[0]).toMatch(/^The widget's rows: PAGEVIEWS, REVENUE, USERS per day \(the points of the chart\)\. .*Period: 2026-09-01 to 2026-09-30\. .*GLOBAL row/);
		expect(roles[1]).toMatch(/^The period total of PAGEVIEWS, REVENUE, USERS/);
		expect(roles.filter((r) => r.includes('Previous period, for the comparison: 2026-08-02 to 2026-08-31'))).toHaveLength(2);
		// The formula is said once, at the top.
		const script = toCurl(req, { mode: 'demo' });
		expect(script.match(/REVENUE\/USERS is not an API metric/g)).toHaveLength(1);
		expect(script.split('\n').every((l) => !l.startsWith('#') || l.length <= 110)).toBe(true);
	});

	it('demo mode uses variables for the host and the site', () => {
		const q = { metrics: ['sessions'], dimensions: ['channel'], filters: [], period: SEPT };
		const script = toCurl(apiRequest([{ segment: null, queries: [q], results: [] }], { mode: 'demo' }), { mode: 'demo' });
		expect(script).toContain('"https://${EULERIAN_HOST}/ea/v2/ea/${EULERIAN_SITE}/report/batch/flat_aggregate.json"');
		expect(script).toMatch(/^curl -sS -X POST /m);
	});
});

describe('every widget has the export menu', () => {
	for (const skin of skins) {
		it(`${skin.label}: each screen`, async () => {
			for (const screen of Object.keys(skin.screens)) {
				const { wrapper } = await renderSkin(skin, { screen, period: SEPT });
				const widgets = wrapper.findAll('.ehs-widget').filter((w) => !w.classes('ehs-widget--builder'));
				for (const w of widgets) {
					await vi.waitFor(() => expect(w.find('[data-test=export-toggle]').attributes('disabled')).toBeUndefined(), { timeout: 5000 });
				}
				wrapper.unmount();
			}
		}, 30_000); // every screen of the head, rendered one after the other
	}
});

describe('exports follow what is on screen', () => {
	it('a table exports its rows, the total and the compared segments', async () => {
		const { wrapper, pinia } = await renderSkin(getSkin('style-1'), { screen: 'channels', period: SEPT });
		const segs = useSegmentsStore(pinia);
		segs.toggle('all');
		segs.toggle('p-mobile');
		await settle(wrapper);
		const table = wrapper.findAll('.ehs-widget').find((w) => w.find('table').exists());
		await vi.waitFor(() => expect(table.find('[data-test=export-toggle]').attributes('disabled')).toBeUndefined());
		await table.find('[data-test=export-toggle]').trigger('click');
		await wrapper.find('[data-test=export-csv]').trigger('click');
		expect(saved[0].filename).toMatch(/^Style-1-.*2026-09-01-2026-09-30\.csv$/);
		const lines = (await saved[0].text()).replace(/^\uFEFF/, '').trim().split('\r\n');
		const head = lines[0].split(',');
		expect(head[0]).toBe('Segments');
		const segNames = new Set(lines.slice(1).map((l) => l.split(',')[0]));
		expect([...segNames].sort()).toEqual(['All visits', 'Mobile visits'].sort());
		// One total row per segment.
		expect(lines.filter((l) => l.split(',')[1] === 'Total')).toHaveLength(2);

		// Excel: the same table.
		await table.find('[data-test=export-toggle]').trigger('click');
		await wrapper.find('[data-test=export-xlsx]').trigger('click');
		const files = unzipSync(new Uint8Array(await saved[1].arrayBuffer()));
		expect((strFromU8(files['xl/worksheets/sheet1.xml']).match(/<row /g) ?? []).length).toBe(lines.length);

		// API request: curl calls for each compared segment, shown in a panel.
		await table.find('[data-test=export-toggle]').trigger('click');
		await wrapper.find('[data-test=export-api]').trigger('click');
		const script = wrapper.find('[data-test=export-api-curl]').text();
		expect(script).toContain('(segment: All visits)');
		expect(script).toContain('(segment: Mobile visits)');
		expect(script).toContain('Bearer ${EULERIAN_TOKEN}');
		wrapper.unmount();
	});

	it('the session log exports the sessions of the period', async () => {
		const { wrapper } = await renderSkin(getSkin('style-5'), { screen: 'visitslog', period: SEPT });
		const log = wrapper.find('.ehs-widget');
		await vi.waitFor(() => expect(log.find('[data-test=export-toggle]').attributes('disabled')).toBeUndefined());
		await log.find('[data-test=export-toggle]').trigger('click');
		expect(wrapper.find('[data-test=export-api]').exists()).toBe(false); // synthetic log: no API call
		await wrapper.find('[data-test=export-csv]').trigger('click');
		const lines = (await saved[0].text()).replace(/^\uFEFF/, '').trim().split('\r\n');
		expect(lines.length).toBeGreaterThan(1);
		expect(lines.slice(1).every((l) => l.slice(0, 10) >= '2026-09-01' && l.slice(0, 10) <= '2026-09-30')).toBe(true);
		wrapper.unmount();
	});
});
