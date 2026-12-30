import { describe, it, expect } from 'vitest';
import { canVerify, canEnter } from '../src/auth/rules.js';

describe('canVerify', () => {
	const ok = { residency: 'eu', customer: 'dem', token: 't', status: 'idle' };
	it('needs residency, a valid customer domain and a token', () => {
		expect(canVerify(ok)).toBe(true);
		expect(canVerify({ ...ok, customer: ' Dem ' })).toBe(true); // trimmed, lowercased
		expect(canVerify({ ...ok, residency: null })).toBe(false);
		expect(canVerify({ ...ok, residency: 'us' })).toBe(false);
		expect(canVerify({ ...ok, customer: '' })).toBe(false);
		expect(canVerify({ ...ok, customer: '   ' })).toBe(false);
		expect(canVerify({ ...ok, customer: 'dem.api.eulerian.com' })).toBe(false); // the label only
		expect(canVerify({ ...ok, customer: '-dem' })).toBe(false);
		expect(canVerify({ ...ok, token: '' })).toBe(false);
	});
	it('is disabled while a check runs', () => {
		expect(canVerify({ ...ok, status: 'checking' })).toBe(false);
		expect(canVerify({ ...ok, status: 'failed' })).toBe(true);
	});
});

describe('canEnter', () => {
	// Every combination: (demo, or verified live with a site) + skin + acknowledgement enables Enter.
	const sources = [
		[null, false, ''],
		['live', false, ''],
		['live', true, ''],
		['live', true, 'demo-fr'],
		['demo', false, ''],
	];
	for (const [mode, verified, site] of sources) {
		for (const skinId of [null, 'style-2']) {
			for (const acknowledged of [false, true]) {
				const expected = (mode === 'demo' || (mode === 'live' && verified && site !== '')) && skinId !== null && acknowledged;
				it(`mode=${mode} verified=${verified} site=${site || '-'} skin=${skinId} ack=${acknowledged} → ${expected}`, () => {
					expect(canEnter({ mode, verified, site, skinId, acknowledged })).toBe(expected);
				});
			}
		}
	}
});
