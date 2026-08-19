import { Injectable } from '@angular/core';
import { JwtHelperService } from '@auth0/angular-jwt';

/**
 * Fuente unica del token de sesion.
 *
 * Se guarda en localStorage (no en Ionic Storage) porque el interceptor necesita
 * leerlo de forma SINCRONA en cada request; Ionic Storage es asincrono y requiere
 * create() previo, lo que provocaria requests sin Authorization al arrancar la app.
 */
@Injectable({
	providedIn: 'root',
})
export class TokenService {
	// Debe coincidir con el tokenGetter configurado en JwtModule (app.module.ts).
	static readonly STORAGE_KEY = 'sigav_token';

	constructor(private _jwt: JwtHelperService) {}

	get(): string | null {
		try {
			return localStorage.getItem(TokenService.STORAGE_KEY);
		} catch {
			return null;
		}
	}

	set(token: string | null | undefined): void {
		if (!token) {
			return;
		}

		try {
			localStorage.setItem(TokenService.STORAGE_KEY, token);
		} catch {
			// Si el almacenamiento no esta disponible la sesion seguira funcionando
			// hasta que se recargue la app.
		}
	}

	clear(): void {
		try {
			localStorage.removeItem(TokenService.STORAGE_KEY);
		} catch {
			// Nada que limpiar.
		}
	}

	hasValidToken(): boolean {
		const token = this.get();
		return !!token && !this._jwt.isTokenExpired(token);
	}
}
