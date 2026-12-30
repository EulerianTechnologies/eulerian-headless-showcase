import { isValidCustomer } from '../config/customer.js';
import { RESIDENCIES } from '../config/residency.js';

// Enable rules for the login panel, kept pure so tests can cover every combination.

export function canVerify({ residency, customer, token, status }) {
	return Boolean(RESIDENCIES[residency]) && isValidCustomer(customer) && token.length > 0 && status !== 'checking';
}

/** Live mode also needs one of the token's sites picked. */
export function canEnter({ mode, verified, site, skinId, acknowledged }) {
	const source = mode === 'demo' || (mode === 'live' && verified && Boolean(site));
	return source && Boolean(skinId) && acknowledged === true;
}
