import { Component, OnInit, ViewChild } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { AlertController, IonModal } from '@ionic/angular';
import { AuthService } from 'src/app/modules/auth/services/auth.service';
import { CacheService } from 'src/app/modules/cache/services/cache.service';
import { IAsistanceCreate } from '../../interfaces/iasistance-create';
import { AsistanceService } from '../../services/asistance/asistance.service';
import { Geolocation } from '@capacitor/geolocation';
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
import { BehaviorSubject, distinctUntilChanged, finalize } from 'rxjs';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { generateRequestId } from 'src/app/utils/request-id.util';
import { ICreateAsistenciaResponse } from '../../interfaces/icreate-asistencia-response';

// Valor de la opcion "No aparece en la lista" en los selectores de marca y modelo.
const NO_LISTADO = -1;

@Component({
	selector: 'app-asistance-form',
	templateUrl: './asistance-form.component.html',
	styleUrls: ['./asistance-form.component.scss'],
	providers: [DatePipe],
})
export class AsistanceFormComponent implements OnInit, ComponentCanDeactivate {
	tipoVehiculosArray = VehicleTypesArray;
	coloresVehiculosArray = VehicleColors;
	provinciasArray = ProvinciasArray;

	wantPictures: boolean = false;
	hasPersonalInformation = true;
	readonly noListado = NO_LISTADO;
	formSteps: string[] = [
		'Quien Reporta',
		'Datos ciudadano',
		'Datos vehiculo',
		'Datos ubicacion',
		'Detalles y envio',
	];
	currentStep = 0;

	// Bloquea el envio mientras hay una solicitud en vuelo, para que un doble toque
	// o un toque impaciente no genere dos asistencias.
	isSubmitting = false;

	// Clave de idempotencia del formulario actual. Se mantiene igual en todos los
	// reintentos y solo se renueva cuando el formulario se reinicia tras un exito.
	private requestId: string = generateRequestId();

	solicitoApoyo = false;
	unidadAlfaId!: number | null;

	@ViewChild('citizenSignatureModal', { static: false })
	citizenModal!: IonModal;
	@ViewChild('soldierSignatureModal', { static: false })
	soldierModal!: IonModal;

	constructor(
		private $fb: FormBuilder,
		public _cache: CacheService,
		private _auth: AuthService,
		private _asistencia: AsistanceService,
		private _alert: AlertController,
		private $router: Router,
		private _datePipe: DatePipe,
	) {}

	get isMainFormValid(): boolean {
		return (
			this.ciudadanoForm.valid &&
			this.vehiculoForm.valid &&
			this.ubicacionForm.valid
		);
	}

	get isMarcaNoListada(): boolean {
		return this.vehiculoForm.value.vehiculoMarcaId === NO_LISTADO;
	}

	// Una marca que no esta en el catalogo tampoco tiene modelos para elegir.
	get isModeloNoListado(): boolean {
		return (
			this.isMarcaNoListada ||
			this.vehiculoForm.value.vehiculoModeloId === NO_LISTADO
		);
	}

	get stepProgress(): number {
		return (this.currentStep + 1) / this.formSteps.length;
	}

	canDeactivate(): boolean {
		return (
			this.ciudadanoForm.dirty ||
			this.vehiculoForm.dirty ||
			this.ubicacionForm.dirty
		);
	}

	ciudadanoForm: FormGroup = this.$fb.group({
		identificacion: [
			'',
			[
				Validators.required,
				Validators.minLength(11),
				Validators.maxLength(20),
				Validators.pattern(/^[a-zA-Z0-9]{11,}$/),
			],
		],
		nombre: [''],
		apellido: [''],
		genero: [1],
		telefono: [
			'',
			[
				Validators.required,
				Validators.minLength(10),
				Validators.maxLength(20),
				Validators.pattern(/^[0-9]{10,}$/),
			],
		],
	});

	esExtranjero: boolean = false;

