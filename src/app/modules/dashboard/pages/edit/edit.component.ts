import { Component, OnInit, AfterViewInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AsistanceService } from '../../services/asistance/asistance.service';
import { IAsistenciaEditViewModel } from '../../interfaces/iasistencia-edit-view-model';
import { CacheService } from 'src/app/modules/cache/services/cache.service';

import { CatalogoRemoto } from 'src/app/utils/catalogo.util';
import { ComponentCanDeactivate } from 'src/app/guard/leave.guard';
import {
	ProvinciasArray,
	VehicleColors,
	VehicleTypesArray,
} from '../../constants/app.const';

@Component({
	selector: 'AsistenciaVial-edit',
	templateUrl: './edit.component.html',
	styleUrls: ['./edit.component.scss'],
})
export class EditComponent
	implements OnInit, AfterViewInit, OnDestroy, ComponentCanDeactivate
{
	id!: number;
	asistenciaObject: IAsistenciaEditViewModel | undefined;

	provinciasArray = ProvinciasArray;
	coloresVehiculosArray = VehicleColors;
	tipoVehiculosArray = VehicleTypesArray;

	readonly marcas = new CatalogoRemoto();
	readonly modelos = new CatalogoRemoto();
	readonly municipios = new CatalogoRemoto();
	// Modelo guardado: se conserva si la marca elegida no tiene modelos registrados.
	private modeloGuardado = 0;

	constructor(
		private $activeRoute: ActivatedRoute,
		private _asistencias: AsistanceService,
		public _cache: CacheService,
		private $router: Router
	) {}

	changesApplied: boolean = true;

	canDeactivate(): boolean {
		return !this.changesApplied;
	}

	ngOnInit() {
		this.$activeRoute.params.subscribe((params) => {
			this.id = parseInt(params['id']);
		});
	}

	ngAfterViewInit(): void {
		if (this.id) {
			this._asistencias
				.getEditAsistenciaViewModel(this.id)
				.subscribe((data: IAsistenciaEditViewModel) => {
					this.asistenciaObject = data;

					this.modeloGuardado = data.vehiculoModeloId;

					this.loadMarcas();
					this.loadModelos();
					this.loadMunicipios();
				});
		}
	}

	ngOnDestroy(): void {
		[this.marcas, this.modelos, this.municipios].forEach((catalogo) =>
			catalogo.limpiar()
		);
	}

	loadMarcas(): void {
		this.marcas.cargar(this._cache.getMarcas());
	}

	loadModelos(): void {
		const { vehiculoMarcaId, vehiculoTipoId } = this.asistenciaObject!;
		this.modelos.cargar(
			this._cache.getModelosByMarca(vehiculoMarcaId, vehiculoTipoId)
		);
	}

	loadMunicipios(): void {
		this.municipios.cargar(
			this._cache.getMunicipiosByProvincia(
				this.asistenciaObject!.provinciaId
			)
		);
	}

	// Los modelos dependen de la marca y del tipo; los municipios, de la provincia.
	onVehiculoChange(): void {
		this.asistenciaObject!.vehiculoModeloId = 0;
		this.loadModelos();
	}

	onProvinciaChange(): void {
		this.asistenciaObject!.municipioId = 0;
		this.loadMunicipios();
	}

	get sinModelos(): boolean {
		const { items, cargando, error } = this.modelos;
		return !cargando && !error && items.length === 0;
	}

	private getDatoPendiente(): string {
		if (!this.asistenciaObject!.vehiculoModeloId && !this.sinModelos) {
			return 'Escoge un modelo antes de guardar.';
		}
		return this.asistenciaObject!.municipioId
			? ''
			: 'Escoge un municipio antes de guardar.';
	}

	saveChanges(): void {
		if (this.asistenciaObject) {
			const pendiente = this.getDatoPendiente();
			if (pendiente) {
				this._asistencias.generateRequestResultAlert(
					'Falta un dato',
					'',
					pendiente
				);
				return;
			}

			this._asistencias
				.guardarCambios({
					...this.asistenciaObject,
					vehiculoModeloId:
						this.asistenciaObject.vehiculoModeloId ||
						this.modeloGuardado,
				})
				.subscribe((response: boolean) => {
					if (response) {
						this.changesApplied = response;
						this._asistencias.generateRequestResultAlert(
							'Exito',
							'',
							'Se guardaron los cambios de forma exitosa!!'
						);
						this.$router.navigate(['dashboard']);
					} else {
						this._asistencias.generateRequestResultAlert(
							'Error',
							'',
							'Algo salió mal, mientras se guardaban los cambios!!'
						);
					}
				});
		}
	}
}
