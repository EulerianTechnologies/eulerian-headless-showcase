import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { parse } from 'yaml';
import { buildCsp } from './src/config/csp.js';

const BASE = '/eulerian-headless-showcase/';

// Injects the CSP <meta> tag into the built index.html only.
// In dev, Vite's HMR client needs a websocket and inline module preloads, so a strict
// CSP would break the dev server; the policy is enforced on the deployed build.
function cspMeta() {
	return {
		name: 'csp-meta',
		apply: 'build',
		// Replaces the placeholder comment in index.html so the policy sits right after the
		// charset and before any script tag.
		transformIndexHtml(html) {
			return html.replace(
				'<!-- csp -->',
				`<meta http-equiv="Content-Security-Policy" content="${buildCsp()}" />`,
			);
		},
	};
}

// skin.yml and other YAML files become plain JS objects at build time.
// `virtual:skin-stats`: size of every skin (lines and bytes of skin.yml and theme.css) and of the
// demo data, computed at build time for the anatomy page. No skin source ships to the browser.
function skinStats() {
	const ID = 'virtual:skin-stats';
	const size = (file) => {
		const text = readFileSync(file, 'utf8');
		const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0); // a final newline ends a line, not a new one
		return { lines, bytes: Buffer.byteLength(text) };
	};
	const dirBytes = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? dirBytes(join(dir, e.name)) : statSync(join(dir, e.name)).size), 0);
	return {
		name: 'skin-stats',
		resolveId: (id) => (id === ID ? '\0' + ID : null),
		load(id) {
			if (id !== '\0' + ID) return null;
			const skins = {};
			for (const d of readdirSync('skins', { withFileTypes: true }).filter((e) => e.isDirectory())) {
				for (const f of ['skin.yml', 'theme.css']) this.addWatchFile(resolve('skins', d.name, f)); // absolute, or Vite treats it as an import
				skins[d.name] = { yml: size(join('skins', d.name, 'skin.yml')), css: size(join('skins', d.name, 'theme.css')) };
			}
			return `export default ${JSON.stringify({ skins, demoDataBytes: dirBytes('public/demo-data') })};`;
		},
	};
}

function yamlModules() {
	return {
		name: 'yaml-modules',
		transform(code, id) {
			if (!/\.ya?ml$/.test(id.split('?')[0])) return null;
			return { code: `export default ${JSON.stringify(parse(code))};`, map: null };
		},
	};
}

// Serves the MSW service worker from mocks/public in dev only, so it never lands in dist/.
function mswWorker() {
	return {
		name: 'msw-worker',
		apply: 'serve',
		configureServer(server) {
			server.middlewares.use(`${BASE}mockServiceWorker.js`, (req, res) => {
				res.setHeader('Content-Type', 'application/javascript');
				res.end(readFileSync(new URL('./mocks/public/mockServiceWorker.js', import.meta.url)));
			});
		},
	};
}

export default defineConfig({
	base: BASE,
	plugins: [vue(), yamlModules(), skinStats(), mswWorker(), cspMeta()],
	// ECharts (line, bar, pie, tree-shaken) is ~570 kB minified, ~195 kB gzipped, in its own
	// lazily loaded chunk. Raise the warning threshold above it rather than silence it entirely.
	build: { chunkSizeWarningLimit: 650 },
	test: {
		environment: 'jsdom',
		include: ['tests/**/*.test.js'],
		setupFiles: ['tests/setup.js'],
	},
});