	// Placa: Validators.pattern(/^[A-Za-z0-9]{1,10}$/)
	vehiculoForm: FormGroup = this.$fb.group({
		vehiculoTipoId: [0],
		vehiculoColorId: [0],
		vehiculoModeloId: [0],
		vehiculoMarcaId: [0],
		colorTxt: [''],
		marcaTxt: [''],
		modeloTxt: [''],
		placa: [
			'',
			[
				Validators.required,
				Validators.minLength(6),
				Validators.maxLength(10),
				Validators.pattern(/^[A-Za-z0-9]{1,10}$/),
			],
		],
	});

	ubicacionForm: FormGroup = this.$fb.group({
		municipioId: ['', Validators.required],
		provinciaId: ['', Validators.required],
		direccion: [''],
	});

	tiempoLlegada: string | null = this.getMyCountryDateTime();

	imagesWeb: string[] = [];
	imagenes64: string[] = [];
	hasPictures = false;
	hasPosition = false;

	coordenadas: string = '';
	reportadoPor: number = 2;
	categoriaAsistencia: number = 2;
	tipoAsistencias: number[] | number = [];
	comentario: string = '';
	fueCompletada: boolean = true;

	isCitizenSignatureCapture = false;
	isSoldierSignatureCapture = false;

	private isTiempoLLegadaRegistradoSubject = new BehaviorSubject<boolean>(
		false,
	);
	isTiempoLLegadaRegistrado$ =
		this.isTiempoLLegadaRegistradoSubject.asObservable();

	setTiempoLlegada(): void {
		this.tiempoLlegada = this.getMyCountryDateTime();
		this.isTiempoLLegadaRegistradoSubject.next(true);
	}

	async ngOnInit(): Promise<void> {
		this.watchVehiculoSelection();
		void this.getCurrentPosition();
	}

	private watchVehiculoSelection(): void {
		const { vehiculoTipoId, vehiculoMarcaId, vehiculoModeloId } =
			this.vehiculoForm.controls;

		// Los modelos dependen de la marca y del tipo: al cambiar cualquiera de los dos,
		// el modelo elegido antes deja de ser valido.
		[vehiculoTipoId, vehiculoMarcaId].forEach((control) =>
			control.valueChanges.pipe(distinctUntilChanged()).subscribe(() => {
				if (vehiculoModeloId.value > 0) {
					vehiculoModeloId.setValue(0);
				}
				this.loadModelos();
			}),
		);

		vehiculoMarcaId.valueChanges
			.pipe(distinctUntilChanged())
			.subscribe((id) => this.toggleTextoLibre('marcaTxt', id === NO_LISTADO));

		vehiculoModeloId.valueChanges
			.pipe(distinctUntilChanged())
			.subscribe((id) => this.toggleTextoLibre('modeloTxt', id === NO_LISTADO));
	}

	loadModelos(): void {
		const { vehiculoTipoId, vehiculoMarcaId } = this.vehiculoForm.controls;

		if (vehiculoMarcaId.value > 0) {
			this._cache.getDataOnIdFilters(
				'VehiculoModelo',
				vehiculoTipoId.value ?? 0,
				vehiculoMarcaId.value,
			);
		}
	}

	private toggleTextoLibre(
		field: 'marcaTxt' | 'modeloTxt',
		isRequired: boolean,
	): void {
		const control = this.vehiculoForm.controls[field];

		// La marca debe tener al menos una letra; un modelo puede ser solo numeros (ej. 208).
		control.setValidators(
			isRequired
				? [
						Validators.required,
						Validators.pattern(
							field === 'marcaTxt' ? /[A-Za-zÀ-ÿ]/ : /[A-Za-zÀ-ÿ0-9]/,
						),
					]
				: null,
		);
		control.updateValueAndValidity();
	}

	async getCurrentPosition(): Promise<void> {
		try {
			const position = await Geolocation.getCurrentPosition({
				enableHighAccuracy: true,
			});
			this.coordenadas = `${position.coords.latitude}, ${position.coords.longitude}`;
			this.hasPosition = true;
		} catch {
			// Geolocation is attempted in the background; form submission can continue without blocking the user.
		}
	}

