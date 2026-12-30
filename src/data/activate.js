import { setSource } from './source.js';
import { createLiveSource } from './liveSource.js';
import { normalizeCustomer } from '../config/customer.js';

/**
 * Points every widget at the live data of the session's current site. Called on entering live
 * mode and on each site change in the header; each call builds a fresh source (and cache).
 */
export function activateLiveSite(session) {
	const site = session.site;
	session.setApiWait(site, null);
	const source = createLiveSource(
		{ residency: session.residency, customer: normalizeCustomer(session.customer), token: session.token, site: session.site },
		// The header says when calls wait for the per-minute limit (a left site's source is ignored).
		{ onLimit: (state) => session.setApiWait(site, state) },
	);
	setSource(source);
	// The attribution picker lists this site's rules once they arrive (a late answer for a site
	// the user already left is ignored by the store).
	session.setAttributionRules(site, []);
	source.attributionRules.then((rules) => session.setAttributionRules(site, rules));
	// The header warns about dimensions the site does not declare (their reports stay empty).
	session.setUndeclared(site, []);
	source.undeclared.then((dims) => session.setUndeclared(site, dims));
}
