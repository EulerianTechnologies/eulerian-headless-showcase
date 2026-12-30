import { defineStore } from 'pinia';
import { checkCredentials } from '../auth/checkCredentials.js';

// Credentials live here and nowhere else: in memory only, never persisted.
// A reload drops them by design and returns the user to the login panel.

// In-flight check, kept outside reactive state so it is never serialised or inspected.
let inflight = null;
let checkSeq = 0;

function abortInflight() {
	inflight?.abort();
	inflight = null;
	checkSeq++; // any answer still on its way is now stale
}

export const useSessionStore = defineStore('session', {
	state: () => ({
		mode: null, // 'demo' | 'live' | null (not chosen yet)
		residency: 'eu', // 'ca' | 'eu'; Europe pre-selected
		customer: '', // customer domain: {customer}.api.eulerian.{com|ca}
		token: '',
		site: '', // website_name picked among the token's sites; the {site} of every data call
		check: { status: 'idle', result: null }, // status: idle | checking | verified | failed
		entered: false,
		// Live only. Attribution rule id for marketing dimensions; null = the site's default rule.
		// Shared by every skin, like the period, so all heads show the same split.
		attribution: null,
		attributionRules: [], // [{ id, name, isDefault, type }] of the current site
		undeclared: [], // live only: neutral dimension ids the current site does not declare
		apiWait: null, // live only: { waiting, resumeAt } while calls wait for the per-minute limit
	}),
	getters: {
		verified: (s) => s.check.status === 'verified',
		isAuthenticated: (s) => s.entered && (s.mode === 'demo' || (s.mode === 'live' && s.check.status === 'verified' && Boolean(s.site))),
		/** Sites the verified token may read: [{ name, id, timezone, grid }]. */
		sites: (s) => (s.check.status === 'verified' ? s.check.result.sites : []),
	},
	actions: {
		/** Any edit after a check, successful or not, returns to unverified. */
		setField(field, value) {
			if (!['residency', 'customer', 'token'].includes(field)) throw new Error(`Unknown field ${field}`);
			this[field] = value;
			if (this.check.status !== 'idle') {
				abortInflight();
				this.check = { status: 'idle', result: null };
				this.site = '';
				if (this.mode === 'live') this.mode = null;
			}
		},

		async verify() {
			abortInflight();
			const seq = checkSeq;
			inflight = new AbortController();
			this.check = { status: 'checking', result: null };
			const result = await checkCredentials({ residency: this.residency, customer: this.customer, token: this.token }, { signal: inflight.signal });
			if (seq !== checkSeq) return; // superseded by an edit or another check
			inflight = null;
			this.check = { status: result.ok ? 'verified' : 'failed', result };
			// The first site is selected automatically; the header lets the user switch.
			this.site = result.ok ? result.sites[0].name : '';
			if (result.ok) this.mode = 'live';
		},

		selectSite(name) {
			if (!this.sites.some((s) => s.name === name)) throw new Error(`Site ${name} is not allowed for this token`);
			this.site = name;
			// Rule ids are per site.
			this.attribution = null;
			this.attributionRules = [];
			this.undeclared = [];
			this.apiWait = null;
		},

		/** Rules discovered for `site`; ignored when the user has moved to another site since. */
		setAttributionRules(site, rules) {
			if (site !== this.site) return;
			this.attributionRules = rules;
			if (!rules.some((r) => r.id === this.attribution)) this.attribution = null;
		},

		/** Undeclared dimensions found for `site`; ignored when the user has moved to another site since. */
		setApiWait(site, state) {
			if (site === this.site) this.apiWait = state;
		},
		setUndeclared(site, dims) {
			if (site === this.site) this.undeclared = dims;
		},

		/** A rule id, or null / '' for the site default (sent as no rule, which shares the cache). */
		setAttribution(id) {
			const rule = this.attributionRules.find((r) => r.id === Number(id));
			this.attribution = id === null || id === '' || !rule || rule.isDefault ? null : rule.id;
		},

		/** Demo mode needs no credentials, so any typed token is dropped right away. */
		chooseDemo() {
			abortInflight();
			this.$patch({ mode: 'demo', token: '', check: { status: 'idle', result: null } });
		},

		useCredentials() {
			this.mode = null;
		},

		enter() {
			this.entered = true;
		},

		logout() {
			abortInflight();
			this.$reset();
		},
	},
});