	private getSelectedTipoAsistenciaCount(): number {
		if (typeof this.tipoAsistencias === 'number') {
			return this.tipoAsistencias > 0 ? 1 : 0;
		}

		return this.tipoAsistencias.length;
	}

	isStepValid(stepIndex: number): boolean {
		switch (stepIndex) {
			case 0:
				return this.reportadoPor > 0;
			case 1:
				return this.ciudadanoForm.valid;
			case 2:
				return this.vehiculoForm.valid;
			case 3:
				return this.ubicacionForm.valid;
			case 4:
				return (
					this.categoriaAsistencia > 0 &&
					this.getSelectedTipoAsistenciaCount() > 0
				);
			default:
				return false;
		}
	}

	private async showInvalidStepAlert(stepIndex: number): Promise<void> {
		const alert = await this._alert.create({
			header: 'Paso incompleto',
			subHeader: this.formSteps[stepIndex],
			message:
				'Completa y valida los campos de esta seccion antes de continuar.',
			buttons: ['Aceptar'],
		});

		await alert.present();
	}

	async goToStep(stepIndex: number): Promise<void> {
		if (stepIndex < 0 || stepIndex >= this.formSteps.length) {
			return;
		}

		if (stepIndex > this.currentStep && !this.isStepValid(this.currentStep)) {
			await this.showInvalidStepAlert(this.currentStep);
			return;
		}

		this.currentStep = stepIndex;
	}

	async nextStep(): Promise<void> {
		if (!this.isStepValid(this.currentStep)) {
			await this.showInvalidStepAlert(this.currentStep);
			return;
		}

		await this.goToStep(this.currentStep + 1);
	}

	async previousStep(): Promise<void> {
		await this.goToStep(this.currentStep - 1);
	}

	private async readAsBase64(photo: Photo) {
		// Fetch the photo, read as a blob, then convert to base64 format
		const response = await fetch(photo.webPath!);
		const blob = await response.blob();

		return (await this.convertBlobToBase64(blob)) as string;
	}

