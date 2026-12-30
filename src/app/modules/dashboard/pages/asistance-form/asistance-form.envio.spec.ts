import { DatePipe, registerLocaleData } from '@angular/common';
import localeEsDo from '@angular/common/locales/es-DO';
import { FormBuilder } from '@angular/forms';
import { AsistanceFormComponent } from './asistance-form.component';

registerLocaleData(localeEsDo, 'es-DO');

describe('AsistanceFormComponent: envio', () => {
	const crear = (exacta: () => Promise<string>) => {
		const enviar = jasmine
			.createSpy('enviar')
			.and.resolveTo({ estado: 'pendiente' });
		const navigate = jasmine.createSpy('navigate');
		const component = new (AsistanceFormComponent as any)(
			new FormBuilder(),
			{},
			{ getStorageData: async () => ['', 5] },
			{ generateRequestResultAlert: async () => undefined },
			{},
			{ navigate },
			new DatePipe('en-US'),
			{},
			{
				getApproximateCoordinates: async () => '18.1, -69.1',
				getCoordinates: exacta,
				isDenied: () => false,
			},
			{ enviar },
		);
		spyOn(component, 'isStepValid').and.returnValue(true);
		return { component, enviar, navigate };
	};

	it('usa la posicion exacta si ya se obtuvo', async () => {
		const { component, enviar } = crear(async () => '18.5, -69.9');
		await component.getCurrentPosition();
		await component.createAsistance();
		expect(enviar.calls.mostRecent().args[0].coordenadas).toBe(
			'18.5, -69.9',
		);
	});

	it('si el GPS no responde envia la aproximada en unos 3 segundos', async () => {
		const { component, enviar, navigate } = crear(
			() => new Promise(() => undefined),
		);
		void component.getCurrentPosition();
		const inicio = Date.now();
		await component.createAsistance();
		expect(Date.now() - inicio).toBeLessThan(4000);
		expect(enviar.calls.mostRecent().args[0].coordenadas).toBe(
			'18.1, -69.1',
		);
		expect(component.isSubmitting).toBeFalse();
		expect(navigate).toHaveBeenCalledWith(['dashboard']);
	});
});
