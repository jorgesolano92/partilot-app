import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom, timeout } from 'rxjs';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { AlertController } from '@ionic/angular';
import { environment } from '../../../environments/environment';

export type SpainLocationState =
  | 'checking'
  | 'allowed'
  | 'blocked'
  | 'denied'
  | 'unavailable';

type LatLon = readonly [number, number];

/**
 * Polígonos aproximados del territorio español (respaldo si falla la geocodificación inversa).
 * Excluye Portugal, Francia, Andorra, Gibraltar y Marruecos.
 */
const SPAIN_POLYGONS: ReadonlyArray<ReadonlyArray<LatLon>> = [
  // Península Ibérica española
  [
    [43.79, -7.88],
    [43.47, -3.79],
    [43.39, -1.79],
    [42.90, -0.75],
    [42.68, 0.72],
    [42.49, 1.41], // oeste de Andorra
    [42.44, 1.78], // este de Andorra
    [42.43, 3.17], // Cap de Creus / Portbou
    [41.38, 2.20],
    [40.68, 0.85],
    [39.47, -0.32],
    [38.34, -0.43],
    [37.59, -0.68],
    [36.72, -2.18],
    [36.51, -4.63],
    [36.18, -5.33], // norte de Gibraltar
    [36.00, -5.61], // Tarifa
    [36.53, -6.30],
    [37.18, -7.40], // Ayamonte (frontera PT)
    [38.05, -7.12],
    [38.98, -7.02],
    [39.66, -7.54],
    [40.25, -6.86],
    [41.03, -6.88],
    [41.97, -6.58],
    [41.88, -8.87], // A Guarda (desembocadura Miño)
    [42.88, -9.30], // Fisterra
    [43.37, -8.41],
  ],
  // Islas Baleares
  [
    [40.15, 3.75],
    [40.15, 4.40],
    [39.75, 4.40],
    [39.85, 3.30],
    [39.20, 3.25],
    [38.60, 1.60],
    [38.60, 1.15],
    [39.15, 1.15],
    [39.95, 2.30],
  ],
  // Islas Canarias
  [
    [29.45, -13.40],
    [28.00, -13.80],
    [27.60, -15.40],
    [27.60, -18.20],
    [28.90, -18.10],
    [29.30, -13.90],
  ],
  // Ceuta
  [
    [35.92, -5.37],
    [35.92, -5.27],
    [35.87, -5.27],
    [35.87, -5.37],
  ],
  // Melilla
  [
    [35.32, -2.97],
    [35.32, -2.92],
    [35.27, -2.92],
    [35.27, -2.97],
  ],
];

/**
 * Comprueba si el dispositivo está en territorio español:
 * 1) Geocodificación inversa (`countryCode === 'ES'`, mismo criterio que El Búho Lotero).
 * 2) Respaldo offline por polígonos reales (Península, Baleares, Canarias, Ceuta y Melilla).
 */
@Injectable({ providedIn: 'root' })
export class SpainLocationService {
  private readonly state$ = new BehaviorSubject<SpainLocationState>('checking');
  readonly locationState$ = this.state$.asObservable();

  /** Timeout duro para no quedarse eternamente en "Comprobando…". */
  private readonly hardTimeoutMs = 16000;
  private readonly geocodeTimeoutMs = 4500;
  private gateResolved: boolean | null = null;

  constructor(
    private alertCtrl: AlertController,
    private http: HttpClient
  ) {}

  get currentState(): SpainLocationState {
    return this.state$.value;
  }

  /** En desarrollo web local no bloqueamos para no frenar el trabajo. */
  private get skipOnLocalWeb(): boolean {
    return !Capacitor.isNativePlatform() && /localhost|127\.0\.0\.1/.test(window.location.hostname);
  }

  /**
   * Lee PARTILOT_SPAIN_LOCATION_GATE vía `/app/sync-status`.
   * Fallback: `environment.spainLocationGate` (default false).
   */
  private async isSpainLocationGateEnabled(): Promise<boolean> {
    if (this.gateResolved !== null) {
      return this.gateResolved;
    }
    const fallback = environment.spainLocationGate === true;
    try {
      const res = await firstValueFrom(
        this.http
          .get<{ spain_location_gate?: boolean }>(`${environment.apiUrl}/app/sync-status`, {
            params: { scope: 'results' },
          })
          .pipe(timeout(8000))
      );
      this.gateResolved = res?.spain_location_gate === true;
    } catch {
      this.gateResolved = fallback;
    }
    return this.gateResolved;
  }