	private convertBlobToBase64 = (blob: Blob) =>
		new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onerror = reject;
			reader.onload = () => {
				resolve(reader.result);
			};
			reader.readAsDataURL(blob);
		});

	async takePicture(): Promise<void> {
		const image = await Camera.getPhoto({
			quality: 50,
			allowEditing: true,
			direction: CameraDirection.Rear,
			resultType: CameraResultType.Uri,
			correctOrientation: true,
			saveToGallery: true,
			source: CameraSource.Camera,
			width: 500,
			height: 500,
		});

		// image.webPath will contain a path that can be set as an image src.
		// You can access the original file using image.path, which can be
		// passed to the Filesystem API to read the raw data of the image,
		// if desired (or pass resultType: CameraResultType.Base64 to getPhoto)
		const imageWeb = image.webPath ?? '';

		const image64 = await this.readAsBase64(image);
		this.imagenes64.unshift(image64);

		this.imagesWeb.unshift(imageWeb);
		this.hasPictures = true;
	}

	showPictureScreen(): void {
		this.wantPictures = !this.wantPictures;
	}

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

	private generateAlertMessage(fields: string[]): string {
		const listItems = fields
			.map((item) => `<li><b>${item}</b></li>`)
			.join('');
		return `<ul>${listItems}</ul>`;
	}

	private mapFieldName(field: string): string {
		const mapper: Record<string, string> = {
			vehiculoTipoId: 'Vehiculo Tipo',
			vehiculoColorId: 'Color',
			vehiculoMarcaId: 'Marca',
			vehiculoModeloId: 'Modelo',
			colorTxt: 'Color (escrito)',
			marcaTxt: 'Marca (escrita)',
			modeloTxt: 'Modelo (escrito)',
			provinciaId: 'Provincia',
			municipioId: 'Municipio',
		};

		return mapper[field] ?? field;
	}

	// Campos que no se muestran con la seleccion actual: no se reportan como vacios.
	private isHiddenField(field: string): boolean {
		switch (field) {
			case 'colorTxt':
				return this.vehiculoForm.value.vehiculoColorId !== 1;
			case 'marcaTxt':
				return !this.isMarcaNoListada;
			case 'modeloTxt':
				return !this.isModeloNoListado;
			case 'vehiculoModeloId':
				return this.isMarcaNoListada;
			default:
				return false;
		}
	}

	private getInvalidFieldNames(): string[] {
		const invalidFields = new Set<string>();
		const formControls = [
			this.ciudadanoForm.controls,
			this.vehiculoForm.controls,
			this.ubicacionForm.controls,
		];

		// This keeps the confirmation message aligned with both empty required fields and invalid formats.
		formControls.forEach((controls) => {
			Object.keys(controls).forEach((key) => {
				if (this.isHiddenField(key)) {
					return;
				}

				const control = controls[key];
				if (
					control.value === '' ||
					control.value === 0 ||
					control.invalid
				) {
					invalidFields.add(this.mapFieldName(key));
				}
			});
		});

		return Array.from(invalidFields);
	}

	async confirmCreate(): Promise<void> {
		if (this.isSubmitting) {
			await this.showEnProcesoAlert();
			return;
		}

		const emptyOrInvalidFields = this.getInvalidFieldNames();

		const formattedMessage: string =
			emptyOrInvalidFields.length > 0
				? `Los siguientes campos estan vacios o no seleccionaste una opcion: ${this.generateAlertMessage(
						emptyOrInvalidFields,
					)}`
				: 'Se revisaron todos los campos, y estan completos !!';

		const alert = await this._alert.create({
			header: 'Confirmar reporte de asistencia',
			subHeader: 'Se enviara la siguiente asistencia.',
			message: formattedMessage,
			buttons: [
				{ text: 'cancelar', role: 'cancel' },
				{
					text: 'aceptar',
					role: 'confirm',
					handler: async () => {
						await this.createAsistance();
					},
				},
			],
		});

		await alert.present();
	}

	private getMyCountryDateTime(): string | null {
		const formattedDate = this._datePipe.transform(
			new Date(),
			'yyyy-MM-dd HH:mm:ss',
			'en-US', // This is the LOCALE (data format)
			'es-DO', // This is the TIMEZONE (offset)
		);

		return formattedDate;
	}

	private async ensureCoordinates(): Promise<void> {
		if (!this.coordenadas) {
			await this.getCurrentPosition();
		}
	}

	private normalizeTipoAsistencias(): number[] {
		// The select can return a single value or a list depending on configuration.
		if (typeof this.tipoAsistencias === 'number') {
			return [this.tipoAsistencias];
		}

		return this.tipoAsistencias;
	}

	private buildComentarioBase(identificacion: string): string {
		let comentarioFinal = this.comentario;

		if (identificacion === '') {
			comentarioFinal += '\nNo portaba un documento de identidad.';
		}

		return comentarioFinal;
	}

	private appendMissingInformationNotes(
		currentComment: string,
	): string {
		let comment = currentComment;

		if (!this.hasPersonalInformation) {
			comment += ' \n-No se tienen los datos personales del ciudadano.\n';
		}

		return comment;
	}

	private async showRequiredPictureAlert(): Promise<void> {
		const alert = await this._alert.create({
			header: 'Importante',
			subHeader: 'Se requiere tomar la foto',
			message:
				'La imagen es necesaria para la creación de la asistencia, esta es OBLIGATORIA.',
			buttons: ['Aceptar'],
		});

		await alert.present();
	}

	private resetFormState(): void {
		[this.ciudadanoForm, this.vehiculoForm, this.ubicacionForm].forEach(
			(item) => item.reset(),
		);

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
		const { identificacion, nombre, apellido, genero, telefono } =
			this.ciudadanoForm.value;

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

		const comentarioBase = this.buildComentarioBase(identificacion);
		const comentarioFinal =
			this.appendMissingInformationNotes(comentarioBase);
		const tiempoActual = this.getMyCountryDateTime();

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
			vehiculoColorId,
			vehiculoTipoId,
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
			comentario: comentarioFinal,
			coordenadas: this.coordenadas,
			reportadoPor: this.reportadoPor,
			tipoAsistencias: this.normalizeTipoAsistencias(),
			unidadMiembroId: await this.getUnitMemberId(),
			imagenes: this.imagenes64,
			fueCompletada: this.fueCompletada,
			colorTxt,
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

		await this.ensureCoordinates();
		const newAsistencia = await this.buildAsistanceRequest();

		if (newAsistencia.imagenes.length === 0) {
			await this.showRequiredPictureAlert();
			return;
		}

		this.isSubmitting = true;

		this._asistencia
			.createAsistance(newAsistencia)
			.pipe(finalize(() => (this.isSubmitting = false)))
			.subscribe({
				next: (response) => this.onAsistanceCreated(response),
				error: (error: HttpErrorResponse) =>
					this.onAsistanceCreateError(error),
			});
	}

	private onAsistanceCreated(response: ICreateAsistenciaResponse): void {
		if (!response?.status) {
			this._asistencia.generateRequestResultAlert(
				'Error',
				'',
				'Ocurrió un error al enviar la asistencia, por favor intenta nuevamente.',
			);
			return;
		}

		// El backend resuelve los reenvíos de forma idempotente: si la asistencia ya
		// existía devuelve la misma en lugar de crear un duplicado.
		const message = response.esDuplicada
			? `Esta asistencia ya estaba registrada (No. ${response.id}), no se creó un duplicado.`
			: `La asistencia fue enviada exitosamente (No. ${response.id}).`;

		this.resetFormState();

		this._asistencia.generateRequestResultAlert(
			response.esDuplicada ? 'Ya registrada' : 'Guardado',
			'',
			message,
		);

		this.$router.navigate(['dashboard']);
	}

	private onAsistanceCreateError(error: HttpErrorResponse): void {
		// 409: la misma solicitud está siendo procesada en el servidor. NO es un error
		// que el agente deba reintentar; reintentar es justamente lo que duplicaba.
		if (error?.status === HttpStatusCode.Conflict) {
			void this.showEnProcesoAlert();
			return;
		}

		this._asistencia.generateRequestResultAlert(
			'Error',
			'',
			'Ocurrió un error al enviar la asistencia, por favor intenta nuevamente.',
		);
	}

	async setStatusReportarAsistencia(): Promise<void> {
		const estatusAlert = await this._alert.create({
			header: 'Estatus de la asistencia',
			subHeader: '¿Como desea reportar la asistencia?',
			message: `1.En curso (sin terminar)
					  </br>
					  2.Completada (terminada)`,
			inputs: [
				{ label: 'En Curso', type: 'radio', value: false },
				{
					label: 'Completada',
					type: 'radio',
					value: true,
					checked: true,
				},
			],
			animated: true,
			buttons: ['Ok'],
		});

		await estatusAlert.present();
		const { data } = await estatusAlert.onDidDismiss();

		if (typeof data?.values === 'boolean') {
			this.fueCompletada = data.values;
		}

		await this.confirmCreate();
	}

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

	private toggleSignatureModalState(type: 'citizen' | 'soldier'): void {
		if (type === 'citizen') {
			this.isCitizenSignatureCapture = !this.isCitizenSignatureCapture;
			return;
		}

		this.isSoldierSignatureCapture = !this.isSoldierSignatureCapture;
	}

	disableCitizenSignModal(): void {
		this.toggleSignatureModalState('citizen');
	}

	disableSoldierSignModal(): void {
		this.toggleSignatureModalState('soldier');
	}

	private captureSignature(data: string, modal: IonModal): void {
		this.imagenes64.push(data);
		modal.dismiss('', 'confirm');
	}

	captureCitizenSignature(data: string): void {
		this.captureSignature(data, this.citizenModal);
	}

	captureSoldierSignature(data: string): void {
		this.captureSignature(data, this.soldierModal);
	}
}
