import { Injectable, isDevMode } from '@angular/core';
import {
	HttpRequest,
	HttpHandler,
	HttpEvent,
	HttpInterceptor,
	HttpErrorResponse,
	HttpContextToken,
} from '@angular/common/http';
import { Observable, catchError, filter, finalize, throwError } from 'rxjs';
import { SpinnerService } from '../modules/generic/services/spinner/spinner.service';

/** Marca las solicitudes que no deben bloquear la pantalla mientras se completan. */
export const SIN_SPINNER = new HttpContextToken<boolean>(() => false);

@Injectable()
export class LoadingInterceptor implements HttpInterceptor {
	constructor(private _spinner: SpinnerService) {}

	intercept(
		request: HttpRequest<unknown>,
		next: HttpHandler
	): Observable<HttpEvent<unknown>> {
		if (request.context.get(SIN_SPINNER)) {
			return next.handle(request);
		}

		this._spinner.showLoading(true);
		return next.handle(request).pipe(
			finalize(() => {
				isDevMode()
					? setTimeout(() => this._spinner.showLoading(false), 2000)
					: this._spinner.showLoading(false);
			}),
			catchError((error: HttpErrorResponse) => {
				// Se re-emite el HttpErrorResponse original para que cada consumidor
				// pueda leer el status (por ejemplo 409 = asistencia ya en proceso).
				return throwError(() => error);
			})
		);
	}
}
