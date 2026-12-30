import {
	AfterViewInit,
	Component,
	ElementRef,
	EventEmitter,
	Input,
	NgZone,
	OnDestroy,
	Output,
	ViewChild,
} from '@angular/core';
import SignaturePad, { PointGroup } from 'signature_pad';

const COLOR_FONDO = 'rgb(255,255,255)';
const MARGEN_RECORTE = 16;
const ANCHO_MAXIMO = 600;

/**
 * Contenido del modal de firma. El fondo siempre es blanco y el trazo oscuro, sin
 * importar el tema, porque la firma se imprime en el reporte.
 */
@Component({
	selector: 'app-signature-pad',
	templateUrl: './signature-pad.component.html',
	styleUrls: ['./signature-pad.component.scss'],
})
export class SignaturePadComponent implements AfterViewInit, OnDestroy {
	@Input() titulo = 'Firma';
	@Input() instruccion = '';
	@Output() captureSignatureEvent = new EventEmitter<string>();
	@Output() cancelar = new EventEmitter<void>();

	@ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;

	isEmpty = true;

	private signaturePad!: SignaturePad;
	private resizeObserver?: ResizeObserver;
	private ancho = 0;
	private alto = 0;

	constructor(private zone: NgZone) {}

	ngAfterViewInit(): void {
		const canvas = this.canvasRef.nativeElement;

		this.signaturePad = new SignaturePad(canvas, {
			penColor: 'rgb(17,40,74)',
			backgroundColor: COLOR_FONDO,
			minWidth: 1.2,
			maxWidth: 3.2,
		});
		this.signaturePad.addEventListener('beginStroke', () =>
			this.zone.run(() => (this.isEmpty = false)),
		);

		// El modal cambia de tamaño al abrirse y al girar el telefono.
		this.resizeObserver = new ResizeObserver(() => this.ajustarCanvas());
		this.resizeObserver.observe(canvas);
	}

	ngOnDestroy(): void {
		this.resizeObserver?.disconnect();
		this.signaturePad?.off();
	}

	clear(): void {
		this.signaturePad.clear();
		this.isEmpty = true;
	}

	undo(): void {
		const trazos = this.signaturePad.toData().slice(0, -1);
		this.signaturePad.fromData(trazos);
		this.isEmpty = trazos.length === 0;
	}

	save(): void {
		if (!this.isEmpty) {
			this.captureSignatureEvent.emit(this.exportarRecortada());
		}
	}

	// Ajusta la resolucion a la pantalla y conserva lo que ya se habia firmado.
	private ajustarCanvas(): void {
		const canvas = this.canvasRef.nativeElement;
		const { offsetWidth, offsetHeight } = canvas;

		if (
			!offsetWidth ||
			!offsetHeight ||
			(offsetWidth === this.ancho && offsetHeight === this.alto)
		) {
			return;
		}

		const trazos = this.reubicarTrazos(offsetWidth, offsetHeight);
		const ratio = Math.max(window.devicePixelRatio || 1, 1);

		this.ancho = offsetWidth;
		this.alto = offsetHeight;
		canvas.width = offsetWidth * ratio;
		canvas.height = offsetHeight * ratio;
		canvas.getContext('2d')?.scale(ratio, ratio);
		this.signaturePad.clear();
		this.signaturePad.fromData(trazos);
	}

	// Centra la firma en el nuevo tamaño y solo la reduce si no cabe.
	private reubicarTrazos(ancho: number, alto: number): PointGroup[] {
		const trazos = this.signaturePad.toData();
		if (trazos.length === 0) {
			return trazos;
		}

		const { minX, maxX, minY, maxY } = this.getLimites(trazos);
		const escala = Math.min(
			1,
			(ancho - MARGEN_RECORTE) / Math.max(1, maxX - minX),
			(alto - MARGEN_RECORTE) / Math.max(1, maxY - minY),
		);
		const centroX = (minX + maxX) / 2;
		const centroY = (minY + maxY) / 2;

		return trazos.map((trazo) => ({
			...trazo,
			points: trazo.points.map((punto) => ({
				...punto,
				x: ancho / 2 + (punto.x - centroX) * escala,
				y: alto / 2 + (punto.y - centroY) * escala,
			})),
		}));
	}

	private getLimites(trazos: PointGroup[]) {
		const puntos = trazos.reduce<{ x: number; y: number }[]>(
			(todos, trazo) => todos.concat(trazo.points),
			[],
		);
		const xs = puntos.map((punto) => punto.x);
		const ys = puntos.map((punto) => punto.y);

		return {
			minX: Math.min(...xs),
			maxX: Math.max(...xs),
			minY: Math.min(...ys),
			maxY: Math.max(...ys),
		};
	}

	// Recorta el espacio en blanco para que la firma se lea bien en el reporte y pese poco.
	private exportarRecortada(): string {
		const canvas = this.canvasRef.nativeElement;
		const { minX, maxX, minY, maxY } = this.getLimites(
			this.signaturePad.toData(),
		);
		const ratio = canvas.width / this.ancho;

		const x = Math.max(0, minX - MARGEN_RECORTE);
		const y = Math.max(0, minY - MARGEN_RECORTE);
		const ancho =
			Math.min(this.ancho, maxX + MARGEN_RECORTE) - x;
		const alto = Math.min(this.alto, maxY + MARGEN_RECORTE) - y;
		const escala = Math.min(ratio, ANCHO_MAXIMO / ancho);

		const salida = document.createElement('canvas');
		salida.width = Math.round(ancho * escala);
		salida.height = Math.round(alto * escala);

		const contexto = salida.getContext('2d');
		if (!contexto || ancho <= 0 || alto <= 0) {
			return this.signaturePad.toDataURL();
		}

		contexto.fillStyle = COLOR_FONDO;
		contexto.fillRect(0, 0, salida.width, salida.height);
		contexto.drawImage(
			canvas,
			x * ratio,
			y * ratio,
			ancho * ratio,
			alto * ratio,
			0,
			0,
			salida.width,
			salida.height,
		);

		return salida.toDataURL('image/png');
	}
}
