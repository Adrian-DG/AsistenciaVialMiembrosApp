export interface ICreateAsistenciaResponse {
	id: number;
	// true cuando el backend resolvio la solicitud de forma idempotente porque la
	// asistencia ya existia (reenvio). No se creo un registro nuevo.
	esDuplicada: boolean;
	status: boolean;
	message: string;
}
