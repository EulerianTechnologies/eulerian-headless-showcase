// Test helper: reads a ZIP of stored (uncompressed) entries, as the .xlsx writer makes them, and
// checks each entry's CRC on the way.
const CRC = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();
const crc32 = (b) => {
	let c = 0xffffffff;
	for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
};

export function unzipSync(bytes) {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const end = bytes.byteLength - 22;
	if (dv.getUint32(end, true) !== 0x06054b50) throw new Error('no end of central directory');
	const count = dv.getUint16(end + 10, true);
	let p = dv.getUint32(end + 16, true);
	const out = {};
	for (let i = 0; i < count; i++) {
		if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad central header');
		const crc = dv.getUint32(p + 16, true);
		const size = dv.getUint32(p + 20, true);
		const nameLen = dv.getUint16(p + 28, true);
		const local = dv.getUint32(p + 42, true);
		const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
		if (dv.getUint32(local, true) !== 0x04034b50) throw new Error('bad local header');
		const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
		const data = bytes.subarray(start, start + size);
		if (crc32(data) !== crc) throw new Error(`bad CRC: ${name}`);
		out[name] = data;
		p += 46 + nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
	}
	return out;
}
export const strFromU8 = (b) => new TextDecoder().decode(b);
