import { HttpRequest } from '@angular/common/http';
import { NEVER } from 'rxjs';
import { APP_VERSION } from '../utils/version.util';
import { TokenInterceptor } from './token.interceptor';

describe('TokenInterceptor: version de la app', () => {
	const enviar = (url: string, token: string | null = 't') => {
		const handle = jasmine.createSpy('handle').and.returnValue(NEVER);
		const interceptor = new TokenInterceptor(
			{ get: () => token } as any,
			{} as any,
		);
		interceptor.intercept(
			new HttpRequest('GET', url.replace('API', (interceptor as any).apiUrl)),
			{ handle },
		);
		return handle.calls.mostRecent().args[0].headers.get('X-App-Version');
	};

	it('la envia al API junto con la sesion', () => {
		expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
		expect(enviar('API/asistencias/create')).toBe(APP_VERSION);
	});

	it('no la envia a terceros ni sin sesion', () => {
		expect(enviar('https://otro.com/x')).toBeNull();
		expect(enviar('API/auth/login', null)).toBeNull();
	});
});
