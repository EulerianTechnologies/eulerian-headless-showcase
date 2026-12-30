import { defineStore } from 'pinia';
import { getSkin } from '../skins/loader.js';

// The disclaimer is acknowledged once on the login panel; switching heads afterwards asks
// nothing, and SkinShell shows a permanent showcase notice instead (owner decision, Oct 10 2026).
export const useSkinStore = defineStore('skin', {
	state: () => ({
		current: null, // skin id
	}),
	getters: {
		currentSkin: (s) => getSkin(s.current),
	},
	actions: {
		select(id) {
			if (!getSkin(id)) throw new Error(`Unknown skin ${id}`);
			this.current = id;
		},
	},
});
