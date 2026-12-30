import { Observable, Subscription } from 'rxjs';
import { IGenericEnum } from '../modules/cache/interfaces/igeneric-enum';

// Mismos textos que el backend considera genericos (VehiculoTextoHelper.cs): no
// identifican nada, asi que no se ofrecen en las listas ni se aceptan escritos.
const TEXTOS_GENERICOS = new Set([
	'NA', 'NOAPLICA', 'NINGUNO', 'NINGUNA', 'NOSE', 'NOSABE', 'NOTIENE',
	'NOVISIBLE', 'NOESPECIFICADO', 'NOESPECIFICADA', 'SINMARCA', 'SINMODELO',
	'SINESPECIFICAR', 'DESCONOCIDO', 'DESCONOCIDA', 'OTRO', 'OTRA', 'OTROS',
	'OTRAS', 'MARCA', 'MODELO',
]);

/** Quita mayusculas y acentos para comparar textos. */
export const normalizarTexto = (texto: string | null | undefined): string =>
	(texto ?? '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.trim();

const clave = (texto: string | null | undefined): string =>
	normalizarTexto(texto)
		.replace(/[^a-z0-9]/g, '')
		.toUpperCase();

/** Indica si lo escrito es relleno: "desconocido", "N/A", "xxxx", "---". */
export const esTextoGenerico = (texto: string | null | undefined): boolean => {
	const valor = clave(texto);
	return (
		valor.length === 0 ||
		(valor.length > 2 && new Set(valor).size === 1) ||
		TEXTOS_GENERICOS.has(valor)
	);
};

/** Opciones que el agente puede elegir: sin genericas y en orden alfabetico. */
export const prepararOpciones = (
	items: IGenericEnum[] | null | undefined,
): IGenericEnum[] =>
	(items ?? [])
		.filter((item) => !TEXTOS_GENERICOS.has(clave(item.nombre)))
		.sort((a, b) =>
			a.nombre.localeCompare(b.nombre, 'es', {
				sensitivity: 'base',
				numeric: true,
			}),
		);

/** Lista que se carga del servidor, con su estado de carga y de error. */
export class CatalogoRemoto {
	items: IGenericEnum[] = [];
	cargando = false;
	error = false;
	private carga?: Subscription;

	cargar(source$: Observable<IGenericEnum[]>): void {
		// limpiar() cancela la carga anterior: una respuesta tardia no reemplaza a la actual.
		this.limpiar();
		this.cargando = true;
		this.carga = source$.subscribe({
			next: (data) => {
				this.items = prepararOpciones(data);
				this.cargando = false;
			},
			error: () => {
				this.error = true;
				this.cargando = false;
			},
		});
	}

	limpiar(): void {
		this.carga?.unsubscribe();
		this.items = [];
		this.cargando = false;
		this.error = false;
	}
}
