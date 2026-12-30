import { useSessionStore } from '../stores/session.js';
import { useSkinStore } from '../stores/skin.js';
import { setSource } from '../data/source.js';
import { usePeriodStore } from '../stores/period.js';

/** Clears the token and the selected skin, and falls back to the demo source and its dates. */
export function logout() {
	useSessionStore().logout();
	useSkinStore().$reset();
	usePeriodStore().$reset();
	setSource(null); // drops the live source and its cache
}
