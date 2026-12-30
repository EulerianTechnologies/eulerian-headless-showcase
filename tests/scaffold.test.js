import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { buildCsp } from '../src/config/csp.js';
import { router } from '../src/router/index.js';
import { useSessionStore } from '../src/stores/session.js';

describe('CSP', () => {
	const csp = buildCsp();

	it('restricts scripts and defaults to self', () => {
		expect(csp).toContain("default-src 'self'");
		expect(csp).toContain("script-src 'self'");
		expect(csp).not.toContain('unsafe-inline');
		expect(csp).not.toContain('unsafe-eval');
	});

	it('allows connections only to self and the Eulerian API hosts of each residency', () => {
		const connect = csp.split('; ').find((d) => d.startsWith('connect-src'));
		const sources = connect.split(' ').slice(1);
		expect(sources.sort()).toEqual(["'self'", 'https://*.api.eulerian.ca', 'https://*.api.eulerian.com'].sort());
	});
});

describe('router', () => {
	it('uses hash history (GitHub Pages has no SPA fallback)', () => {
		expect(router.options.history.base).toContain('#');
	});
});

describe('session store', () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		localStorage.clear();
		sessionStorage.clear();
	});

	it('keeps the token in memory and clears it on logout', () => {
		const s = useSessionStore();
		s.$patch({ mode: 'live', residency: 'eu', grid: 'demo', token: 'secret-token', verified: true });
		expect(JSON.stringify({ ...localStorage })).not.toContain('secret-token');
		expect(JSON.stringify({ ...sessionStorage })).not.toContain('secret-token');
		s.logout();
		expect(s.token).toBe('');
		expect(s.isAuthenticated).toBe(false);
	});
});
