export interface IAsistanceCreate {
	// Clave de idempotencia: se genera una sola vez por formulario y se reusa en
	// cada reintento, para que el backend reconozca el reenvio y no duplique.
	requestId: string;
	identificacion: string;
	nombre: string;
	apellido: string;
	genero: number;
	esExtranjero: boolean;
	telefono: string;
	vehiculoTipoId: number;
	vehiculoColorId: number;
	vehiculoModeloId: number;
	vehiculoMarcaId: number;
	placa: string;
	coordenadas: string;
	municipioId: number;
	provinciaId: number;
	direccion: string;
	unidadMiembroId: number;
	imagenes: string[];
	tipoAsistencias: number[];
	comentario: string;
	reportadoPor: number;
	fueCompletada: boolean;
	//direccion: string;
	colorTxt: string;
	marcaTxt: string;
	modeloTxt: string;
	solicitoApoyo: boolean;
	unidadAlfaId: number | null;
	tiempoLlegada: string | null;
	tiempoCompletada: string | null;
	tiempoCreacion: string | null;
}
