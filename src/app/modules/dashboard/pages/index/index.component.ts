import { Component, OnInit, AfterViewInit, OnDestroy } from '@angular/core';
import { AuthService } from 'src/app/modules/auth/services/auth.service';
import { IMemberUnitInfo } from '../../interfaces/imember-unit-info';
import { AsistanceService } from '../../services/asistance/asistance.service';
import { AsistenciasPendientesService } from '../../services/pendientes/asistencias-pendientes.service';
import { IUpdateStatusUnit } from '../../interfaces/iupdate-status-unit';
import { CacheService } from 'src/app/modules/cache/services/cache.service';
import { APP_VERSION } from 'src/app/utils/version.util';
import { PerteneceA, ProvinciasArray } from '../../constants/app.const';
import { ILoginUnitResponse } from 'src/app/modules/auth/interfaces/ilogin-unit-response';
import { Subscription } from 'rxjs';

@Component({
	selector: 'app-index',
	templateUrl: './index.component.html',
	styleUrls: ['./index.component.scss'],
})
export class IndexComponent implements OnInit, AfterViewInit, OnDestroy {
	private static readonly REFRESH_DELAY_MS = 2000;

	private enviadaSubscription: Subscription | null = null;

	readonly version = APP_VERSION;
	infoUser: IMemberUnitInfo | null = null;

	estatusAsistenciaSelected: number = 1;

	public departamento = PerteneceA;

	constructor(
		private _auth: AuthService,
		public _asistencias: AsistanceService,
		public _pendientes: AsistenciasPendientesService,
		private _cache: CacheService,
	) {}

	ngOnInit() {
		this.initUserData();
		this.enviadaSubscription = this._pendientes.enviada$.subscribe(() =>
			this.refresh(true),
		);
	}

	ionViewWillEnter(): void {
		void this._pendientes.procesar();
		void this._cache.precargar(ProvinciasArray.map(({ id }) => id));
	}

	ngOnDestroy(): void {
		this.enviadaSubscription?.unsubscribe();
	}

	initUserData(): Promise<void> {
		return this._auth.getStorageData().then((response) => {
			const [
				denominacion,
				unidadMiembroId,
				ficha,
				miembro,
				placa,
				tramo,
				esEncargado,
				accesoTotal,
				perteneceA,
				unidadId,
			] = response;

			this.infoUser = {
				denominacion,
				unidadMiembroId,
				ficha,
				miembro,
				placa,
				tramo,
				esEncargado,
				accesoTotal,
				perteneceA,
				unidadId,
			};
		});
	}

	ngAfterViewInit(): void {
		setTimeout(() => this.refresh(), IndexComponent.REFRESH_DELAY_MS);
	}

	handleRefresh(event: Event): void {
		setTimeout(() => {
			this.refresh();
			void this._pendientes.procesar();
			(event.target as HTMLIonRefresherElement | null)?.complete();
		}, IndexComponent.REFRESH_DELAY_MS);
	}

	async refreshUserData(): Promise<void> {
		if (!this.infoUser?.unidadMiembroId) {
			await this.initUserData();
		}

		if (!this.infoUser?.unidadMiembroId) {
			return;
		}

		this._auth
			.refreshUnidadMiembroInfo(this.infoUser.unidadMiembroId)
			.subscribe((data: ILoginUnitResponse) => {
				this._auth
					.saveToStorage(data)
					.then(() => this.initUserData())
					.finally(() => this.refresh());
			});
	}

	refresh(silencioso = false): void {
		if (this.infoUser?.ficha && this.infoUser.unidadMiembroId) {
			// this._asistencias.confirmUnidadEstatus(this.infoUser?.ficha)
			this._asistencias.getTotalAsistenciasUnidad(
				this.infoUser?.unidadMiembroId,
				silencioso,
			);

			this._asistencias.getAsistenciasUnidad(
				this.infoUser?.ficha.toString(),
				this.estatusAsistenciaSelected,
				silencioso,
			);
		}
	}

	changeStatus(): void {
		if (this.infoUser?.ficha) {
			const model: IUpdateStatusUnit = { ficha: this.infoUser?.ficha };
			this._asistencias.changeUnidadStatus(model);
		}
	}

	async logout(): Promise<void> {
		if (this.infoUser?.ficha) {
			const model: IUpdateStatusUnit = { ficha: this.infoUser?.ficha };
			await this._auth.logout(model);
		}
	}

	getPendingSendButtonLabel(
		cantidad: number | null,
		enviando: boolean | null,
		isConnected: boolean | null,
	): string {
		if (!isConnected) {
			return `Pendientes sin conexión: ${cantidad ?? 0}`;
		}

		return enviando
			? 'Enviando pendientes...'
			: `Enviar pendientes: ${cantidad ?? 0}`;
	}
}
