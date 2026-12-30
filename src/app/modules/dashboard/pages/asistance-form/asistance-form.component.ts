import {
	Component,
	ElementRef,
	OnDestroy,
	OnInit,
	ViewChild,
} from '@angular/core';
import {
	AbstractControl,
	FormBuilder,
	FormGroup,
	ValidatorFn,
	Validators,
} from '@angular/forms';
import {
	AlertController,
	IonContent,
	Platform,
	ViewWillEnter,
	ViewWillLeave,
} from '@ionic/angular';
import { AuthService } from 'src/app/modules/auth/services/auth.service';
import { CacheService } from 'src/app/modules/cache/services/cache.service';
import { IGenericEnum } from 'src/app/modules/cache/interfaces/igeneric-enum';
import { IAsistanceCreate } from '../../interfaces/iasistance-create';
import { AsistanceService } from '../../services/asistance/asistance.service';
import { AsistenciasPendientesService } from '../../services/pendientes/asistencias-pendientes.service';
import { LocationService } from 'src/app/modules/generic/services/location/location.service';
import {
	Camera,
	CameraDirection,
	CameraResultType,
	CameraSource,
	Photo,
} from '@capacitor/camera';
import { ComponentCanDeactivate } from 'src/app/guard/leave.guard';

import {
	ProvinciasArray,
	VehicleTypesArray,
	VehicleColors,
} from '../../constants/app.const';
import { Router } from '@angular/router';
import {
	Observable,
	Subject,
	Subscription,
	distinctUntilChanged,
	takeUntil,
} from 'rxjs';
import { DatePipe } from '@angular/common';
import { CatalogoRemoto, esTextoGenerico } from 'src/app/utils/catalogo.util';
import { generateRequestId } from 'src/app/utils/request-id.util';
import { ICreateAsistenciaResponse } from '../../interfaces/icreate-asistencia-response';

// Valor de la opcion "No aparece en la lista" en los selectores del vehiculo.
const NO_LISTADO = -1;
// Id del registro generico de los catalogos de tipo y de color. El agente no lo ve: se
// envia cuando escribe un tipo o un color que no esta en la lista.
const ID_GENERICO = 1;
// Lo maximo que el envio espera por la ubicacion.
const ESPERA_GPS_MS = 3000;

type NombreCatalogo = 'marcas' | 'modelos' | 'municipios' | 'tipos';
type TextoLibre = 'tipoTxt' | 'marcaTxt' | 'modeloTxt' | 'colorTxt';
type TipoFirma = 'ciudadano' | 'agente';

interface Foto {
	src: string;
	base64: string;
}

interface SeccionResumen {
	paso: number;
	titulo: string;
	filas: { etiqueta: string; valor: string }[];
}

// En los catalogos el 0 significa "sin seleccionar".
const seleccionRequerida: ValidatorFn = (control: AbstractControl) =>
	control.value ? null : { required: true };

// Solo espacios cuenta como vacio.
const textoRequerido: ValidatorFn = (control: AbstractControl) =>
	(control.value ?? '').trim() ? null : { required: true };

// Evita que se escriba "desconocido", "N/A" o "xxx" en lugar del dato real.
const textoEspecifico: ValidatorFn = (control: AbstractControl) =>
	control.value && esTextoGenerico(control.value) ? { generico: true } : null;

const MENSAJES_REQUERIDO: Record<string, string> = {
	tipoAsistenciaId: 'Escoge un tipo de asistencia.',
	identificacion: 'Escribe el número del documento.',
	nombre: 'Escribe el nombre.',
	apellido: 'Escribe el apellido.',
	telefono: 'Escribe el teléfono.',
	placa: 'Escribe la placa.',
	vehiculoTipoId: 'Escoge un tipo de vehículo.',
	vehiculoMarcaId: 'Escoge una marca.',
	vehiculoModeloId: 'Escoge un modelo.',
	vehiculoColorId: 'Escoge un color.',
	tipoTxt: 'Escribe el tipo de vehículo.',
	marcaTxt: 'Escribe la marca.',
	modeloTxt: 'Escribe el modelo.',
	colorTxt: 'Escribe el color.',
	provinciaId: 'Escoge una provincia.',
	municipioId: 'Escoge un municipio.',
};

