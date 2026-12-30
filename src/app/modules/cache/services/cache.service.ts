import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import {
	BehaviorSubject,
	EMPTY,
	Observable,
	catchError,
	concat,
	distinctUntilChanged,
	firstValueFrom,
	from,
	map,
	of,
	switchMap,
} from 'rxjs';
import { Storage } from '@ionic/storage-angular';
import { SIN_SPINNER } from 'src/app/interceptors/loading.interceptor';
import { GenericService } from '../../generic/services/generic.service';
import { IGenericEnum } from '../interfaces/igeneric-enum';
import { prepararOpciones } from 'src/app/utils/catalogo.util';
import { AlertController } from '@ionic/angular';

type Filtros = Record<string, number>;

const CLAVE_PRECARGA = '_precarga';
const VIGENCIA_PRECARGA_MS = 24 * 60 * 60 * 1000;
// Accidente y asistencia.
const CATEGORIAS = [1, 2];

@Injectable({
	providedIn: 'root',
})
export class CacheService extends GenericService {
	private vehiculoTiposSource = new BehaviorSubject<IGenericEnum[]>([]);
	public vehiculoTipos$ = this.vehiculoTiposSource.asObservable();

	private vehiculoColoresSource = new BehaviorSubject<IGenericEnum[]>([]);
	public vehiculoColor$ = this.vehiculoColoresSource.asObservable();

	private vehiculoMarcaSource = new BehaviorSubject<IGenericEnum[]>([]);
	public vehiculoMarca$ = this.vehiculoMarcaSource.asObservable();

	private vehiculoModeloSource = new BehaviorSubject<IGenericEnum[]>([]);
	public vehiculoModelo$ = this.vehiculoModeloSource.asObservable();

	private provinciaSource = new BehaviorSubject<IGenericEnum[]>([]);
	public provincias$ = this.provinciaSource.pipe(map(prepararOpciones));

	private municipiosSource = new BehaviorSubject<IGenericEnum[]>([]);
	public municipios$ = this.municipiosSource.pipe(map(prepararOpciones));

	private tipoAsistenciaSource = new BehaviorSubject<IGenericEnum[]>([]);
	public tipoAsistencia$ = this.tipoAsistenciaSource.asObservable();

	private rangosSource = new BehaviorSubject<IGenericEnum[]>([]);
	public rangos$ = this.rangosSource.asObservable();

	private hospitalesSource = new BehaviorSubject<IGenericEnum[]>([]);
	public hospitales$ = this.hospitalesSource.asObservable();

	private nacionalidadesSource = new BehaviorSubject<IGenericEnum[]>([]);
	public nacionalidades$ = this.nacionalidadesSource.asObservable();

	private miembrosPreHospitalariaSource = new BehaviorSubject<IGenericEnum[]>(
		[]
	);
	public miembrosPreHospitalaria$ =
		this.miembrosPreHospitalariaSource.asObservable();

	private unidadesSource = new BehaviorSubject<IGenericEnum[]>([]);
	public unidades$ = this.unidadesSource.asObservable();

	private catalogos?: Promise<Storage>;
	private precargando = false;

	private readonly sources = {
		VehiculoTipo: (value: IGenericEnum[]) =>
			this.vehiculoTiposSource.next(value),
		VehiculoColores: (value: IGenericEnum[]) =>
			this.vehiculoColoresSource.next(value),
		VehiculoMarca: (value: IGenericEnum[]) =>
			this.vehiculoMarcaSource.next(value),
		VehiculoModelo: (value: IGenericEnum[]) =>
			this.vehiculoModeloSource.next(value),
		provincias: (value: IGenericEnum[]) => this.provinciaSource.next(value),
		municipios: (value: IGenericEnum[]) =>
			this.municipiosSource.next(value),
		TipoAsistencia: (value: IGenericEnum[]) =>
			this.tipoAsistenciaSource.next(value),
		rangos: (value: IGenericEnum[]) => this.rangosSource.next(value),
		hospitales: (value: IGenericEnum[]) =>
			this.hospitalesSource.next(value),
		nacionalidades: (value: IGenericEnum[]) =>
			this.nacionalidadesSource.next(value),
		filter_provicias: (value: IGenericEnum[]) =>
			this.provinciaSource.next(value),
	};

	constructor(
		protected override $http: HttpClient,
		protected override _alert: AlertController
	) {
		super($http, _alert);
		this.endPoint += '/cache';
	}

	getResource(resource: string): void {
		const sourcesKeys = Object.entries(this.sources);
		console.log(resource);
		this.$http
			.get<IGenericEnum[]>(`${this.endPoint}/${resource}`)
			.subscribe((data: IGenericEnum[]) => {
				console.log(data);
				const key = sourcesKeys.findIndex((x) => x[0] == resource);
				console.log(key);
				console.log(sourcesKeys[key]);
				sourcesKeys[key][1](data);
			});
	}

	getResourceById(resource: string, id: number): void {
		const params = new HttpParams().set('id', id);
		const sourcesKeys = Object.entries(this.sources);
		console.log(resource);
		this.$http
			.get<IGenericEnum[]>(`${this.endPoint}/${resource}`, {
				params: params,
			})
			.subscribe((data: IGenericEnum[]) => {
				console.log(data);
				const key = sourcesKeys.findIndex((x) => x[0] == resource);
				console.log(key);
				console.log(sourcesKeys[key]);
				sourcesKeys[key][1](data);
			});
	}

