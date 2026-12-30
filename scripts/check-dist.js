// Launch check on the production build (run after `npm run build`; CI runs it on every push).
// Fails if dist/ breaks a HANDOFF guardrail that only shows up once the app is bundled:
//   - the CSP <meta> tag is missing or differs from src/config/csp.js;
//   - browser storage APIs appear (credentials and live data stay in memory);
//   - a dev-only shortcut leaked: a VITE_DEV_* reference (the login pre-fill, removed Dec 30 2026,
//     kept as a regression guard), a token from a local env file, the MSW mocks;
//   - a third-party host for scripts, styles or fonts appears.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildCsp } from '../src/config/csp.js';

const DIST = 'dist';

// Values from git-ignored env files (e.g. the dev pre-fill token): none of them may ship.
function localSecrets() {
	return readdirSync('.')
		.filter((f) => /^\.env(\..+)?\.local$/.test(f))
		.flatMap((f) => readFileSync(f, 'utf8').split('\n'))
		.map((line) => line.match(/^\s*VITE_DEV_TOKEN\s*=\s*(.+?)\s*$/)?.[1])
		.filter(Boolean);
}

const FORBIDDEN = [
	{ text: 'localStorage', why: 'browser storage' },
	{ text: 'sessionStorage', why: 'browser storage' },
	{ text: 'indexedDB', why: 'browser storage' },
	{ text: 'document.cookie', why: 'browser storage' },
	{ text: 'caches.open', why: 'browser storage (Cache API)' },
	{ text: 'serviceWorker.register', why: 'service worker (offline storage)' },
	{ text: 'openDatabase', why: 'browser storage (Web SQL)' },
	{ text: 'VITE_DEV_', why: 'dev pre-fill reference' },
	{ text: 'mock-valid', why: 'MSW mock handlers' },
	{ text: 'fonts.googleapis.com', why: 'runtime font loading' },
	{ text: 'fonts.gstatic.com', why: 'runtime font loading' },
	...localSecrets().map((text) => ({ text, why: 'token from a local env file', secret: true })),
];

const files = (dir) => readdirSync(dir).flatMap((e) => (statSync(join(dir, e)).isDirectory() ? files(join(dir, e)) : [join(dir, e)]));

const problems = [];
if (!existsSync(join(DIST, 'index.html'))) {
	console.error('dist/index.html not found: run `npm run build` first.');
	process.exit(1);
}
const html = readFileSync(join(DIST, 'index.html'), 'utf8');
if (!html.includes(`<meta http-equiv="Content-Security-Policy" content="${buildCsp()}" />`)) problems.push('index.html: CSP meta tag missing or out of date');
// Every <script src> and stylesheet must be served from the site itself.
for (const [, url] of html.matchAll(/(?:src|href)="((?:https?:)?\/\/[^"]+)"/g)) problems.push(`index.html: external resource ${url}`);

// Demo data is generated JSON, not code: skip it (it is large and holds no strings of interest).
for (const file of files(DIST).filter((f) => /\.(js|css|html)$/.test(f))) {
	const text = readFileSync(file, 'utf8');
	for (const f of FORBIDDEN) if (text.includes(f.text)) problems.push(`${file}: ${f.why}${f.secret ? '' : ` (${f.text})`}`); // never print a secret
}

if (problems.length) {
	console.error(`check-dist: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`);
	process.exit(1);
}
process.stdout.write('check-dist: OK (CSP, no storage, no dev shortcut, no third-party hosts)\n');
