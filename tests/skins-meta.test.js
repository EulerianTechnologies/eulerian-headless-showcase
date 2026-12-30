import { describe, it, expect } from 'vitest';
import { skins, getSkin } from '../src/skins/loader.js';
import { appTitle, DISCLAIMER_CHECKBOX, footerDisclaimer } from '../src/config/copy.js';

describe('skin registry', () => {
	it('has the eight v1 skins in order', () => {
		// Filtered, so a contributor's new skin does not fail this check.
		const v1 = ['style-1', 'style-2', 'style-3', 'style-4', 'style-5', 'style-6', 'style-7', 'style-8'];
		expect(skins.map((s) => s.id).filter((id) => v1.includes(id))).toEqual(v1);
	});

	it('at most one skin is preselected, and it is Style #1', () => {
		expect(skins.filter((s) => s.preselected).map((s) => s.id)).toEqual(['style-1']);
	});

	it('labels are "Style #N" and name no product', () => {
		for (const s of skins) {
			expect(s.label).toMatch(/^Style #\d+$/);
			expect(s).not.toHaveProperty('vendor');
		}
	});
});

describe('title rule and disclaimers', () => {
	it('app title', () => {
		expect(appTitle(getSkin('style-2'))).toBe('Eulerian Headless Showcase · Style #2');
		expect(appTitle(null)).toBe('Eulerian Headless Showcase');
	});

	it('one checkbox wording covers every style', () => {
		expect(DISCLAIMER_CHECKBOX).toContain('educational showcase');
		expect(DISCLAIMER_CHECKBOX).toContain('not endorsed by, sponsored by or affiliated with any analytics vendor');
	});

	it('every skin footer carries the trademark notice', () => {
		for (const s of skins) expect(footerDisclaimer(s)).toContain('All trademarks belong to their respective owners');
	});
});
