// Customer domain: the first label of the API host ("dem" in dem.api.eulerian.com).
// A DNS label: letters, digits and dashes, no leading dash. Lowercased, trimmed.
export function normalizeCustomer(value) {
	return String(value ?? '').trim().toLowerCase();
}

export function isValidCustomer(value) {
	return /^[a-z0-9][a-z0-9-]{0,62}$/.test(normalizeCustomer(value));
}
