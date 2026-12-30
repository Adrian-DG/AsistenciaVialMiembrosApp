import { Component, OnInit } from '@angular/core';
import {
	IAsistenciaRescateCreate,
	IManiobrasAplicadasRescate,
	IVehiculosInvolucrados,
} from '../../interfaces/iasistencia-rescate-create';
import { CacheService } from 'src/app/modules/cache/services/cache.service';
import { AsistenciaRescateService } from '../../services/rescate/asistencia-rescate.service';

import {
	ProvinciasArray,
	VehicleColors,
	VehicleTypesArray,
} from '../../constants/app.const';
import { distinctUntilChanged, merge } from 'rxjs';
import { FormBuilder, FormControl, FormGroup } from '@angular/forms';
import { IGenericEnum } from 'src/app/modules/cache/interfaces/igeneric-enum';
import { prepararOpciones } from 'src/app/utils/catalogo.util';

// Valor de la opcion "No aparece en la lista" en los selectores de marca y modelo.
const NO_LISTADO = -1;

@Component({
	selector: 'ReportarAsistencia-rescate-form',
	templateUrl: './rescate-form.component.html',
	styleUrls: ['./rescate-form.component.scss'],
})
export class RescateFormComponent implements OnInit {
	constructor(
		public _cache: CacheService,
		private _rescate: AsistenciaRescateService,
		private $fb: FormBuilder
	) {}

	proviciasList = prepararOpciones(ProvinciasArray);
	coloresList = prepararOpciones(VehicleColors);
	tiposList = prepararOpciones(VehicleTypesArray);
	marcasList!: IGenericEnum[];
	modelosList: IGenericEnum[][] = [];
	readonly noListado = NO_LISTADO;

	rescateObj: IAsistenciaRescateCreate = {
		tipoDocumento: 0,
		identificacion: '',
		nombre: '',
		apellido: '',
		edad: 0,
		telefono: '',
		sexo: 0,
		provinciaId: 0,
		municipioId: 0,
		nacionalidadId: 0,
		condicionVictima: 0,
		cantidadPersonasFallecidas: 0,
		cantidadPersonasLesionadas: 0,
		cantidadVehiculos: 1,
		detalles: '',
		entidadRecibioPertenencias: 0,
		entidadRecibioVictima: 0,
		tipoAsistencia: 0,
		unidadId: 0,
		unidadMiembroId: 0,
		vehiculosInvolucrados: [],
		maniobrasAplicadas: [],
	};

	vehiculosInvolucradosForm = this.$fb.group({
		vehiculosArray: this.$fb.array([this.createVehicleForm()]),
	});

	ngOnInit() {
		this.getMarcas();
		this.watchVehiculoSelection(0);
		this._cache.getResource('nacionalidades');
	}

	getMarcas() {
		this._cache
			.getMarcas()
			.subscribe((data: IGenericEnum[]) => (this.marcasList = prepararOpciones(data)));
	}

	private watchVehiculoSelection(index: number): void {
		const { vehiculoTipoId, vehiculoMarcaId, vehiculoModeloId } =
			this.vehiculos.at(index).controls;

		merge(
			vehiculoTipoId.valueChanges.pipe(distinctUntilChanged()),
			vehiculoMarcaId.valueChanges.pipe(distinctUntilChanged()),
		).subscribe(() => {
			if ((vehiculoModeloId.value ?? 0) > 0) {
				vehiculoModeloId.setValue(0);
			}
			this.loadModelos(index);
		});
	}

	private createVehicleForm() {
		return new FormGroup({
			vehiculoTipoId: new FormControl(0),
			vehiculoColorId: new FormControl(0),
			vehiculoMarcaId: new FormControl(0),
			marcaTxt: new FormControl(''),
			vehiculoModeloId: new FormControl(0),
			modeloTxt: new FormControl(''),
			placa: new FormControl(''),
		});
	}

	get vehiculos() {
		return this.vehiculosInvolucradosForm.controls.vehiculosArray;
	}

	isMarcaNoListada(index: number): boolean {
		return this.vehiculos.at(index).value.vehiculoMarcaId === NO_LISTADO;
	}

	// Una marca que no esta en el catalogo tampoco tiene modelos para elegir.
	isModeloNoListado(index: number): boolean {
		return (
			this.isMarcaNoListada(index) ||
			this.vehiculos.at(index).value.vehiculoModeloId === NO_LISTADO
		);
	}

	// Cada vehiculo guarda sus propios modelos: con una lista compartida, elegir la
	// marca del segundo vehiculo dejaba sin opciones al primero.
	loadModelos(index: number): void {
		// Se leen los controles y no el valor del grupo, que se actualiza despues.
		const { vehiculoTipoId, vehiculoMarcaId } =
			this.vehiculos.at(index).controls;
		const tipoId = vehiculoTipoId.value ?? 0;
		const marcaId = vehiculoMarcaId.value ?? 0;

		if (marcaId <= 0) {
			this.modelosList[index] = [];
			return;
		}

		this._cache
			.getModelosByMarca(marcaId, tipoId)
			.subscribe((data: IGenericEnum[]) => {
				// Se descarta la respuesta si el usuario ya cambio de marca o de tipo.
				if (
					vehiculoMarcaId.value === marcaId &&
					(vehiculoTipoId.value ?? 0) === tipoId
				) {
					this.modelosList[index] = prepararOpciones(data);
				}
			});
	}

	private buildVehiculosInvolucrados(): IVehiculosInvolucrados[] {
		return this.vehiculos.controls
			.map((control, index) => {
				const v = control.value;
				const marcaNoListada = this.isMarcaNoListada(index);
				const marcaId = Number(v.vehiculoMarcaId);
				const modeloId = Number(v.vehiculoModeloId);

				// Si no estan en la lista se envia 0 y el texto: el servidor los compara
				// con el catalogo y los crea si no existen.
				return {
					vehiculoTipoId: v.vehiculoTipoId ?? 0,
					vehiculoColorId: v.vehiculoColorId ?? 0,
					vehiculoMarcaId: marcaId > 0 ? marcaId : 0,
					marcaTxt: marcaNoListada
						? (v.marcaTxt ?? '').trim()
						: this.getNombre(this.marcasList, marcaId),
					vehiculoModeloId:
						!marcaNoListada && modeloId > 0 ? modeloId : 0,
					modeloTxt: this.isModeloNoListado(index)
						? (v.modeloTxt ?? '').trim()
						: this.getNombre(this.modelosList[index], modeloId),
					placa: (v.placa ?? '').trim(),
				};
			})
			.filter(
				(v) =>
					v.vehiculoTipoId > 0 ||
					v.vehiculoMarcaId > 0 ||
					v.marcaTxt !== '' ||
					v.placa !== '',
			);
	}

	private getNombre(list: IGenericEnum[] | undefined, id: number): string {
		return list?.find((item) => item.id === id)?.nombre ?? '';
	}

	get isFormValid() {
		const { provinciaId, municipioId } = this.rescateObj;
		return [provinciaId, municipioId].every((value) => value > 0);
	}

	addVehicle() {
		this.vehiculos.push(this.createVehicleForm());
		this.watchVehiculoSelection(this.vehiculos.length - 1);

		this.rescateObj.cantidadVehiculos += 1;
	}

	async createAsistance(): Promise<void> {
		this.rescateObj.unidadMiembroId = await this._rescate.getUnitMemberId();
		this.rescateObj.vehiculosInvolucrados =
			this.buildVehiculosInvolucrados();
		this._rescate.createAsistenciaRescate(this.rescateObj);
	}
}
