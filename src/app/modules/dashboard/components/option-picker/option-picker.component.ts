import { Component, EventEmitter, Input, Output, forwardRef } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { IGenericEnum } from 'src/app/modules/cache/interfaces/igeneric-enum';
import { normalizarTexto, prepararOpciones } from 'src/app/utils/catalogo.util';

/**
 * Selector a pantalla completa con buscador. Ordena las opciones y oculta las genericas
 * ("Desconocido", "Otro"). Si se indica fixedOption, permite escribir lo que no aparece.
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
	@Input() placeholder = 'Escoge una opción';
	@Input() set options(items: IGenericEnum[] | null) {
		this.opciones = prepararOpciones(items);
	}
	@Input() loading = false;
	@Input() error = false;
	@Input() invalid = false;
	// Falta elegir antes otro dato del que dependen las opciones.
	@Input() bloqueado = false;
	// Opcion para escribir el dato cuando no aparece en la lista.
	@Input() fixedOption: IGenericEnum | null = null;
	@Output() reload = new EventEmitter<void>();
	// Lo que se estaba buscando al elegir escribirlo, para no teclearlo dos veces.
	@Output() escribir = new EventEmitter<string>();

	opciones: IGenericEnum[] = [];
	value: number | null = null;
	disabled = false;
	isOpen = false;
	search = '';

	private onChange: (value: number) => void = () => {};
	private onTouched: () => void = () => {};

	get selectedName(): string {
		if (this.esNoListado) {
			return 'No está en la lista';
		}

		return (
			this.opciones.find((item) => item.id === this.value)?.nombre ?? ''
		);
	}

	get esNoListado(): boolean {
		return !!this.fixedOption && this.value === this.fixedOption.id;
	}

	get filteredOptions(): IGenericEnum[] {
		const term = normalizarTexto(this.search);
		return term
			? this.opciones.filter((item) =>
					normalizarTexto(item.nombre).includes(term),
				)
			: this.opciones;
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

	selectNoListado(item: IGenericEnum): void {
		const texto = this.search.trim();
		this.select(item);
		if (texto) {
			this.escribir.emit(texto);
		}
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
}
