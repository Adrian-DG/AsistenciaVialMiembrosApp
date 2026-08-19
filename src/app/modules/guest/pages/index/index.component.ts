import { Component, OnInit } from '@angular/core';
import { GuestService } from '../../services/guest.service';
import { FormControl, Validators } from '@angular/forms';
import { Observable } from 'rxjs';

@Component({
	selector: 'ReportarAsistencia-index',
	templateUrl: './index.component.html',
	styleUrls: ['./index.component.scss'],
})
export class IndexComponent implements OnInit {
	cedula: FormControl<string> = new FormControl<string>('', {
		nonNullable: true,
		validators: [
			Validators.required,
			Validators.minLength(11),
			Validators.maxLength(11),
			Validators.pattern('^[0-9]+$'),
		],
	});

	// Mensaje que devuelve el API cuando la cédula no existe o no está autorizada.
	accessDenied$: Observable<string | null>;

	constructor(private _guest: GuestService) {
		this.accessDenied$ = this._guest.accessDenied$;
	}

	ngOnInit() {
		this._guest.checkIfGuestAuthenticated();
	}

	validate(): void {
		const normalizedCedula = this.cedula.value.trim();
		if (this.cedula.invalid || !normalizedCedula) {
			this.cedula.markAsTouched();
			return;
		}

		this._guest.confirmGuestAccess(normalizedCedula);
	}
}