  async ensureSpainAccess(forceFresh = false): Promise<SpainLocationState> {
    if (this.skipOnLocalWeb) {
      this.state$.next('allowed');
      return 'allowed';
    }

    if (!(await this.isSpainLocationGateEnabled())) {
      this.state$.next('allowed');
      return 'allowed';
    }

    if (!Capacitor.isNativePlatform() && !('geolocation' in navigator)) {
      this.state$.next('unavailable');
      return 'unavailable';
    }

    this.state$.next('checking');

    try {
      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.checkPermissions();
        let granted = perm.location === 'granted' || perm.coarseLocation === 'granted';
        if (!granted) {
          const req = await Geolocation.requestPermissions();
          granted = req.location === 'granted' || req.coarseLocation === 'granted';
        }
        if (!granted) {
          this.state$.next('denied');
          return 'denied';
        }
      }

      const position = await Promise.race([
        this.getCurrentPosition(forceFresh),
        this.rejectAfter(this.hardTimeoutMs, 'TIMEOUT'),
      ]);
      const allowed = await this.verifyCoordinatesInSpain(
        position.coords.latitude,
        position.coords.longitude
      );
      const next: SpainLocationState = allowed ? 'allowed' : 'blocked';
      this.state$.next(next);
      return next;
    } catch (err: any) {
      const code = err?.code;
      const message = String(err?.message || err || '');
      // PERMISSION_DENIED = 1
      if (code === 1 || /denied|permission/i.test(message)) {
        this.state$.next('denied');
        return 'denied';
      }
      this.state$.next('unavailable');
      return 'unavailable';
    }
  }

  /**
   * Revalida la ubicación en fresco antes de operaciones sensibles (cobro o venta).
   * Si no está permitida, muestra un aviso claro al usuario y devuelve `false`.
   */
  async requireSpainLocationForAction(actionLabel = 'realizar esta operación'): Promise<boolean> {
    const state = await this.ensureSpainAccess(true);
    if (state === 'allowed') {
      return true;
    }

    let header = 'Ubicación no verificable';
    let message = `No hemos podido comprobar tu ubicación actual para ${actionLabel}. Asegúrate de tener el GPS y la conexión activos e inténtalo de nuevo.`;

    if (state === 'denied') {
      header = 'Ubicación requerida';
      message = `Debes habilitar los permisos de ubicación y estar en territorio español para ${actionLabel}.`;
    } else if (state === 'blocked') {
      header = 'Restricción territorial';
      message = `Lo sentimos, solo es posible ${actionLabel} desde territorio español.`;
    }

    const alert = await this.alertCtrl.create({
      header,
      message,
      buttons: ['Aceptar'],
    });
    await alert.present();
    return false;
  }

  private async getCurrentPosition(forceFresh: boolean): Promise<{ coords: { latitude: number; longitude: number } }> {
    if (Capacitor.isNativePlatform()) {
      try {
        return await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 8000,
          maximumAge: forceFresh ? 0 : 60 * 1000,
        });
      } catch (err) {
        console.warn('[SpainLocation] High accuracy failed, retrying balanced:', err);
        return await Geolocation.getCurrentPosition({
          enableHighAccuracy: false,
          timeout: 6000,
          maximumAge: forceFresh ? 0 : 5 * 60 * 1000,
        });
      }
    }
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: forceFresh,
        timeout: 12000,
        maximumAge: forceFresh ? 0 : 60 * 1000,
      });
    });
  }

  private rejectAfter(ms: number, reason: string): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => reject(Object.assign(new Error(reason), { code: 3 })), ms);
    });
  }

  private async verifyCoordinatesInSpain(lat: number, lon: number): Promise<boolean> {
    const country = await this.getCountryFromCoords(lat, lon);
    if (country) {
      return country === 'ES' || country.includes('españa') || country.includes('spain');
    }
    return this.isInSpain(lat, lon);
  }

  private async getCountryFromCoords(lat: number, lng: number): Promise<string> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), this.geocodeTimeoutMs) : null;
    try {
      const response = await fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=es`,
        controller ? { signal: controller.signal } : undefined
      );
      if (response.ok) {
        const data = await response.json();
        const code = data?.countryCode ? String(data.countryCode).trim().toUpperCase() : '';
        if (code) return code;
        return data?.countryName ? String(data.countryName).trim().toLowerCase() : '';
      }
      return '';
    } catch {
      return '';
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  isInSpain(lat: number, lon: number): boolean {
    return SPAIN_POLYGONS.some((polygon) => this.pointInPolygon(lat, lon, polygon));
  }

  private pointInPolygon(lat: number, lon: number, polygon: ReadonlyArray<LatLon>): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [yi, xi] = polygon[i];
      const [yj, xj] = polygon[j];
      const intersect =
        yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (intersect) {
        inside = !inside;
      }
    }
    return inside;
  }
}
