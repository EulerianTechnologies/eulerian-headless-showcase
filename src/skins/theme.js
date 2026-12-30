// Loads a skin's theme.css as a <link> (allowed by the CSP's style-src 'self', unlike an
// inline <style>). Every theme scopes its rules under [data-skin="<id>"], so several themes
// can be loaded at once (all heads grid) without leaking into each other.
const loaded = new Map();

export function ensureTheme(skin) {
	if (!skin?.themeUrl || typeof document === 'undefined') return Promise.resolve();
	if (loaded.has(skin.id)) return loaded.get(skin.id);
	const p = new Promise((resolve) => {
		const link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = skin.themeUrl;
		link.dataset.skinTheme = skin.id;
		// Resolve on error too: a missing theme should degrade to the neutral look, not hang.
		link.onload = link.onerror = () => resolve();
		document.head.appendChild(link);
		// Never block the skin for long on a slow or blocked stylesheet.
		setTimeout(resolve, 3000);
	});
	loaded.set(skin.id, p);
	return p;
}