	getDataOnIdFilters(resource: string, tipo: number, marca: number): void {
		const params = new HttpParams().set('tipo', tipo).set('marca', marca);
		const sourcesKeys = Object.entries(this.sources);
		console.log(resource);
		this.$http
			.get<IGenericEnum[]>(`${this.endPoint}/${resource}`, {
				params: params,
			})
			.subscribe((data: IGenericEnum[]) => {
				console.log(data);
				const key = sourcesKeys.findIndex((x) => x[0] == resource);
				console.log(key);
				console.log(sourcesKeys[key]);
				sourcesKeys[key][1](data);
			});
	}

	GetMiembrosPreHospitalaria(): void {
		if (!(this.miembrosPreHospitalariaSource.value.length > 0)) {
			this.$http
				.get<IGenericEnum[]>(
					`${this.env}/miembros/miembros-pre-hospitalaria`
				)
				.subscribe((data: IGenericEnum[]) =>
					this.miembrosPreHospitalariaSource.next(data)
				);
		}
	}

	GetUnidadesAlfaByTramo(tramoId: number): void {
		const params = new HttpParams().set('tramoId', tramoId);
		this.$http
			.get<IGenericEnum[]>(
				`${this.endPoint}/filter-unidades-alfa-by-tramo`,
				{ params: params }
			)
			.subscribe((response: IGenericEnum[]) =>
				this.unidadesSource.next(response)
			);
	}

	getMarcas(): Observable<IGenericEnum[]> {
		return this.getCatalogo('VehiculoMarca');
	}

	getModelosByMarca(
		marcaId: number,
		tipo: number
	): Observable<IGenericEnum[]> {
		return this.getCatalogo('VehiculoModelo', { tipo, marca: marcaId });
	}

	getMunicipiosByProvincia(provinciaId: number): Observable<IGenericEnum[]> {
		return this.getCatalogo('municipios', { id: provinciaId });
	}

	getTiposAsistenciaByCategoria(
		categoriaId: number
	): Observable<IGenericEnum[]> {
		return this.getCatalogo('TipoAsistencia', { id: categoriaId });
	}

	/**
	 * Descarga, como mucho una vez al dia, las listas que hacen falta para registrar una
	 * asistencia sin conexion. Los modelos no se incluyen porque son demasiados: se
	 * guardan los que se van consultando.
	 */
	async precargar(provinciaIds: number[]): Promise<void> {
		if (this.precargando) {
			return;
		}

		this.precargando = true;
		try {
			const storage = await this.abrirCatalogos();
			const ultima = (await storage.get(CLAVE_PRECARGA)) ?? 0;
			if (Date.now() - ultima < VIGENCIA_PRECARGA_MS) {
				return;
			}

			// De una en una, para no competir con lo que el agente este haciendo.
			await this.descargar('VehiculoMarca');
			for (const id of CATEGORIAS) {
				await this.descargar('TipoAsistencia', { id });
			}
			for (const id of provinciaIds) {
				await this.descargar('municipios', { id });
			}
			await storage.set(CLAVE_PRECARGA, Date.now());
		} catch {
			// Sin conexion o sin espacio: se intenta de nuevo al volver al inicio.
		} finally {
			this.precargando = false;
		}
	}

	/**
	 * Emite primero la lista guardada en el telefono y despues la del servidor, si
	 * cambio. Solo falla cuando no hay ninguna de las dos.
	 */
	private getCatalogo(
		recurso: string,
		filtros: Filtros = {}
	): Observable<IGenericEnum[]> {
		return from(this.leer(recurso, filtros)).pipe(
			switchMap((guardada) => {
				const servidor$ = from(this.descargar(recurso, filtros));
				return guardada
					? concat(
							of(guardada),
							servidor$.pipe(catchError(() => EMPTY))
					  )
					: servidor$;
			}),
			distinctUntilChanged(
				(a, b) => JSON.stringify(a) === JSON.stringify(b)
			)
		);
	}

	private async descargar(
		recurso: string,
		filtros: Filtros = {}
	): Promise<IGenericEnum[]> {
		const data = await firstValueFrom(
			this.$http.get<IGenericEnum[]>(`${this.endPoint}/${recurso}`, {
				params: new HttpParams({ fromObject: filtros }),
				// Los selectores ya muestran su propio indicador de carga.
				context: new HttpContext().set(SIN_SPINNER, true),
			})
		);

		try {
			const storage = await this.abrirCatalogos();
			await storage.set(this.getClave(recurso, filtros), data);
		} catch {
			// Guardarla es opcional: la lista ya se puede usar.
		}
		return data;
	}

	private async leer(
		recurso: string,
		filtros: Filtros
	): Promise<IGenericEnum[] | null> {
		try {
			const storage = await this.abrirCatalogos();
			const data = await storage.get(this.getClave(recurso, filtros));
			// Una lista vacia no sirve de respaldo.
			return data?.length ? data : null;
		} catch {
			return null;
		}
	}

	private getClave(recurso: string, filtros: Filtros): string {
		return [recurso, ...Object.values(filtros)].join('|');
	}

	private abrirCatalogos(): Promise<Storage> {
		// Base propia: cerrar sesion vacia la de AuthService.
		// Sin '??=': los WebView anteriores a Chrome 85 no lo entienden y la app no abriria.
		if (!this.catalogos) {
			this.catalogos = new Storage({
				name: 'sigav_catalogos',
				storeName: 'catalogos',
			})
				.create()
				.catch((error) => {
					this.catalogos = undefined;
					throw error;
				});
		}
		return this.catalogos;
	}
}
