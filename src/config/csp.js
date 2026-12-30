import { API_ORIGIN_PATTERNS } from './residency.js';

// Content-Security-Policy injected as a <meta> tag at build time (GitHub Pages cannot set headers).
// style-src: 'self' only. Vue and ECharts set inline styles through the CSSOM (el.style.*),
// which CSP does not restrict, so 'unsafe-inline' is not needed. Revisit if a later
// milestone adds a dependency that writes style attributes or <style> tags.
// frame-ancestors is ignored in <meta> CSP, so it is omitted.
export function buildCsp() {
	return [
		"default-src 'self'",
		`connect-src 'self' ${API_ORIGIN_PATTERNS.join(' ')}`,
		"script-src 'self'",
		"style-src 'self'",
		"img-src 'self' data:",
		"font-src 'self'",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'none'",
	].join('; ');
}
