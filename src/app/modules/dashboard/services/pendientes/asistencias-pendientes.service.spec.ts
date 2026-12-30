import { HttpErrorResponse } from '@angular/common/http';
import { Storage } from '@ionic/storage-angular';
import { BehaviorSubject, NEVER, Observable, of, throwError } from 'rxjs';
import { IAsistanceCreate } from '../../interfaces/iasistance-create';
import { AsistenciasPendientesService } from './asistencias-pendientes.service';

describe('AsistenciasPendientesService', () => {
	const model = { requestId: 'a-1', imagenes: ['foto'] } as IAsistanceCreate;
	const creada = of({ status: true, id: 7, esDuplicada: false, message: '' });
	const falla = (status: number) =>
		throwError(() => new HttpErrorResponse({ status }));

	let conexion$: BehaviorSubject<boolean>;
	let create: jasmine.Spy<(m: IAsistanceCreate) => Observable<unknown>>;
	let token: string | null;
	let service: AsistenciasPendientesService;
	let storage: Storage;

	const nuevoServicio = () =>
		new AsistenciasPendientesService(
			{ isConnected$: conexion$, createAsistance: create } as any,
			{ get: () => token } as any,
		);

	beforeEach(async () => {
		storage = new Storage({
			name: 'sigav_pendientes',
			storeName: 'asistencias',
		});
		await storage.create();
		await storage.clear();
		token = 'token';
		conexion$ = new BehaviorSubject<boolean>(true);
		create = jasmine.createSpy('createAsistance');
		service = nuevoServicio();
	});

	afterEach(async () => {
		clearTimeout((service as any).reintento);
		localStorage.removeItem('0');
		await storage.clear();
	});

	it('borra la asistencia cuando el servidor la confirma', async () => {
		create.and.returnValue(creada);
		expect((await service.enviar(model)).estado).toBe('enviada');
		expect(await storage.length()).toBe(0);
	});

	it('sin conexion la conserva y la envia con la misma clave', async () => {
		create.and.returnValue(falla(0));
		expect((await service.enviar(model)).estado).toBe('pendiente');
		expect(await storage.get('a-1')).toEqual(model);

		// Otra instancia: equivale a cerrar y abrir la aplicacion.
		clearTimeout((service as any).reintento);
		service = nuevoServicio();
		create.and.returnValue(creada);
		await service.procesar();
		expect(create.calls.mostRecent().args[0].requestId).toBe('a-1');
		expect(await storage.length()).toBe(0);
	});

	it('si el servidor la rechaza no queda en cola', async () => {
		create.and.returnValue(falla(500));
		expect((await service.enviar(model)).estado).toBe('rechazada');
		expect(await storage.length()).toBe(0);
	});

	it('una pendiente que falla no frena a las demas ni se pierde', async () => {
		await storage.set('a-1', model);
		await storage.set('b-2', { ...model, requestId: 'b-2' });
		create.and.callFake((m) => (m.requestId === 'a-1' ? falla(500) : creada));
		await service.procesar();
		expect(await storage.keys()).toEqual(['a-1']);
	});

	it('no envia dos veces la que ya esta en curso', async () => {
		create.and.returnValue(NEVER);
		void service.enviar(model);
		await service.procesar();
		await service.procesar();
		expect(create).toHaveBeenCalledTimes(1);
	});

	it('sin sesion no envia nada', async () => {
		await storage.set('a-1', model);
		token = null;
		await service.procesar();
		expect(create).not.toHaveBeenCalled();
	});

	it('recupera las que dejo una version anterior', async () => {
		localStorage.setItem('0', JSON.stringify({ placa: 'X' }));
		create.and.returnValue(falla(0));
		await service.procesar();
		expect(localStorage.getItem('0')).toBeNull();
		expect(create.calls.mostRecent().args[0].requestId).toBeTruthy();
		expect(await storage.length()).toBe(1);
	});
});
