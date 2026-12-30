// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useSessionStore } from '../src/stores/session.js';
import { widgetQuery } from '../src/skins/widgetQuery.js';

// The attribution picker's state: per site, the default rule sent as no rule at all.
const RULES = [
	{ id: 1, name: 'Dernier levier payant', isDefault: false, type: 'singletouch' },
	{ id: 2, name: 'Last Clic', isDefault: true, type: 'singletouch' },
	{ id: 8, name: 'Data-Driven', isDefault: false, type: 'datadriven' },
];

describe('attribution rule', () => {
	let session;
	beforeEach(() => {
		setActivePinia(createPinia());
		session = useSessionStore();
		session.$patch({ mode: 'live', site: 'demo-fr' });
		session.setAttributionRules('demo-fr', RULES);
	});

	it('picks a rule by id (select values are strings); the default rule or an unknown id means none', () => {
		session.setAttribution('8');
		expect(session.attribution).toBe(8);
		session.setAttribution('2');
		expect(session.attribution).toBeNull();
		session.setAttribution('8');
		session.setAttribution('');
		expect(session.attribution).toBeNull();
		session.setAttribution('99');
		expect(session.attribution).toBeNull();
	});

	it('is reset by a site change and ignores rules arriving for a site already left', () => {
		session.setAttribution('8');
		session.$patch({ check: { status: 'verified', result: { sites: [{ name: 'demo-fr' }, { name: 'demo-en' }] } } });
		session.selectSite('demo-en');
		expect(session.attribution).toBeNull();
		session.setAttributionRules('demo-fr', RULES);
		expect(session.attributionRules).toEqual([]);
	});

	it('travels with every widget query only when set', () => {
		const w = { component: 'BreakdownChart', metric: 'sessions', dimension: 'channel' };
		const period = { from: '2026-09-01', to: '2026-09-30' };
		expect(widgetQuery(w, { period, compare: null, attribution: null })[0]).not.toHaveProperty('attribution');
		expect(widgetQuery(w, { period, compare: null, attribution: 8 })[0].attribution).toBe(8);
	});
});
