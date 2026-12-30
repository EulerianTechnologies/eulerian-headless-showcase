// Scaffolds a new skin from scripts/skin-template/: npm run new-skin [-- <id>]
// Example: npm run new-skin  →  skins/style-9/{skin.yml,theme.css}, labelled "Style #9".
// Skins never name the product they evoke: the label is always "Style #<order>".
// Options: <id> (default style-<order>), --dir <skins folder> (tests).
import { readFile, writeFile, mkdir, readdir, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
	const opts = { positional: [] };
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === '--dir') opts[argv[i].slice(2)] = argv[++i];
		else opts.positional.push(argv[i]);
	}
	return opts;
}

function fail(msg) {
	console.error(`new-skin: ${msg}`);
	console.error('Usage: npm run new-skin [-- <id>]');
	process.exit(1);
}

/** Next free `order`: one after the highest order among existing skins. */
async function nextOrder(dir) {
	let max = 0;
	for (const d of await readdir(dir, { withFileTypes: true })) {
		if (!d.isDirectory()) continue;
		const yml = await readFile(join(dir, d.name, 'skin.yml'), 'utf8').catch(() => '');
		const m = /^order:\s*(\d+)/m.exec(yml);
		if (m) max = Math.max(max, Number(m[1]));
	}
	return max + 1;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.positional.length > 1) fail('only one argument, the skin id.');
const skinsDir = opts.dir ?? join(HERE, '..', 'skins');
const order = await nextOrder(skinsDir);
const id = opts.positional[0] ?? `style-${order}`;
if (!/^[a-z][a-z0-9-]{1,30}$/.test(id)) fail(`id "${id}" must be lowercase letters, digits or dashes (e.g. "style-9").`);
const label = `Style #${order}`;

const target = join(skinsDir, id);
if (await access(target).then(() => true, () => false)) fail(`skins/${id} already exists.`);

const fill = (text) => text.replaceAll('__ID__', id).replaceAll('__LABEL__', label).replaceAll('__ORDER__', String(order));

await mkdir(target, { recursive: true });
for (const file of ['skin.yml', 'theme.css']) {
	const tpl = await readFile(join(HERE, 'skin-template', file), 'utf8');
	await writeFile(join(target, file), fill(tpl));
}

process.stdout.write(`Created skins/${id}/skin.yml and skins/${id}/theme.css (${label}, order ${order}).

Next steps:
  1. npm run dev, choose "Explore with demo data", pick ${label}.
  2. Edit skins/${id}/skin.yml (wording, menu, screens) and theme.css (look). The page reloads.
  3. npm run check-skins until it is green.
Tutorial: docs/skin-tutorial.md
`);
