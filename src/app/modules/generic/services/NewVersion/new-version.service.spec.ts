import { fakeAsync, flushMicrotasks, tick, discardPeriodicTasks } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { NewVersionService } from './new-version.service';

describe('NewVersionService', () => {
	let router: { url: string; getCurrentNavigation: () => null };
	let pendientes: { ocupado: boolean };
	let cargando: BehaviorSubject<boolean>;
	let versiones: Subject<{ type: string }>;
	let unrecoverable: Subject<unknown>;
	let checkForUpdate: jasmine.Spy;
	let recargar: jasmine.Spy;
	let alPresentarAviso: () => void;
	let service: NewVersionService;

	const iniciar = () => {
		service.checkForUpdateAutomatically();
		versiones.next({ type: 'VERSION_READY' });
		flushMicrotasks();
	};
	const terminar = () => {
		// Deja que se recargue para que no queden reintentos en marcha.
		router.url = '/dashboard';
		pendientes.ocupado = false;
		cargando.next(false);
		tick(5000);
		discardPeriodicTasks();
	};

	beforeEach(() => {
		sessionStorage.removeItem('sigav_ultima_recarga');
		router = { url: '/dashboard', getCurrentNavigation: () => null };
		pendientes = { ocupado: false };
		cargando = new BehaviorSubject<boolean>(false);
		versiones = new Subject();
		unrecoverable = new Subject();
		checkForUpdate = jasmine.createSpy().and.resolveTo(false);
		alPresentarAviso = () => undefined;
		service = new (NewVersionService as any)(
			{
				isEnabled: true,
				versionUpdates: versiones,
				unrecoverable,
				checkForUpdate,
			},
			{ runOutsideAngular: (fn: () => unknown) => fn() },
			{
				create: async () => ({
					present: async () => alPresentarAviso(),
					onDidDismiss: async () => undefined,
				}),
			},
			{},
			router,
			pendientes,
			{ isLoading$: cargando },
		);
		recargar = spyOn(service as any, 'recargar');
	});

	afterEach(() => sessionStorage.removeItem('sigav_ultima_recarga'));

	it('recarga en el inicio cuando no hay nada en curso', fakeAsync(() => {
		iniciar();
		expect(recargar).toHaveBeenCalledTimes(1);
		discardPeriodicTasks();
	}));

	it('no interrumpe un formulario y recarga al volver al inicio', fakeAsync(() => {
		router.url = '/dashboard/create';
		iniciar();
		tick(60000);
		expect(recargar).not.toHaveBeenCalled();
		terminar();
		expect(recargar).toHaveBeenCalledTimes(1);
	}));

	it('espera a que termine un envio', fakeAsync(() => {
		pendientes.ocupado = true;
		iniciar();
		tick(20000);
		expect(recargar).not.toHaveBeenCalled();
		terminar();
		expect(recargar).toHaveBeenCalledTimes(1);
	}));

	it('no recarga si se abre un formulario durante el aviso', fakeAsync(() => {
		alPresentarAviso = () => (router.url = '/dashboard/create');
		iniciar();
		expect(recargar).not.toHaveBeenCalled();
		alPresentarAviso = () => undefined;
		terminar();
		expect(recargar).toHaveBeenCalledTimes(1);
	}));

	it('no cierra un mensaje que el agente no ha leido', fakeAsync(() => {
		const dialogo = spyOn(service as any, 'hayDialogoAbierto');
		dialogo.and.returnValue(true);
		iniciar();
		expect(recargar).not.toHaveBeenCalled();
		dialogo.and.returnValue(false);
		terminar();
		expect(recargar).toHaveBeenCalledTimes(1);
	}));

	it('no recarga en bucle', fakeAsync(() => {
		sessionStorage.setItem('sigav_ultima_recarga', String(Date.now()));
		iniciar();
		tick(60000);
		expect(recargar).not.toHaveBeenCalled();
		sessionStorage.removeItem('sigav_ultima_recarga');
		terminar();
	}));

	it('busca versiones cada 30 minutos aunque falle la red', fakeAsync(() => {
		checkForUpdate.and.rejectWith(new Error('sin red'));
		service.checkForUpdateAutomatically();
		tick(60 * 60 * 1000);
		expect(checkForUpdate).toHaveBeenCalledTimes(2);
		discardPeriodicTasks();
	}));
});
