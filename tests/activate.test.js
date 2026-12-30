import { describe, it, expect, vi } from 'vitest';

// The credential check trims and lowercases the customer domain, so " Dem " verifies: the live
// source must get the same normalised value, or every API URL would contain the stray space.
const created = [];
vi.mock('../src/data/liveSource.js', () => ({
	createLiveSource: (opts) => {
		created.push(opts);
		return { attributionRules: Promise.resolve([]), undeclared: Promise.resolve([]) };
	},
}));
vi.mock('../src/data/source.js', () => ({ setSource: () => {} }));

const { activateLiveSite } = await import('../src/data/activate.js');

describe('activateLiveSite', () => {
	it('passes the normalised customer domain to the live source', () => {
		activateLiveSite({ residency: 'eu', customer: ' Dem ', token: 't', site: 'demo-fr', setAttributionRules: () => {}, setUndeclared: () => {}, setApiWait: () => {} });
		expect(created[0]).toMatchObject({ customer: 'dem', site: 'demo-fr' });
	});
});
