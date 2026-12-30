// The only function that turns the token into a request header (Eulerian: Bearer).
export function authHeaders(token) {
	return { Authorization: `Bearer ${token}` };
}

export const CHECK_TIMEOUT_MS = 10_000;

// Credential check: the sites the token may read. Each site's `website_name` is the {site} of
// every data call. See docs/eulerian-api.md.
export const SITES_PATH = '/er/account/getallowedwebsite.json';
