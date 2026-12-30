import { Injectable, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { LoadingController, ToastController } from '@ionic/angular';
import { filter, firstValueFrom, merge } from 'rxjs';
import { AsistenciasPendientesService } from 'src/app/modules/dashboard/services/pendientes/asistencias-pendientes.service';
import { SpinnerService } from '../spinner/spinner.service';

const REVISION_MS = 30 * 60 * 1000;
// Al volver a la app se revisa de nuevo, pero no en cada cambio rapido de pantalla.
const REVISION_MINIMA_MS = 5 * 60 * 1000;
const REINTENTO_RECARGA_MS = 5000;
const AVISO_MS = 2000;
// Evita recargar una y otra vez si una version publicada quedo dañada.
const ENTRE_RECARGAS_MS = 5 * 60 * 1000;
const CLAVE_RECARGA = 'sigav_ultima_recarga';
// La unica pantalla sin datos a medio escribir; al recargar se vuelve a ella.
const RUTA_SEGURA = '/dashboard';
const DIALOGOS =
	'ion-alert, ion-modal, ion-popover, ion-action-sheet, ion-loading';

@Injectable({
	providedIn: 'root',
})
export class NewVersionService {
	// Hay una version descargada que solo falta aplicar recargando.
	private hayVersionLista = false;
	private recargaProgramada = false;
	private ultimaRevision = 0;

	private readonly FAILED_UPDATE: string =
		'La actualizacion de la app ha fallado';
	private readonly FOUND_AVAILABLE_UPDATE: string =
		'Se ha detectado una nueva versión del la App, se iniciara la descarga';
	private readonly DOWNLOADING_UPDATE: string =
		'Se esta descargando la actualización.';
	private readonly NO_NEW_VERSIONS_FOUND: string =
		'No se han encontrado nuevas versiones disponibles';
	private readonly DEFAULT_DURATION: number = 3000;

	constructor(
		private swUpdate: SwUpdate,
		private zone: NgZone,
		private _toast: ToastController,
		private _loading: LoadingController,
		private $router: Router,
		private _pendientes: AsistenciasPendientesService,
		private _spinner: SpinnerService
	) {}

	/**
	 * Busca versiones nuevas mientras la app esta abierta y la recarga para aplicarlas,
	 * pero solo cuando el agente no pierde nada.
	 */
	checkForUpdateAutomatically(): void {
		if (!this.swUpdate.isEnabled) {
			return;
		}

		merge(
			this.swUpdate.versionUpdates.pipe(
				filter(({ type }) => type === 'VERSION_READY')
			),
			// La version en uso ya no se puede completar: solo se arregla recargando.
			this.swUpdate.unrecoverable
		).subscribe(() => {
			this.hayVersionLista = true;
			void this.recargarSiEsSeguro();
		});

		// El service worker ya revisa por su cuenta al abrir la app.
		this.ultimaRevision = Date.now();

		// Fuera de Angular: un temporizador permanente no debe provocar redibujados.
		this.zone.runOutsideAngular(() => {
			setInterval(() => void this.revisar(), REVISION_MS);
			document.addEventListener('visibilitychange', () => {
				if (
					document.visibilityState === 'visible' &&
					Date.now() - this.ultimaRevision > REVISION_MINIMA_MS
				) {
					void this.revisar();
				}
			});
		});
	}

	private async revisar(): Promise<void> {
		this.ultimaRevision = Date.now();
		try {
			await this.swUpdate.checkForUpdate();
		} catch {
			// Sin conexion: se vuelve a revisar mas tarde.
		}
	}

	private async recargarSiEsSeguro(): Promise<void> {
		if (this.recargaProgramada) {
			return;
		}
		this.recargaProgramada = true;

		if (await this.puedeRecargar()) {
			const toast = await this._toast.create({
				message: 'Actualizando la aplicación...',
				duration: AVISO_MS,
				position: 'top',
				color: 'secondary',
			});
			await toast.present();
			await toast.onDidDismiss();

			// Durante el aviso el agente pudo abrir un formulario.
			if (await this.puedeRecargar()) {
				sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()));
				this.recargar();
				return;
			}
		}

		this.zone.runOutsideAngular(() =>
			setTimeout(() => {
				this.recargaProgramada = false;
				void this.recargarSiEsSeguro();
			}, REINTENTO_RECARGA_MS)
		);
	}

	private async puedeRecargar(): Promise<boolean> {
		const ultima = Number(sessionStorage.getItem(CLAVE_RECARGA) ?? 0);

		return (
			this.$router.url.split('?')[0] === RUTA_SEGURA &&
			!this.$router.getCurrentNavigation() &&
			Date.now() - ultima > ENTRE_RECARGAS_MS &&
			!this._pendientes.ocupado &&
			!(await firstValueFrom(this._spinner.isLoading$)) &&
			!this.hayDialogoAbierto()
		);
	}

	private hayDialogoAbierto(): boolean {
		return Array.from(document.querySelectorAll(DIALOGOS)).some(
			(dialogo) =>
				!dialogo.classList.contains('overlay-hidden') &&
				dialogo.getClientRects().length > 0
		);
	}

	protected recargar(): void {
		document.location.reload();
	}

	checkForUpdateManually(): void {
		console.log('check updtade on click');
		if (!this.swUpdate.isEnabled) {
			console.log('swupdate is disable!!');
			return;
		}

		this.zone.runOutsideAngular(async () => {
			const toast = await this._toast.create({
				duration: this.DEFAULT_DURATION,
				position: 'top',
				color: 'secondary',
			});

			try {
				// checkForUpdate() devuelve false si la version nueva ya se habia descargado.
				if (
					(await this.swUpdate.checkForUpdate()) ||
					this.hayVersionLista
				) {
					toast.message = this.FOUND_AVAILABLE_UPDATE;
					await toast.present();
					await toast.onDidDismiss();

					const loading = await this._loading.create({
						message: this.DOWNLOADING_UPDATE,
						duration: this.DEFAULT_DURATION,
						animated: true,
					});
					await loading.present();
					await loading.onDidDismiss();

					// Al recargar, el service worker entrega la version nueva.
					this.recargar();
				} else {
					toast.message = this.NO_NEW_VERSIONS_FOUND;
					toast.color = 'warning';
					await toast.present();
					await toast.onDidDismiss();
				}
			} catch (error) {
				console.error('Error: ', error);
				toast.message = this.FAILED_UPDATE;
				toast.color = 'danger';
				await toast.present();
			}
		});
	}
}
