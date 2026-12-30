// Saves a file from the browser: a temporary object URL on a link with `download`. No request
// leaves the page, and nothing is kept once the click is done.

export function downloadFile(blob, filename) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	a.rel = 'noopener';
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A file name from readable parts: "style-1 channels 2026-09-01 2026-09-30.csv" style. */
export function fileName(parts, ext) {
	const base = parts
		.filter(Boolean)
		.join(' ')
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^A-Za-z0-9._-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 120);
	return `${base || 'export'}.${ext}`;
}
