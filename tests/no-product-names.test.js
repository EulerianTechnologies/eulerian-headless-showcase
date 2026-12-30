import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from './helpers.js';

// Skins never name the product they evoke. The word list itself must not be committed, so it is
// read from the git-ignored CLAUDE.local.md: the check runs on maintainers' machines and is
// skipped elsewhere (CI, fresh clones).
const LOCAL = join(ROOT, 'CLAUDE.local.md');
const line = existsSync(LOCAL) ? /^Forbidden:\s*(.+)$/m.exec(readFileSync(LOCAL, 'utf8'))?.[1] : null;
const words = line ? line.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean) : [];

describe.skipIf(!words.length)('no product names in the repo', () => {
	it('tracked and untracked (not ignored) files are clean', () => {
		// --others --exclude-standard adds new files git would commit; ignored files are skipped.
		const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
			.split('\n')
			.filter((f) => f && existsSync(join(ROOT, f)));
		const re = new RegExp(`\\b(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
		const hits = [];
		for (const f of files) {
			const text = readFileSync(join(ROOT, f), 'utf8');
			const m = re.exec(text);
			if (m) hits.push(`${f}: ${m[0]}`);
		}
		expect(hits).toEqual([]);
	});
});
