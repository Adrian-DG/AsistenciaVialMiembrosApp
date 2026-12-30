import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

// GeolocationPositionError.PERMISSION_DENIED
const PERMISO_DENEGADO = 1;

@Injectable({
	providedIn: 'root',
})
export class LocationService {
	/** Pide el permiso de ubicacion. Devuelve false solo si fue denegado. */
	async requestPermission(): Promise<boolean> {
		try {
			if (Capacitor.isNativePlatform()) {
				const { location, coarseLocation } =
					await Geolocation.requestPermissions();
				return location === 'granted' || coarseLocation === 'granted';
			}

			// El navegador no permite pedir el permiso por separado: la pregunta aparece al
			// solicitar la posicion.
			await Geolocation.getCurrentPosition({ timeout: 10000 });
			return true;
		} catch (error) {
			return !this.isDenied(error);
		}
	}

	/** Posicion por red: menos exacta, pero casi inmediata. Vacia si no se obtuvo. */
	async getApproximateCoordinates(): Promise<string> {
		try {
			const { coords } = await Geolocation.getCurrentPosition({
				enableHighAccuracy: false,
				timeout: 5000,
				maximumAge: 0,
			});
			return `${coords.latitude}, ${coords.longitude}`;
		} catch (error) {
			if (this.isDenied(error)) {
				throw error;
			}
			return '';
		}
	}

	/** Posicion actual, sin reutilizar una anterior, como "latitud, longitud". */
	async getCoordinates(): Promise<string> {
		const { coords } = await Geolocation.getCurrentPosition({
			enableHighAccuracy: true,
			timeout: 15000,
			maximumAge: 0,
		});
		return `${coords.latitude}, ${coords.longitude}`;
	}

	isDenied(error: unknown): boolean {
		const { code, message } = (error ?? {}) as {
			code?: unknown;
			message?: string;
		};
		return code === PERMISO_DENEGADO || /denied/i.test(message ?? '');
	}
}
