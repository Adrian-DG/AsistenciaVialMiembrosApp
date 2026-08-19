/**
 * Genera una clave de idempotencia (UUID v4) para identificar una solicitud.
 *
 * Se usa crypto.randomUUID cuando el WebView lo soporta y se cae a un generador
 * basado en crypto.getRandomValues, porque los WebView de Android mas viejos que
 * usan las unidades no exponen randomUUID.
 */
export function generateRequestId(): string {
	const cryptoRef = globalThis.crypto as Crypto | undefined;

	if (typeof cryptoRef?.randomUUID === 'function') {
		return cryptoRef.randomUUID();
	}

	if (typeof cryptoRef?.getRandomValues === 'function') {
		const bytes = cryptoRef.getRandomValues(new Uint8Array(16));

		// Version 4 y variante RFC 4122.
		bytes[6] = (bytes[6] & 0x0f) | 0x40;
		bytes[8] = (bytes[8] & 0x3f) | 0x80;

		const hex = Array.from(bytes, (byte) =>
			byte.toString(16).padStart(2, '0'),
		).join('');

		return [
			hex.slice(0, 8),
			hex.slice(8, 12),
			hex.slice(12, 16),
			hex.slice(16, 20),
			hex.slice(20),
		].join('-');
	}

	// Ultimo recurso: no es criptograficamente seguro, pero basta para deduplicar.
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
		const random = (Math.random() * 16) | 0;
		const value = char === 'x' ? random : (random & 0x3) | 0x8;
		return value.toString(16);
	});
}
