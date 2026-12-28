import { Component, EventEmitter, Input, Output, forwardRef } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { IGenericEnum } from 'src/app/modules/cache/interfaces/igeneric-enum';

// A partir de esta cantidad de opciones se muestra el buscador.
const MIN_OPCIONES_BUSCADOR = 9;

/**
 * Selector a pantalla completa con buscador, para catalogos largos (marcas, modelos,
 * municipios). Muestra el estado de carga y permite reintentar si falla la conexion.
 */
@Component({
	selector: 'app-option-picker',
	templateUrl: './option-picker.component.html',
	styleUrls: ['./option-picker.component.scss'],
	providers: [
		{
			provide: NG_VALUE_ACCESSOR,
			useExisting: forwardRef(() => OptionPickerComponent),
			multi: true,
		},
	],
})
export class OptionPickerComponent implements ControlValueAccessor {
	@Input() label = '';
	@Input() placeholder = 'Seleccionar';
	@Input() options: IGenericEnum[] = [];
	@Input() loading = false;
	@Input() error = false;
	@Input() invalid = false;
	// Opcion fija al inicio de la lista, por ejemplo "No aparece en la lista".
	@Input() fixedOption: IGenericEnum | null = null;
	@Output() reload = new EventEmitter<void>();

	value: number | null = null;
	disabled = false;
	isOpen = false;
	search = '';

	private onChange: (value: number) => void = () => {};
	private onTouched: () => void = () => {};

	get selectedName(): string {
		if (!this.value) {
			return '';
		}

		return (
			[this.fixedOption, ...this.options].find(
				(item) => item?.id === this.value,
			)?.nombre ?? ''
		);
	}

	get showSearch(): boolean {
		return this.options.length >= MIN_OPCIONES_BUSCADOR;
	}

	get filteredOptions(): IGenericEnum[] {
		const term = this.normalize(this.search);
		return term
			? this.options.filter((item) =>
					this.normalize(item.nombre).includes(term),
				)
			: this.options;
	}

	open(): void {
		this.search = '';
		this.isOpen = true;
	}

	close(): void {
		if (this.isOpen) {
			this.isOpen = false;
			this.onTouched();
		}
	}

	select(item: IGenericEnum): void {
		this.value = item.id;
		this.onChange(item.id);
		this.close();
	}

	trackById(_: number, item: IGenericEnum): number {
		return item.id;
	}

	writeValue(value: number | null): void {
		this.value = value;
	}

	registerOnChange(fn: (value: number) => void): void {
		this.onChange = fn;
	}

	registerOnTouched(fn: () => void): void {
		this.onTouched = fn;
	}

	setDisabledState(isDisabled: boolean): void {
		this.disabled = isDisabled;
	}

	// Ignora mayusculas y acentos al buscar.
	private normalize(text: string): string {
		return (text ?? '')
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '')
			.toLowerCase()
			.trim();
	}
}
