import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { ROOT } from './helpers.js';
import { normalizeSkin } from '../src/skins/loader.js';
import { validateSkin } from '../src/skins/validate.js';

// `npm run new-skin` must always produce a skin that passes validation as generated, so the
// tutorial's first step works. Runs the real script into a temporary skins folder.
let dir;
beforeEach(async () => (dir = await mkdtemp(join(tmpdir(), 'ehs-skins-'))));
afterEach(() => rm(dir, { recursive: true, force: true }));

const run = (...args) => spawnSync(process.execPath, [join(ROOT, 'scripts/new-skin.js'), ...args, '--dir', dir], { encoding: 'utf8' });

describe('npm run new-skin', () => {
	it('generates a valid, scoped skin labelled "Style #N" with no vendor', async () => {
		const r = run('acme');
		expect(r.status, r.stderr).toBe(0);
		const raw = parse(await readFile(join(dir, 'acme/skin.yml'), 'utf8'));
		expect(raw).toMatchObject({ id: 'acme', label: 'Style #1', order: 1 });
		expect(raw).not.toHaveProperty('vendor');
		expect(validateSkin(normalizeSkin(raw))).toEqual([]);

		const css = (await readFile(join(dir, 'acme/theme.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
		const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));
		for (const sel of selectors) expect(sel).toMatch(/^\[data-skin='acme'\]/);
		expect(css).not.toMatch(/url\(|@import|@font-face|__[A-Z]+__/);
	});

	it('defaults the id to style-<next order>', async () => {
		await mkdir(join(dir, 'other'));
		run('first');
		const r = run();
		expect(r.status, r.stderr).toBe(0);
		const raw = parse(await readFile(join(dir, 'style-2/skin.yml'), 'utf8'));
		expect(raw).toMatchObject({ id: 'style-2', label: 'Style #2', order: 2 });
	});

	it('refuses bad ids, extra arguments and existing folders', () => {
		expect(run('Acme').status).toBe(1);
		expect(run('acme', 'Acme').status).toBe(1);
		expect(run('acme').status).toBe(0);
		expect(run('acme').stderr).toContain('already exists');
	});
});
