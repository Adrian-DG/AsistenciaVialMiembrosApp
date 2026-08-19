import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, isDevMode } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { environment as production } from 'src/environments/environment.prod';
import { environment as development } from 'src/environments/environment';
import { Router } from '@angular/router';
import { IDataModel } from '../models/idata-model';
import { IStatsFilter } from '../dto/istats-filter';
import { IGuestAccessResponse } from '../models/iguest-access-response';
import { TokenService } from '../../auth/services/token.service';

@Injectable({
	providedIn: 'root',
})
export class GuestService {
	private readonly endPoint = '';

	private accessDeniedSource = new BehaviorSubject<string | null>(null);
	public accessDenied$ = this.accessDeniedSource.asObservable();

	constructor(
		private $http: HttpClient,
		private $router: Router,
		private _token: TokenService,
	) {
		this.endPoint += isDevMode() ? development.api_url : production.api_url;
	}

	checkIfGuestAuthenticated(): void {
		const value = sessionStorage.getItem('IsAuthenticated');

		// La marca de sesión sin token válido no sirve: el API rechaza las consultas.
		if (value && this._token.hasValidToken()) {
			this.$router.navigate(['guest/metrics']);
			return;
		}

		sessionStorage.removeItem('IsAuthenticated');
	}

	confirmGuestAccess(cedula: string): void {
		const params = new HttpParams().set('Cedula', cedula);
		this.$http
			.get<IGuestAccessResponse>(
				`${this.endPoint}/miembros/login-as-guest`,
				{
					params: params,
				},
			)
			.subscribe({
				next: (response: IGuestAccessResponse) => {
					if (!response?.status || !response.token) {
						this.accessDeniedSource.next(
							response?.message ??
								'No fue posible validar el acceso como invitado.',
						);
						return;
					}

					// El token de invitado habilita únicamente las consultas de
					// métricas; el interceptor lo adjunta en cada llamada.
					this._token.set(response.token);
					sessionStorage.setItem('IsAuthenticated', '1');
					this.accessDeniedSource.next(null);
					this.$router.navigate(['guest/metrics']);
				},
				error: () =>
					this.accessDeniedSource.next(
						'No fue posible validar el acceso como invitado.',
					),
			});
	}

	closeGuestSession(): void {
		this._token.clear();
		sessionStorage.removeItem('IsAuthenticated');
		this.$router.navigate(['guest']);
	}

	private GetStatsParams(filters: IStatsFilter): HttpParams {
		return new HttpParams()
			.set('estatus', filters.estatus)
			.set('initial', filters.initial.toDateString())
			.set('final', filters.final.toDateString());
	}

	getQuienReportaStats(filter: IStatsFilter): Observable<IDataModel[]> {
		const params = this.GetStatsParams(filter);
		// La ruta real del API es 'reportado-por'; 'reportadoPor' devolvía 404.
		return this.$http.get<IDataModel[]>(
			`${this.endPoint}/reportes/reportado-por`,
			{ params: params },
		);
	}
}
