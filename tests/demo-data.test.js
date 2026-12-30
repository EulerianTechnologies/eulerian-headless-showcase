// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, readFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parse } from 'yaml';
import { DEMO_DIR, ROOT, fsLoad } from './helpers.js';
import { METRICS, DIMENSIONS } from '../src/data/catalog.js';

const run = promisify(execFile);
const GENERATOR = join(ROOT, 'tools/make-demo-data.pl');

async function listFiles(dir, prefix = '') {
	const out = [];
	for (const e of await readdir(dir, { withFileTypes: true })) {
		if (e.isDirectory()) out.push(...(await listFiles(join(dir, e.name), `${prefix}${e.name}/`)));
		else out.push(prefix + e.name);
	}
	return out.sort();
}

const hasPerl = await run('perl', ['-v']).then(
	() => true,
	() => false,
);

describe('generated demo data', () => {
	it('stays under the 5 MB budget', async () => {
		let bytes = 0;
		for (const f of await listFiles(DEMO_DIR)) bytes += (await stat(DEMO_DIR + f)).size;
		expect(bytes).toBeLessThan(5 * 1024 * 1024);
	});

	it('visits.json: one row per visit, every day in the date dictionary', async () => {
		const data = await fsLoad('visits.json');
		expect(data.columns).toEqual(['date', 'channel', 'source', 'campaign', 'device', 'browser', 'os', 'country', 'city', 'visitor', 'pages', 'sales', 'leads', 'times']);
		expect(data.dict.date).toHaveLength(90);
		expect(data.page_group_of).toHaveLength(data.dict.page.length);
		const meta = await fsLoad('meta.json');
		expect(data.rows).toHaveLength(meta.dataset.sessions);
	});

	it('session log: 4 files of 500, newest first, Appendix B shape', async () => {
		const pages = await Promise.all([1, 2, 3, 4].map((n) => fsLoad(`sessions/page-00${n}.json`)));
		const all = pages.flat();
		expect(pages.map((p) => p.length)).toEqual([500, 500, 500, 500]);
		const starts = all.map((s) => s.start);
		expect(starts).toEqual([...starts].sort().reverse());
		const s = all[0];
		expect(Object.keys(s).sort()).toEqual(['browser', 'campaign', 'channel', 'city', 'country', 'device', 'events', 'os', 'returning', 'session_id', 'source', 'start', 'visitor_id'].sort());
		expect(s.events[0]).toMatchObject({ t: 0, type: 'page' });
		const order = all.flatMap((x) => x.events).find((e) => e.type === 'order');
		expect(order).toMatchObject({ name: 'purchase', currency: 'EUR' });
		expect(Object.keys(order).some((k) => k.startsWith('_'))).toBe(false);
		const lead = all.flatMap((x) => x.events).find((e) => e.type === 'lead');
		expect(lead).toMatchObject({ name: 'quote_request', currency: 'EUR' });
	});
});

describe('dictionary', () => {
	it('canonical.yml lists exactly the catalog ids', async () => {
		const yml = parse(await readFile(join(ROOT, 'dictionary/canonical.yml'), 'utf8'));
		expect(Object.keys(yml.metrics).sort()).toEqual(Object.keys(METRICS).sort());
		expect(Object.keys(yml.dimensions).sort()).toEqual(Object.keys(DIMENSIONS).sort());
	});
});

describe.skipIf(!hasPerl)('generator', () => {
	it('two runs give identical files, identical to the committed data', async () => {
		const dirs = await Promise.all([mkdtemp(join(tmpdir(), 'ehs-a-')), mkdtemp(join(tmpdir(), 'ehs-b-'))]);
		try {
			await Promise.all(dirs.map((d) => run('perl', [GENERATOR, '--out', d])));
			const committed = await listFiles(DEMO_DIR);
			for (const d of dirs) expect(await listFiles(d)).toEqual(committed);
			for (const f of committed) {
				const ref = await readFile(DEMO_DIR + f);
				for (const d of dirs) expect((await readFile(join(d, f))).equals(ref), f).toBe(true);
			}
		} finally {
			await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
		}
	}, 60_000);
});
