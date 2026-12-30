import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Storage } from '@ionic/storage-angular';
import { BehaviorSubject, Subject, firstValueFrom, timeout } from 'rxjs';
import { TokenService } from 'src/app/modules/auth/services/token.service';
import { generateRequestId } from 'src/app/utils/request-id.util';
import { IAsistanceCreate } from '../../interfaces/iasistance-create';
import { ICreateAsistenciaResponse } from '../../interfaces/icreate-asistencia-response';
import { AsistanceService } from '../asistance/asistance.service';

export type ResultadoEnvio =
	| { estado: 'enviada'; response: ICreateAsistenciaResponse }
	// Quedo guardada en el telefono y se enviara sola.
	| { estado: 'pendiente' }
	// No se guardo: el formulario conserva los datos.
	| { estado: 'rechazada' };

// Respuestas que no dicen nada malo de la asistencia: conviene reintentar mas tarde.
const ESTADOS_REINTENTABLES: number[] = [
	0,
	HttpStatusCode.Unauthorized,
	HttpStatusCode.Forbidden,
	HttpStatusCode.RequestTimeout,
	HttpStatusCode.Conflict,
	HttpStatusCode.TooManyRequests,
	HttpStatusCode.BadGateway,
	HttpStatusCode.ServiceUnavailable,
	HttpStatusCode.GatewayTimeout,
];

/**
 * Guarda cada asistencia en el telefono antes de enviarla y la borra solo cuando el
 * servidor confirma que la registro. El requestId evita duplicados en los reintentos.
 */
@Injectable({
	providedIn: 'root',
})
export class AsistenciasPendientesService {
	// Tiempo que el agente espera la respuesta; despues el envio sigue por su cuenta.
	private static readonly ESPERA_MS = 10_000;
	// Con mala señal las fotos tardan: no se corta antes un envio que va avanzando.
	private static readonly LIMITE_ENVIO_MS = 180_000;
	private static readonly REINTENTO_MS = 15_000;

	private cantidadSource = new BehaviorSubject<number>(0);
	public cantidad$ = this.cantidadSource.asObservable();

	private enviandoSource = new BehaviorSubject<boolean>(false);
	public enviando$ = this.enviandoSource.asObservable();

	private enviadaSource = new Subject<void>();
	public enviada$ = this.enviadaSource.asObservable();

	// Base propia: cerrar sesion vacia la de AuthService y se perderian las pendientes.
	private readonly storage = new Storage({
		name: 'sigav_pendientes',
		storeName: 'asistencias',
	});
	private lista?: Promise<void>;
	private readonly enVuelo = new Set<string>();
	private reintento?: ReturnType<typeof setTimeout>;
	private conectado = true;

	constructor(
		private _asistencia: AsistanceService,
		private _token: TokenService,
	) {
		this._asistencia.isConnected$.subscribe((conectado) => {
			const volvio = conectado && !this.conectado;
			this.conectado = conectado;
			if (volvio) {
				void this.procesar();
			}
		});
	}

	/** Hay al menos una asistencia enviandose en este momento. */
	get ocupado(): boolean {
		return this.enVuelo.size > 0;
	}

	async enviar(model: IAsistanceCreate): Promise<ResultadoEnvio> {
		const id = model.requestId;
		// Se marca antes de guardarla para que procesar() no la envie a la vez.
		this.enVuelo.add(id);

		let guardada = true;
		try {
			await this.preparar();
			await this.storage.set(id, model);
			await this.contar();
		} catch {
			// Sin espacio en el telefono se envia igual, pero hay que esperar la respuesta.
			guardada = false;
		}

		const envio = this.publicar(model, guardada);
		if (!guardada) {
			return envio;
		}

		return Promise.race([
			envio,
			new Promise<ResultadoEnvio>((resolve) =>
				setTimeout(
					() => resolve({ estado: 'pendiente' }),
					AsistenciasPendientesService.ESPERA_MS,
				),
			),
		]);
	}

	/** Intenta enviar todas las pendientes, una a la vez. */
	async procesar(): Promise<void> {
		if (this.enviandoSource.value) {
			return;
		}

		this.enviandoSource.next(true);
		try {
			await this.preparar();

			for (const id of await this.storage.keys()) {
				// Sin sesion el servidor las rechazaria; se envian al volver a entrar.
				if (!this.conectado || !this._token.get()) {
					break;
				}
				if (this.enVuelo.has(id)) {
					continue;
				}

				this.enVuelo.add(id);
				const model: IAsistanceCreate | null = await this.storage.get(id);
				if (!model) {
					this.enVuelo.delete(id);
					continue;
				}

				// Si una falla se sigue con la proxima: no debe frenar a las demas.
				await this.publicar(model, true, true);
			}
		} catch {
			// El almacenamiento no respondio: se vuelve a intentar en el proximo ciclo.
		} finally {
			this.enviandoSource.next(false);
			await this.contar().catch(() => undefined);
			this.programarReintento();
		}
	}

	private async publicar(
		model: IAsistanceCreate,
		guardada: boolean,
		conservarRechazada = false,
	): Promise<ResultadoEnvio> {
		const id = model.requestId;
		let resultado: ResultadoEnvio;

		try {
			const response = await firstValueFrom(
				this._asistencia
					.createAsistance(model)
					.pipe(timeout(AsistenciasPendientesService.LIMITE_ENVIO_MS)),
			);
			resultado = response?.status
				? { estado: 'enviada', response }
				: { estado: 'rechazada' };
		} catch (error) {
			const reintentable =
				!(error instanceof HttpErrorResponse) ||
				ESTADOS_REINTENTABLES.includes(error.status);
			resultado = {
				estado: guardada && reintentable ? 'pendiente' : 'rechazada',
			};
		}

		try {
			if (
				guardada &&
				(resultado.estado === 'enviada' ||
					(resultado.estado === 'rechazada' && !conservarRechazada))
			) {
				await this.storage.remove(id);
			}
			await this.contar();
		} catch {
			// Si no se pudo borrar, el proximo envio la reconoce como ya registrada.
		}

		this.enVuelo.delete(id);
		if (resultado.estado === 'enviada') {
			this.enviadaSource.next();
		}
		this.programarReintento();
		return resultado;
	}

	private programarReintento(): void {
		if (this.reintento !== undefined || this.cantidadSource.value === 0) {
			return;
		}

		this.reintento = setTimeout(() => {
			this.reintento = undefined;
			void this.procesar();
		}, AsistenciasPendientesService.REINTENTO_MS);
	}

	private async contar(): Promise<void> {
		this.cantidadSource.next(await this.storage.length());
	}

	private preparar(): Promise<void> {
		// Sin '??=': los WebView anteriores a Chrome 85 no lo entienden y la app no abriria.
		if (!this.lista) {
			this.lista = this.abrir().catch((error) => {
				this.lista = undefined;
				throw error;
			});
		}
		return this.lista;
	}

	private async abrir(): Promise<void> {
		await this.storage.create();

		// Versiones anteriores las dejaban en localStorage con claves numericas.
		for (const clave of Object.keys(localStorage)) {
			if (!/^\d+$/.test(clave)) {
				continue;
			}

			let anterior: IAsistanceCreate | null = null;
			try {
				anterior = JSON.parse(localStorage.getItem(clave) ?? 'null');
			} catch {
				// Ilegible: se deja donde esta, no hay nada que enviar.
			}

			if (anterior && typeof anterior === 'object') {
				const requestId = anterior.requestId || generateRequestId();
				await this.storage.set(requestId, { ...anterior, requestId });
				localStorage.removeItem(clave);
			}
		}
	}
}
