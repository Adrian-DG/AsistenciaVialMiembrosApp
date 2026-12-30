import { HttpContext } from '@angular/common/http';
import { Storage } from '@ionic/storage-angular';
import { of, throwError, toArray, firstValueFrom } from 'rxjs';
import { SIN_SPINNER } from 'src/app/interceptors/loading.interceptor';
import { CacheService } from './cache.service';

describe('CacheService', () => {
	const vieja = [{ id: 1, nombre: 'Toyota' }];
	const nueva = [...vieja, { id: 2, nombre: 'Honda' }];
	let get: jasmine.Spy;
	let service: CacheService;
	let storage: Storage;

	const pedir = () => firstValueFrom(service.getMarcas().pipe(toArray()));

	beforeEach(async () => {
		storage = new Storage({
			name: 'sigav_catalogos',
			storeName: 'catalogos',
		});
		await storage.create();
		await storage.clear();
		get = jasmine.createSpy('get').and.returnValue(of(vieja));
		service = new CacheService({ get } as any, {} as any);
	});

	afterEach(() => storage.clear());

	it('la primera vez usa el servidor, sin tapar la pantalla', async () => {
		expect(await pedir()).toEqual([vieja]);
		const context: HttpContext = get.calls.mostRecent().args[1].context;
		expect(context.get(SIN_SPINNER)).toBeTrue();
	});

	it('muestra la guardada y luego la del servidor si cambio', async () => {
		await pedir();
		expect(await pedir()).toEqual([vieja]);
		get.and.returnValue(of(nueva));
		expect(await pedir()).toEqual([vieja, nueva]);
	});

	it('sin conexion usa la guardada', async () => {
		await pedir();
		get.and.returnValue(throwError(() => new Error('sin red')));
		expect(await pedir()).toEqual([vieja]);
	});

	it('sin conexion ni lista guardada avisa del error', async () => {
		get.and.returnValue(throwError(() => new Error('sin red')));
		await expectAsync(pedir()).toBeRejected();
	});

	it('no mezcla listas con filtros distintos', async () => {
		await firstValueFrom(service.getMunicipiosByProvincia(1));
		get.and.returnValue(throwError(() => new Error('sin red')));
		await expectAsync(
			firstValueFrom(service.getMunicipiosByProvincia(2)),
		).toBeRejected();
	});

	it('precarga una vez al dia, y reintenta si se interrumpio', async () => {
		get.and.returnValue(throwError(() => new Error('sin red')));
		await service.precargar([1, 2]);
		get.calls.reset();
		get.and.returnValue(of(vieja));
		await service.precargar([1, 2]);
		await service.precargar([1, 2]);
		// Marcas, dos categorias y dos provincias.
		expect(get).toHaveBeenCalledTimes(5);
	});
});
