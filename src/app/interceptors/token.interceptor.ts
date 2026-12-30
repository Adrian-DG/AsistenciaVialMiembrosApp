import { Injectable, isDevMode } from '@angular/core';
import {
	HttpRequest,
	HttpHandler,
	HttpEvent,
	HttpInterceptor,
	HttpErrorResponse,
	HttpStatusCode,
} from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, throwError } from 'rxjs';
import { environment as Dev } from 'src/environments/environment';
import { environment as Prod } from 'src/environments/environment.prod';
import { APP_VERSION } from 'src/app/utils/version.util';
import { TokenService } from '../modules/auth/services/token.service';

/**
 * Adjunta el token de sesion (unidad o invitado) a cada llamada al API y reacciona
 * a las respuestas 401/403.
 *
 * Solo se agrega el header a las URLs del API para no filtrar el token a terceros.
 */
@Injectable()
export class TokenInterceptor implements HttpInterceptor {
	private readonly apiUrl = isDevMode() ? Dev.api_url : Prod.api_url;

	// Endpoints previos al login: no hay token todavia y deben seguir siendo anonimos.
	private readonly anonymousEndpoints = [
		'/auth/login',
		'/unidadmiembro/create',
		'/miembros/confirm',
		'/miembros/createApp',
		'/miembros/login-as-guest',
		'/unidades/confirm',
	];

	constructor(
		private _token: TokenService,
		private $router: Router,
	) {}

	intercept(
		request: HttpRequest<unknown>,
		next: HttpHandler,
	): Observable<HttpEvent<unknown>> {
		const authorizedRequest = this.withAuthorization(request);

		return next.handle(authorizedRequest).pipe(
			catchError((error: HttpErrorResponse) => {
				if (this.isSessionError(error)) {
					this.onSessionExpired();
				}

				return throwError(() => error);
			}),
		);
	}

	private withAuthorization(
		request: HttpRequest<unknown>,
	): HttpRequest<unknown> {
		const token = this._token.get();

		if (!token || !this.isApiRequest(request.url)) {
			return request;
		}

		if (this.isAnonymousEndpoint(request.url)) {
			return request;
		}

		return request.clone({
			setHeaders: {
				Authorization: `Bearer ${token}`,
				// Permite saber en el servidor que agentes tienen una version atrasada.
				'X-App-Version': APP_VERSION,
			},
		});
	}

	private isApiRequest(url: string): boolean {
		return url.startsWith(this.apiUrl);
	}

	private isAnonymousEndpoint(url: string): boolean {
		// Se compara la ruta completa (sin query) porque un 'includes' haría que
		// '/unidades/confirm' capturara también a '/unidades/confirmStatus'.
		const path = url.split('?')[0];

		return this.anonymousEndpoints.some((endpoint) =>
			path.endsWith(endpoint),
		);
	}

	private isSessionError(error: HttpErrorResponse): boolean {
		return (
			error?.status === HttpStatusCode.Unauthorized ||
			error?.status === HttpStatusCode.Forbidden
		);
	}

	/**
	 * El token venció o fue rechazado: se descarta la sesión y se envía al login.
	 * No se limpia el resto del storage aquí para no perder las asistencias
	 * pendientes de envío.
	 */
	private onSessionExpired(): void {
		this._token.clear();

		// El invitado vuelve a su propia pantalla de acceso, no a la de la unidad.
		const isGuestSession = this.$router.url.startsWith('/guest');

		if (isGuestSession) {
			sessionStorage.removeItem('IsAuthenticated');
			void this.$router.navigateByUrl('guest');
			return;
		}

		void this.$router.navigateByUrl('auth/signin');
	}
}
