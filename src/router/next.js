// Where the login panel goes once the user is in. Kept apart from router/index.js, which builds
// the app's router as a side effect.

/** The page to open after login: a shared app link (`/app/<screen>?…`), or the app's first screen. */
export function afterLogin(next) {
	// Only an in-app path: the hash router cannot leave the site, but a link should not pick odd routes.
	return typeof next === 'string' && /^\/app\/[a-z0-9-]+\?/.test(next) ? next : { name: 'app' };
}