@Component({
	selector: 'app-asistance-form',
	templateUrl: './asistance-form.component.html',
	styleUrls: ['./asistance-form.component.scss'],
	providers: [DatePipe],
})
export class AsistanceFormComponent
	implements
		OnInit,
		OnDestroy,
		ViewWillEnter,
		ViewWillLeave,
		ComponentCanDeactivate
{
	readonly tipoVehiculosArray = VehicleTypesArray;
	readonly coloresVehiculosArray = VehicleColors;
	readonly provinciasArray = ProvinciasArray;
	readonly opcionNoListada: IGenericEnum = {
		id: NO_LISTADO,
		nombre: 'No aparece en la lista, escribirlo',
	};
	readonly firmantes: { tipo: TipoFirma; nombre: string }[] = [
		{ tipo: 'ciudadano', nombre: 'Ciudadano' },
		{ tipo: 'agente', nombre: 'Agente' },
	];

	readonly pasos: string[] = [
		'Asistencia',
		'Ciudadano',
		'Vehículo',
		'Ubicación',
		'Fotos y firmas',
		'Revisar y enviar',
	];
	readonly pasoEvidencias = 4;
	currentStep = 0;
	// Paso mas avanzado al que se ha llegado: antes de el no se marca nada como listo.
	private pasoMaximo = 0;

	// Bloquea el envio mientras hay una solicitud en vuelo, para que un doble toque
	// o un toque impaciente no genere dos asistencias.
	isSubmitting = false;

	// Clave de idempotencia del formulario actual. Se mantiene igual en todos los
	// reintentos y solo se renueva cuando el formulario se reinicia tras un exito.
	private requestId: string = generateRequestId();

	solicitoApoyo = false;
	unidadAlfaId: number | null = null;

	readonly catalogos: Record<NombreCatalogo, CatalogoRemoto> = {
		marcas: new CatalogoRemoto(),
		modelos: new CatalogoRemoto(),
		municipios: new CatalogoRemoto(),
		tipos: new CatalogoRemoto(),
	};

	asistenciaForm: FormGroup = this.$fb.group({
		reportadoPor: [2, Validators.required],
		categoria: [2, Validators.required],
		tipoAsistenciaId: [0, seleccionRequerida],
		comentario: [''],
	});

	hasPersonalInformation = true;
	esExtranjero = false;
	// Los validadores se asignan en updateCiudadanoValidators().
	ciudadanoForm: FormGroup = this.$fb.group({
		identificacion: [''],
		nombre: [''],
		apellido: [''],
		genero: [1],
		telefono: [''],
	});

	vehiculoForm: FormGroup = this.$fb.group({
		vehiculoTipoId: [0, seleccionRequerida],
		vehiculoColorId: [0, seleccionRequerida],
		vehiculoModeloId: [0, seleccionRequerida],
		vehiculoMarcaId: [0, seleccionRequerida],
		// Sus validadores se asignan en updateVehiculoValidators().
		tipoTxt: [''],
		colorTxt: [''],
		marcaTxt: [''],
		modeloTxt: [''],
		placa: [
			'',
			[
				Validators.required,
				Validators.pattern(/^[A-Za-z0-9]{6,10}$/),
			],
		],
	});

	ubicacionForm: FormGroup = this.$fb.group({
		provinciaId: [0, seleccionRequerida],
		municipioId: [0, seleccionRequerida],
		direccion: [''],
	});

	tiempoLlegada: string | null = this.getMyCountryDateTime();
	llegadaRegistrada = false;

	coordenadas = '';
	estadoGps: 'buscando' | 'listo' | 'error' | 'denegado' = 'buscando';
	readonly mensajesGps = {
		buscando: 'Obteniendo ubicación...',
		listo: 'Ubicación registrada',
		error: 'No se pudo obtener la ubicación. Puedes continuar sin ella.',
		denegado:
			'Permiso de ubicación desactivado. Actívalo en los ajustes del teléfono y reintenta.',
	};
	// Identifica la ultima solicitud de posicion; las anteriores se descartan.
	private solicitudGps = 0;
	private busquedaGps: Promise<void> = Promise.resolve();

	fotos: Foto[] = [];
	fotoAbierta: number | null = null;
	procesandoFoto = false;

	firmas: Record<TipoFirma, string | null> = {
		ciudadano: null,
		agente: null,
	};
	firmaActiva: TipoFirma | null = null;

	// Se activa al intentar avanzar, para no mostrar errores antes de tiempo.
	mostrarErroresEvidencias = false;

	fueCompletada = true;

	// Se calcula al entrar al ultimo paso. No debe ser un getter: devolveria objetos
	// nuevos en cada deteccion de cambios y la lista se recrearia sin parar.
	resumen: SeccionResumen[] = [];

	@ViewChild(IonContent) private content?: IonContent;

	private backButton?: Subscription;
	private destroy$ = new Subject<void>();

	constructor(
		private $fb: FormBuilder,
		public _cache: CacheService,
		private _auth: AuthService,
		private _asistencia: AsistanceService,
		private _alert: AlertController,
		private $router: Router,
		private _datePipe: DatePipe,
		private _platform: Platform,
		private _location: LocationService,
		private _pendientes: AsistenciasPendientesService,
		private host: ElementRef<HTMLElement>,
	) {}

	ngOnInit(): void {
		this.updateCiudadanoValidators();
		this.watchFormatos();
		this.watchVehiculoSelection();
		this.watchSeleccionesDependientes();
		this.loadMarcas();
		this.loadTipos();
	}

	ngOnDestroy(): void {
		this.destroy$.next();
		this.destroy$.complete();
		Object.values(this.catalogos).forEach((catalogo) => catalogo.limpiar());
		this.backButton?.unsubscribe();
	}

	ionViewWillEnter(): void {
		// Ionic puede reutilizar la pagina: una asistencia nueva no debe heredar la hora
		// ni la posicion de la anterior.
		if (!this.canDeactivate() && !this.llegadaRegistrada) {
			this.tiempoLlegada = this.getMyCountryDateTime();
			this.coordenadas = '';
		}

		if (!this.coordenadas) {
			void this.getCurrentPosition();
		}

		// El boton fisico de Android retrocede un paso en lugar de salir del formulario.
		this.backButton?.unsubscribe();
		this.backButton = this._platform.backButton.subscribeWithPriority(
			10,
			(processNextHandler) => {
				if (this.currentStep > 0) {
					this.previousStep();
					return;
				}
				processNextHandler();
			},
		);
	}

	ionViewWillLeave(): void {
		this.backButton?.unsubscribe();
	}

	// Indica si hay datos que se perderian al salir (lo consulta LeaveGuard).
	canDeactivate(): boolean {
		return (
			this.asistenciaForm.dirty ||
			this.ciudadanoForm.dirty ||
			this.vehiculoForm.dirty ||
			this.ubicacionForm.dirty ||
			this.fotos.length > 0 ||
			!!this.firmas.ciudadano ||
			!!this.firmas.agente
		);
	}

	// ---------------------------------------------------------------- Catalogos

	loadMarcas(): void {
		this.catalogos.marcas.cargar(this._cache.getMarcas());
	}

	loadTipos(): void {
		this.catalogos.tipos.cargar(
			this._cache.getTiposAsistenciaByCategoria(
				this.asistenciaForm.controls['categoria'].value,
			),
		);
	}

	loadMunicipios(): void {
		const provinciaId = this.ubicacionForm.controls['provinciaId'].value;

		if (provinciaId > 0) {
			this.catalogos.municipios.cargar(
				this._cache.getMunicipiosByProvincia(provinciaId),
			);
		} else {
			this.catalogos.municipios.limpiar();
		}
	}

	loadModelos(): void {
		const { vehiculoTipoId, vehiculoMarcaId } = this.vehiculoForm.controls;

		// El servidor filtra los modelos por marca y por tipo: hacen falta los dos.
		if (vehiculoMarcaId.value > 0 && vehiculoTipoId.value) {
			this.catalogos.modelos.cargar(
				this._cache.getModelosByMarca(
					vehiculoMarcaId.value,
					this.getIdCatalogo(vehiculoTipoId.value),
				),
			);
		} else {
			this.catalogos.modelos.limpiar();
		}
	}

	// ------------------------------------------------------- Reglas de los campos

	// Se leen los controles y no form.value, que se actualiza despues de valueChanges.
	isNoListado(field: string): boolean {
		return this.vehiculoForm.controls[field].value === NO_LISTADO;
	}

	private getIdCatalogo(id: number): number {
		return id === NO_LISTADO ? ID_GENERICO : id;
	}

	get isMarcaNoListada(): boolean {
		return this.isNoListado('vehiculoMarcaId');
	}

	// Una marca que no esta en el catalogo tampoco tiene modelos para elegir.
	get isModeloNoListado(): boolean {
		return this.isMarcaNoListada || this.isNoListado('vehiculoModeloId');
	}

	get placeholderModelo(): string {
		const { vehiculoTipoId, vehiculoMarcaId } = this.vehiculoForm.value;

		if (!vehiculoTipoId) {
			return 'Primero escoge el tipo de vehículo';
		}
		return vehiculoMarcaId ? 'Escoge un modelo' : 'Primero escoge la marca';
	}

	private watchVehiculoSelection(): void {
		const {
			vehiculoTipoId,
			vehiculoMarcaId,
			vehiculoModeloId,
			vehiculoColorId,
		} = this.vehiculoForm.controls;

		// Los modelos dependen de la marca y del tipo: al cambiar cualquiera de los dos,
		// el modelo elegido antes deja de ser valido.
		[vehiculoTipoId, vehiculoMarcaId].forEach((control) =>
			control.valueChanges
				.pipe(distinctUntilChanged(), takeUntil(this.destroy$))
				.subscribe(() => {
					if (vehiculoModeloId.value > 0) {
						vehiculoModeloId.reset(0);
					}
					this.loadModelos();
				}),
		);

		[vehiculoTipoId, vehiculoMarcaId, vehiculoModeloId, vehiculoColorId].forEach(
			(control) =>
				control.valueChanges
					.pipe(distinctUntilChanged(), takeUntil(this.destroy$))
					.subscribe(() => this.updateVehiculoValidators()),
		);
	}

	// Cada dato se elige de la lista o se escribe, pero siempre se pide uno de los dos.
	private updateVehiculoValidators(): void {
		const { vehiculoModeloId } = this.vehiculoForm.controls;

		// Con una marca escrita a mano no hay modelos que elegir: solo se escribe.
		vehiculoModeloId.setValidators(
			this.isMarcaNoListada ? null : seleccionRequerida,
		);
		vehiculoModeloId.updateValueAndValidity({ emitEvent: false });

		this.toggleTextoLibre('tipoTxt', this.isNoListado('vehiculoTipoId'));
		this.toggleTextoLibre('marcaTxt', this.isMarcaNoListada);
		this.toggleTextoLibre('modeloTxt', this.isModeloNoListado);
		this.toggleTextoLibre('colorTxt', this.isNoListado('vehiculoColorId'));
	}

	private toggleTextoLibre(field: TextoLibre, isRequired: boolean): void {
		const control = this.vehiculoForm.controls[field];

		// Debe tener al menos una letra; un modelo puede ser solo numeros (ej. 208).
		control.setValidators(
			isRequired
				? [
						textoRequerido,
						textoEspecifico,
						Validators.pattern(
							field === 'modeloTxt' ? /[A-Za-zÀ-ÿ0-9]/ : /[A-Za-zÀ-ÿ]{2}/,
						),
					]
				: null,
		);
		control.updateValueAndValidity({ emitEvent: false });
	}

	private watchSeleccionesDependientes(): void {
		const { categoria, tipoAsistenciaId } = this.asistenciaForm.controls;
		const { provinciaId, municipioId } = this.ubicacionForm.controls;

		categoria.valueChanges
			.pipe(distinctUntilChanged(), takeUntil(this.destroy$))
			.subscribe(() => {
				tipoAsistenciaId.reset(0);
				this.loadTipos();
			});

		provinciaId.valueChanges
			.pipe(distinctUntilChanged(), takeUntil(this.destroy$))
			.subscribe(() => {
				municipioId.reset(0);
				this.loadMunicipios();
			});
	}

	// Corrige el formato mientras se escribe, en lugar de pedirle al agente que lo haga.
	private watchFormatos(): void {
		const { identificacion, telefono } = this.ciudadanoForm.controls;
		const { placa } = this.vehiculoForm.controls;

		const formatear = (
			control: AbstractControl,
			formato: (texto: string) => string,
		) =>
			control.valueChanges
				.pipe(takeUntil(this.destroy$))
				.subscribe((valor: string | null) => {
					const limpio = formato(valor ?? '');
					if (limpio !== (valor ?? '')) {
						control.setValue(limpio);
					}
				});

		formatear(identificacion, (texto) =>
			texto.replace(/[^a-zA-Z0-9]/g, '').toUpperCase(),
		);
		formatear(telefono, (texto) => texto.replace(/\D/g, ''));
		formatear(placa, (texto) =>
			texto.replace(/[^a-zA-Z0-9]/g, '').toUpperCase(),
		);
	}

	updateCiudadanoValidators(): void {
		const { identificacion, nombre, apellido, telefono } =
			this.ciudadanoForm.controls;
		const requerido = this.hasPersonalInformation;

		// Los pasaportes suelen tener menos caracteres que la cedula (11).
		identificacion.setValidators(
			requerido
				? [
						Validators.required,
						Validators.pattern(
							this.esExtranjero
								? /^[a-zA-Z0-9]{5,20}$/
								: /^[0-9]{11}$/,
						),
					]
				: null,
		);
		telefono.setValidators(
			requerido
				? [Validators.required, Validators.pattern(/^[0-9]{10,20}$/)]
				: null,
		);
		[nombre, apellido].forEach((control) =>
			control.setValidators(
				requerido
					? [
							textoRequerido,
							textoEspecifico,
							// Letras (con acentos), espacios, apostrofo, punto y guion.
							Validators.pattern(/^[A-Za-zÀ-ÿ'’.\- ]{2,}$/),
						]
					: null,
			),
		);

		[identificacion, nombre, apellido, telefono].forEach((control) =>
			control.updateValueAndValidity(),
		);
	}

	hasError(form: FormGroup, field: string): boolean {
		const control = form.controls[field];
		return control.touched && control.invalid;
	}

	getError(form: FormGroup, field: string): string {
		if (form.controls[field].hasError('required')) {
			return MENSAJES_REQUERIDO[field] ?? 'Este dato es obligatorio.';
		}
		if (form.controls[field].hasError('generico')) {
			return 'Escribe el dato real, no uno genérico como "desconocido".';
		}

		switch (field) {
			case 'identificacion':
				return this.esExtranjero
					? 'Debe tener al menos 5 letras o números.'
					: 'La cédula debe tener exactamente 11 dígitos.';
			case 'nombre':
			case 'apellido':
				return 'Usa solo letras, al menos 2.';
			case 'tipoTxt':
			case 'marcaTxt':
			case 'colorTxt':
				return 'Debe tener al menos 2 letras seguidas.';
			case 'telefono':
				return 'Debe tener al menos 10 dígitos.';
			case 'placa':
				return 'Debe tener entre 6 y 10 letras o números.';
			default:
				return 'Revisa este dato.';
		}
	}

	// -------------------------------------------------------------- Navegacion

	private getStepForm(stepIndex: number): FormGroup | null {
		return (
			[
				this.asistenciaForm,
				this.ciudadanoForm,
				this.vehiculoForm,
				this.ubicacionForm,
			][stepIndex] ?? null
		);
	}

	// Se piden ambas firmas o ninguna.
	get faltaUnaFirma(): boolean {
		return !!this.firmas.ciudadano !== !!this.firmas.agente;
	}

	isStepValid(stepIndex: number): boolean {
		if (stepIndex === this.pasoEvidencias) {
			return this.fotos.length > 0 && !this.faltaUnaFirma;
		}

		return this.getStepForm(stepIndex)?.valid ?? true;
	}

	isStepDone(stepIndex: number): boolean {
		return stepIndex < this.pasoMaximo && this.isStepValid(stepIndex);
	}

	private getFirstInvalidStep(hasta: number): number {
		for (let paso = 0; paso < hasta; paso++) {
			if (!this.isStepValid(paso)) {
				return paso;
			}
		}
		return -1;
	}

	goToStep(stepIndex: number): void {
		if (stepIndex < 0 || stepIndex >= this.pasos.length || this.isSubmitting) {
			return;
		}

		const pasoInvalido =
			stepIndex > this.currentStep
				? this.getFirstInvalidStep(stepIndex)
				: -1;
		const destino = pasoInvalido >= 0 ? pasoInvalido : stepIndex;

		if (destino !== this.currentStep) {
			this.currentStep = destino;
			this.pasoMaximo = Math.max(this.pasoMaximo, destino);
			if (destino === this.pasos.length - 1) {
				this.resumen = this.buildResumen();
			}
			void this.content?.scrollToTop(0);
		}

		if (pasoInvalido >= 0) {
			this.showStepErrors(pasoInvalido);
		}
	}

	nextStep(): void {
		this.goToStep(this.currentStep + 1);
	}

	previousStep(): void {
		this.goToStep(this.currentStep - 1);
	}

	private showStepErrors(stepIndex: number): void {
		this.getStepForm(stepIndex)?.markAllAsTouched();
		if (stepIndex === this.pasoEvidencias) {
			this.mostrarErroresEvidencias = true;
		}

		// Espera a que se pinten los mensajes antes de buscar el primero.
		setTimeout(() =>
			this.host.nativeElement
				.querySelector('.error')
				?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
		);
	}

	// ------------------------------------------------------ Llegada y ubicacion

	setTiempoLlegada(): void {
		this.tiempoLlegada = this.getMyCountryDateTime();
		this.llegadaRegistrada = true;

		// La posicion tomada al abrir el formulario puede ser de otro lugar.
		void this.getCurrentPosition();
	}

	getCurrentPosition(): Promise<void> {
		this.busquedaGps = this.buscarPosicion();
		return this.busquedaGps;
	}

	private async buscarPosicion(): Promise<void> {
		const solicitud = ++this.solicitudGps;
		this.estadoGps = 'buscando';
		this.coordenadas = '';

		try {
			// La aproximada llega rapido y queda de respaldo si la exacta tarda o falla.
			const aproximadas = await this._location.getApproximateCoordinates();
			if (solicitud === this.solicitudGps) {
				this.coordenadas = aproximadas;
			}

			const coordenadas = await this._location.getCoordinates();
			if (solicitud === this.solicitudGps) {
				this.coordenadas = coordenadas;
				this.estadoGps = 'listo';
			}
		} catch (error) {
			// La posicion es un dato de apoyo: el envio puede continuar sin ella.
			if (solicitud === this.solicitudGps) {
				this.estadoGps = this._location.isDenied(error)
					? 'denegado'
					: this.coordenadas
						? 'listo'
						: 'error';
			}
		}
	}

	private async ensureCoordinates(): Promise<void> {
		if (this.estadoGps === 'error') {
			void this.getCurrentPosition();
		}

		// Se aprovecha la busqueda en curso; si no termina a tiempo se envia con lo que haya.
		if (this.estadoGps === 'buscando') {
			await Promise.race([
				this.busquedaGps,
				new Promise((resolve) => setTimeout(resolve, ESPERA_GPS_MS)),
			]);
		}
	}

	private getMyCountryDateTime(): string | null {
		return this._datePipe.transform(
			new Date(),
			'yyyy-MM-dd HH:mm:ss',
			'en-US', // This is the LOCALE (data format)
			'es-DO', // This is the TIMEZONE (offset)
		);
	}

	// ------------------------------------------------------------------- Fotos

	private async readAsBase64(photo: Photo): Promise<string> {
		// Fetch the photo, read as a blob, then convert to base64 format
		const response = await fetch(photo.webPath!);
		const blob = await response.blob();

		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onerror = reject;
			reader.onload = () => resolve(reader.result as string);
			reader.readAsDataURL(blob);
		});
	}

	// Si se indica una posicion, la foto nueva reemplaza a la que habia en ella.
	async takePicture(reemplazar?: number): Promise<void> {
		if (this.procesandoFoto) {
			return;
		}

		this.procesandoFoto = true;
		try {
			const image = await Camera.getPhoto({
				quality: 50,
				allowEditing: false,
				direction: CameraDirection.Rear,
				resultType: CameraResultType.Uri,
				correctOrientation: true,
				saveToGallery: true,
				source: CameraSource.Camera,
				width: 500,
				height: 500,
			});
			const foto: Foto = {
				src: image.webPath ?? '',
				base64: await this.readAsBase64(image),
			};

			if (reemplazar === undefined) {
				this.fotos.push(foto);
			} else {
				this.fotos[reemplazar] = foto;
			}
		} catch (error) {
			await this.showCameraError(error);
		} finally {
			this.procesandoFoto = false;
		}
	}

	private async showCameraError(error: unknown): Promise<void> {
		const detalle = String((error as Error)?.message ?? error).toLowerCase();

		// El agente cerro la camara: no es un error.
		if (detalle.includes('cancel')) {
			return;
		}

		const alert = await this._alert.create({
			header: 'No se pudo tomar la foto',
			message:
				detalle.includes('denied') || detalle.includes('permission')
					? 'La aplicación no tiene permiso para usar la cámara. Actívalo en los ajustes del teléfono.'
					: 'Ocurrió un problema con la cámara. Intenta nuevamente.',
			buttons: ['Aceptar'],
		});
		await alert.present();
	}

	async confirmDeletePicture(index: number): Promise<void> {
		const alert = await this._alert.create({
			header: 'Eliminar foto',
			message: '¿Quieres quitar esta foto de la asistencia?',
			buttons: [
				{ text: 'Cancelar', role: 'cancel' },
				{
					text: 'Eliminar',
					role: 'destructive',
					handler: () => {
						this.fotos.splice(index, 1);
						this.fotoAbierta = null;
					},
				},
			],
		});
		await alert.present();
	}

	// ------------------------------------------------------------------ Firmas

	saveSignature(data: string): void {
		if (this.firmaActiva) {
			// El backend busca esta marca para ubicar la firma en el reporte PDF
			// (FirmasAsistencia.cs). Es un parametro valido del data URL.
			this.firmas[this.firmaActiva] = data.replace(
				';base64,',
				`;name=firma-${this.firmaActiva};base64,`,
			);
			this.firmaActiva = null;
		}
	}

	// ----------------------------------------------------------------- Resumen

	private getNombre(items: IGenericEnum[], id: number): string {
		return items.find((item) => item.id === id)?.nombre ?? '';
	}

	private buildResumen(): SeccionResumen[] {
		const asistencia = this.asistenciaForm.value;
		const ciudadano = this.ciudadanoForm.value;
		const vehiculo = this.vehiculoForm.value;
		const ubicacion = this.ubicacionForm.value;
		const { marcas, modelos, municipios, tipos } = this.catalogos;

		return [
			{
				paso: 0,
				titulo: 'Asistencia',
				filas: [
					{
						etiqueta: 'Reportada por',
						valor: asistencia.reportadoPor === 3 ? '911' : 'Reconocimiento',
					},
					{
						etiqueta: 'Categoría',
						valor: asistencia.categoria === 1 ? 'Accidente' : 'Asistencia',
					},
					{
						etiqueta: 'Tipo',
						valor: this.getNombre(tipos.items, asistencia.tipoAsistenciaId),
					},
					{ etiqueta: 'Llegada', valor: this.horaLlegada },
					{ etiqueta: 'Comentario', valor: asistencia.comentario },
				],
			},
			{
				paso: 1,
				titulo: 'Ciudadano',
				filas: this.hasPersonalInformation
					? [
							{
								etiqueta: 'Nombre',
								valor: `${ciudadano.nombre} ${ciudadano.apellido}`,
							},
							{
								etiqueta: this.esExtranjero ? 'Pasaporte' : 'Cédula',
								valor: ciudadano.identificacion,
							},
							{ etiqueta: 'Teléfono', valor: ciudadano.telefono },
						]
					: [{ etiqueta: 'Datos', valor: 'Sin datos personales' }],
			},
			{
				paso: 2,
				titulo: 'Vehículo',
				filas: [
					{ etiqueta: 'Placa', valor: vehiculo.placa },
					{
						etiqueta: 'Tipo',
						valor: this.isNoListado('vehiculoTipoId')
							? vehiculo.tipoTxt
							: this.getNombre(
									this.tipoVehiculosArray,
									vehiculo.vehiculoTipoId,
								),
					},
					{
						etiqueta: 'Marca',
						valor: this.isMarcaNoListada
							? vehiculo.marcaTxt
							: this.getNombre(marcas.items, vehiculo.vehiculoMarcaId),
					},
					{
						etiqueta: 'Modelo',
						valor: this.isModeloNoListado
							? vehiculo.modeloTxt
							: this.getNombre(modelos.items, vehiculo.vehiculoModeloId),
					},
					{
						etiqueta: 'Color',
						valor: this.isNoListado('vehiculoColorId')
							? vehiculo.colorTxt
							: this.getNombre(
									this.coloresVehiculosArray,
									vehiculo.vehiculoColorId,
								),
					},
				],
			},
			{
				paso: 3,
				titulo: 'Ubicación',
				filas: [
					{
						etiqueta: 'Provincia',
						valor: this.getNombre(
							this.provinciasArray,
							ubicacion.provinciaId,
						),
					},
					{
						etiqueta: 'Municipio',
						valor: this.getNombre(municipios.items, ubicacion.municipioId),
					},
					{ etiqueta: 'Dirección', valor: ubicacion.direccion },
				],
			},
			{
				paso: 4,
				titulo: 'Fotos y firmas',
				filas: [
					{ etiqueta: 'Fotos', valor: String(this.fotos.length) },
					{
						etiqueta: 'Firmas',
						valor: this.firmas.ciudadano ? 'Ciudadano y agente' : '',
					},
				],
			},
		];
	}

	get horaLlegada(): string {
		return (
			this._datePipe.transform(
				this.tiempoLlegada?.replace(' ', 'T'),
				'h:mm a',
			) ?? ''
		);
	}

	// ------------------------------------------------------------------- Envio

	async getUnitMemberId(): Promise<number> {
		return this.getStorageDataByIndex(1);
	}

	async getTramoId(): Promise<number> {
		return this.getStorageDataByIndex(10);
	}

	private async getStorageDataByIndex(index: number): Promise<number> {
		const info = await this._auth.getStorageData();
		return info[index];
	}

	private buildComentario(comentario: string, identificacion: string): string {
		let comentarioFinal = comentario ?? '';

		if (identificacion === '') {
			comentarioFinal += '\nNo portaba un documento de identidad.';
		}

		if (!this.hasPersonalInformation) {
			comentarioFinal +=
				' \n-No se tienen los datos personales del ciudadano.\n';
		}

		// El servidor no tiene un campo para el tipo escrito, como si lo hay para la marca,
		// el modelo y el color.
		if (this.isNoListado('vehiculoTipoId')) {
			comentarioFinal += `\nTipo de vehículo: ${this.vehiculoForm.value.tipoTxt.trim()}.`;
		}

		return comentarioFinal;
	}

	private resetFormState(): void {
		this.asistenciaForm.reset({
			reportadoPor: 2,
			categoria: 2,
			tipoAsistenciaId: 0,
			comentario: '',
		});
		this.ciudadanoForm.reset({
			identificacion: '',
			nombre: '',
			apellido: '',
			genero: 1,
			telefono: '',
		});
		this.vehiculoForm.reset({
			vehiculoTipoId: 0,
			vehiculoColorId: 0,
			vehiculoModeloId: 0,
			vehiculoMarcaId: 0,
			tipoTxt: '',
			colorTxt: '',
			marcaTxt: '',
			modeloTxt: '',
			placa: '',
		});
		this.ubicacionForm.reset({
			provinciaId: 0,
			municipioId: 0,
			direccion: '',
		});

		this.hasPersonalInformation = true;
		this.esExtranjero = false;
		this.updateCiudadanoValidators();

		this.fotos = [];
		this.firmas = { ciudadano: null, agente: null };
		this.mostrarErroresEvidencias = false;
		this.llegadaRegistrada = false;
		this.coordenadas = '';
		this.solicitudGps++;
		this.fueCompletada = true;
		this.currentStep = 0;
		this.pasoMaximo = 0;

		// A partir de aqui empieza una asistencia distinta, asi que necesita su propia
		// clave de idempotencia.
		this.requestId = generateRequestId();
	}

	private async showEnProcesoAlert(): Promise<void> {
		const alert = await this._alert.create({
			header: 'Enviando',
			subHeader: 'Su asistencia ya se esta procesando',
			message:
				'Estamos registrando la asistencia. Espere unos segundos, no es necesario enviarla de nuevo.',
			buttons: ['Aceptar'],
			animated: true,
		});

		await alert.present();
	}

	private async buildAsistanceRequest(): Promise<IAsistanceCreate> {
		const { reportadoPor, tipoAsistenciaId, comentario } =
			this.asistenciaForm.value;

		// Si se indico que no hay datos personales no se envia lo que quedo a medias.
		const { identificacion, nombre, apellido, genero, telefono } = this
			.hasPersonalInformation
			? this.ciudadanoForm.value
			: {
					identificacion: '',
					nombre: '',
					apellido: '',
					genero: this.ciudadanoForm.value.genero,
					telefono: '',
				};

		const {
			vehiculoTipoId,
			vehiculoColorId,
			vehiculoMarcaId,
			vehiculoModeloId,
			placa,
			colorTxt,
			marcaTxt,
			modeloTxt,
		} = this.vehiculoForm.value;

		const { provinciaId, municipioId, direccion } =
			this.ubicacionForm.value;

		const tiempoActual = this.getMyCountryDateTime();

		// Las firmas viajan con las fotos: saveSignature() las marca para que el backend
		// las reconozca en el reporte.
		const imagenes = [
			...this.fotos.map((foto) => foto.base64),
			this.firmas.ciudadano,
			this.firmas.agente,
		].filter((imagen): imagen is string => !!imagen);

		return {
			requestId: this.requestId,
			// ciudadano
			identificacion,
			nombre,
			apellido,
			genero,
			esExtranjero: this.esExtranjero,
			telefono,
			// vehiculo
			vehiculoColorId: this.getIdCatalogo(vehiculoColorId),
			vehiculoTipoId: this.getIdCatalogo(vehiculoTipoId),
			// Si no estan en la lista se envia 0 y el texto: el servidor los compara con
			// el catalogo y los crea si no existen.
			vehiculoMarcaId: vehiculoMarcaId > 0 ? vehiculoMarcaId : 0,
			vehiculoModeloId:
				!this.isMarcaNoListada && vehiculoModeloId > 0
					? vehiculoModeloId
					: 0,
			placa,
			// ubicacion
			provinciaId,
			municipioId,
			direccion,
			comentario: this.buildComentario(comentario, identificacion),
			coordenadas: this.coordenadas,
			reportadoPor,
			tipoAsistencias: [tipoAsistenciaId],
			unidadMiembroId: await this.getUnitMemberId(),
			imagenes,
			fueCompletada: this.fueCompletada,
			colorTxt: this.isNoListado('vehiculoColorId')
				? (colorTxt ?? '').trim()
				: '',
			marcaTxt: this.isMarcaNoListada ? (marcaTxt ?? '').trim() : '',
			modeloTxt: this.isModeloNoListado ? (modeloTxt ?? '').trim() : '',
			solicitoApoyo: this.solicitoApoyo,
			unidadAlfaId: this.unidadAlfaId ?? 0,
			tiempoLlegada: this.tiempoLlegada,
			tiempoCompletada: this.fueCompletada ? tiempoActual : null,
			tiempoCreacion: tiempoActual,
		};
	}

	async createAsistance(): Promise<void> {
		if (this.isSubmitting) {
			await this.showEnProcesoAlert();
			return;
		}

		const pasoInvalido = this.getFirstInvalidStep(this.pasos.length);
		if (pasoInvalido >= 0) {
			this.goToStep(pasoInvalido);
			this.showStepErrors(pasoInvalido);
			return;
		}

		// Se bloquea antes de esperar el GPS, que puede tardar varios segundos.
		this.isSubmitting = true;

		try {
			await this.ensureCoordinates();
			const resultado = await this._pendientes.enviar(
				await this.buildAsistanceRequest(),
			);

			if (resultado.estado === 'enviada') {
				this.onAsistanceCreated(resultado.response);
			} else if (resultado.estado === 'pendiente') {
				this.onAsistancePendiente();
			} else {
				this.showSendError();
			}
		} catch {
			this.showSendError();
		} finally {
			this.isSubmitting = false;
		}
	}

	private showSendError(): void {
		void this._asistencia.generateRequestResultAlert(
			'No se pudo enviar',
			'',
			'Ocurrió un error al enviar la asistencia. Tus datos siguen aquí, intenta nuevamente.',
		);
	}

	private onAsistanceCreated(response: ICreateAsistenciaResponse): void {
		// El backend resuelve los reenvíos de forma idempotente: si la asistencia ya
		// existía devuelve la misma en lugar de crear un duplicado.
		const message = response.esDuplicada
			? `Esta asistencia ya estaba registrada (No. ${response.id}), no se creó un duplicado.`
			: `La asistencia fue enviada exitosamente (No. ${response.id}).`;

		this.resetFormState();

		void this._asistencia.generateRequestResultAlert(
			response.esDuplicada ? 'Ya registrada' : 'Guardado',
			'',
			message,
		);

		this.$router.navigate(['dashboard']);
	}

	private onAsistancePendiente(): void {
		this.resetFormState();

		void this._asistencia.generateRequestResultAlert(
			'Guardada en el teléfono',
			'',
			'La asistencia se enviará automáticamente mientras la aplicación esté abierta y haya conexión. No la registres de nuevo.',
		);

		this.$router.navigate(['dashboard']);
	}

	// ------------------------------------------- Unidad alfa (oculto por ahora)

	async showUnidadAlfaAlert(): Promise<void> {
		const alert = await this._alert.create({
			header: 'Recordatorio',
			subHeader: 'Seleccionar unidad alfa',
			message:
				'Si marcas la opcion de Solicito Apoyo de Ambulancia, debes de seleccionar una unidad alfa para validar el apoyo solicitado.',
			buttons: ['Aceptar'],
			animated: true,
			backdropDismiss: false,
		});

		await alert.present();
	}

	async getUnidadesAlfaByTramo(): Promise<void> {
		if (this.solicitoApoyo) {
			const tramoId = await this.getTramoId();
			this._cache.GetUnidadesAlfaByTramo(tramoId);
			await this.showUnidadAlfaAlert();
		}
	}
}
