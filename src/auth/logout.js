import { useSessionStore } from '../stores/session.js';
import { useSkinStore } from '../stores/skin.js';
import { setSource } from '../data/source.js';
import { usePeriodStore } from '../stores/period.js';
import { useSegmentsStore } from '../stores/segments.js';

/** Clears the token, the selected skin and the segments, and falls back to the demo source and its dates. */
export function logout() {
	useSessionStore().logout();
	useSkinStore().$reset();
	usePeriodStore().$reset();
	useSegmentsStore().$reset(); // segments may name the user's own values (live mode)
	setSource(null); // drops the live source and its cache
}
