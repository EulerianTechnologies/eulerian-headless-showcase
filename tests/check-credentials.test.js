// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { server } from '../mocks/node.js';
import { checkCredentials, parseRetryAfter } from '../src/auth/checkCredentials.js';
import { checkMessage } from '../src/config/copy.js';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const check = (token, opts) => checkCredentials({ residency: 'eu', customer: 'demo-eu', token }, opts);
const SITES = [
	{ name: 'atelier-boreal-fr', id: '28', timezone: 'Europe/Paris', grid: 'boreal' },
	{ name: 'atelier-boreal-ca', id: '37', timezone: 'America/Toronto', grid: 'boreal' },
];

describe('credential check: the sites the token may read', () => {
	it('valid token: lists its sites', async () => {
		expect(await check('mock-valid')).toEqual({ ok: true, customer: 'demo-eu', residency: 'eu', sites: SITES });
		expect(await check('mock-onesite')).toMatchObject({ ok: true, sites: [SITES[0]] });
	});

	it('trims and lowercases the customer domain', async () => {
		expect(await checkCredentials({ residency: 'eu', customer: '  Demo-EU ', token: 'mock-valid' })).toMatchObject({ ok: true, customer: 'demo-eu' });
	});

	it('invalid token: HTTP 200 with TOKEN_INVALID', async () => {
		expect(await check('nope')).toEqual({ ok: false, reason: 'invalid_token' });
	});

	it('a token without any site', async () => {
		expect(await check('mock-nosites')).toEqual({ ok: false, reason: 'no_sites' });
	});

	it('unknown customer or wrong residency is unreachable', async () => {
		expect(await checkCredentials({ residency: 'eu', customer: 'nobody', token: 'mock-valid' })).toEqual({ ok: false, reason: 'unreachable' });
		expect(await checkCredentials({ residency: 'ca', customer: 'demo-eu', token: 'mock-valid' })).toEqual({ ok: false, reason: 'unreachable' });
	});

	it('429: rate limited, N from Retry-After', async () => {
		expect(await check('mock-ratelimit')).toEqual({ ok: false, reason: 'rate_limited', retryAfter: 30 });
	});

	it('5xx, network failure and timeout are unreachable', async () => {
		expect(await check('mock-500')).toEqual({ ok: false, reason: 'unreachable' });
		expect(await check('mock-network')).toEqual({ ok: false, reason: 'unreachable' });
		expect(await check('mock-timeout', { timeoutMs: 50 })).toEqual({ ok: false, reason: 'unreachable' });
	});

	it('defaults to a 10 second timeout', async () => {
		const { CHECK_TIMEOUT_MS } = await import('../src/config/api.js');
		expect(CHECK_TIMEOUT_MS).toBe(10_000);
	});

	it('sends the token only in the Authorization header, only to the customer host of the residency', async () => {
		const seen = [];
		server.events.on('request:start', ({ request }) => seen.push({ url: request.url, auth: request.headers.get('Authorization'), credentials: request.credentials }));
		await checkCredentials({ residency: 'ca', customer: 'demo-ca', token: 'mock-valid' });
		expect(seen).toHaveLength(1);
		expect(seen[0].url).toBe('https://demo-ca.api.eulerian.ca/ea/v2/er/account/getallowedwebsite.json');
		expect(seen[0].url).not.toContain('mock-valid');
		expect(seen[0].auth).toBe('Bearer mock-valid');
		server.events.removeAllListeners();
	});
});

describe('messages', () => {
	it('match the spec wording', () => {
		const host = 'dem.api.eulerian.com';
		expect(checkMessage({ reason: 'invalid_token' }, host)).toBe('Token is invalid or expired.');
		expect(checkMessage({ reason: 'no_sites' }, host)).toBe('This token has no access to any site.');
		expect(checkMessage({ reason: 'rate_limited', retryAfter: 30 }, host)).toBe('Too many attempts. Retry in 30 seconds.');
		expect(checkMessage({ reason: 'unreachable' }, host)).toBe('Could not reach dem.api.eulerian.com. Check the customer domain and the residency, or try again later.');
	});

	it('Retry-After accepts seconds and HTTP dates', () => {
		const now = Date.parse('2026-10-10T10:00:00Z');
		expect(parseRetryAfter('42', now)).toBe(42);
		expect(parseRetryAfter('Sat, 10 Oct 2026 10:01:30 GMT', now)).toBe(90);
		expect(parseRetryAfter(null, now)).toBe(60);
	});
});
