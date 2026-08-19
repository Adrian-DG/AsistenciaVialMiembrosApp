export interface IGuestAccessResponse {
	created: boolean;
	isAuthorized: boolean;
	status: boolean;
	message: string;
	// Token de invitado: solo habilita consultas de métricas, nunca endpoints
	// operativos (crear o modificar asistencias).
	token: string;
}
