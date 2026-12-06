import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { NativeSettings, AndroidSettings, IOSSettings } from 'capacitor-native-settings';

export type SpainLocationState =
  | 'idle'
  | 'checking'
  | 'allowed'
  | 'blocked'
  | 'denied'
  | 'unavailable';

/**
 * Cuentas de demostración para App Review / Google Play: el revisor está fuera
 * de España, así que estas cuentas no pasan por la comprobación de ubicación.
 */
const REVIEW_EXEMPT_EMAILS = ['demo@partilot.es', '15loteria@gmail.com'];
/**
 * Cuentas desechables para que App Review pruebe el borrado de cuenta sin
 * registrarse (el registro exige estar en España): demo+algo@partilot.es o
 * revision[+algo]@partilot.es. Solo las crea Partilot desde España.
 */
const REVIEW_EXEMPT_PATTERN = /^(demo|revision)(\+[a-z0-9._-]+)?@partilot\.es$/;

/**
 * Rutas accesibles sin comprobar la ubicación: arranque, login, desbloqueo
 * biométrico, información legal / juego responsable y eliminación de cuenta.
 * Todo lo demás (registro, participaciones, Lotería Social, ventas/entregas,
 * gestión…) exige estar en España (Ley 13/2011).
 */
const GEO_FREE_ROUTES = [
  '/login',
  '/biometric-unlock',
  '/juego-responsable',
  '/condiciones-legales',
  '/documento-legal',
  '/preguntas-frecuentes',
  '/eliminar-cuenta',
];

/**
 * Comprueba si el dispositivo está en territorio español (bounding box,
 * incluidas Canarias, Baleares, Ceuta y Melilla).
 */
@Injectable({ providedIn: 'root' })
export class SpainLocationService {
  private readonly state$ = new BehaviorSubject<SpainLocationState>('idle');
  readonly locationState$ = this.state$.asObservable();

  get currentState(): SpainLocationState {
    return this.state$.value;
  }

  /** En desarrollo web local no bloqueamos para no frenar el trabajo. */
  private get skipOnLocalWeb(): boolean {
    return !Capacitor.isNativePlatform() && /localhost|127\.0\.0\.1/.test(window.location.hostname);
  }

  /** ¿La sesión actual es una cuenta de revisión exenta? */
  isReviewExemptUser(): boolean {
    try {
      const user = JSON.parse(localStorage.getItem('user') || 'null');
      const email = String(user?.email || '').trim().toLowerCase();
      return !!email && (REVIEW_EXEMPT_EMAILS.includes(email) || REVIEW_EXEMPT_PATTERN.test(email));
    } catch {
      return false;
    }
  }

  /** ¿Esta ruta exige estar en España para el usuario actual? */
  requiresSpain(url: string): boolean {
    if (this.skipOnLocalWeb || this.isReviewExemptUser()) return false;
    const path = (url || '').split('?')[0].split('#')[0];
    if (path === '' || path === '/') return false;
    return !GEO_FREE_ROUTES.some(r => path === r || path.startsWith(r + '/'));
  }

  /** Abre los ajustes de la app para que el usuario conceda el permiso. */
  async openAppSettings(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await NativeSettings.open({
        optionAndroid: AndroidSettings.ApplicationDetails,
        optionIOS: IOSSettings.App,
      });
    } catch (e) {
      console.warn('No se pudieron abrir los ajustes:', e);
    }
  }

  async ensureSpainAccess(): Promise<SpainLocationState> {
    if (this.skipOnLocalWeb) {
      this.state$.next('allowed');
      return 'allowed';
    }

    this.state$.next('checking');

    try {
      const coords = await this.getCoords();
      const allowed = this.isInSpain(coords.latitude, coords.longitude);
      const next: SpainLocationState = allowed ? 'allowed' : 'blocked';
      this.state$.next(next);
      return next;
    } catch (err: any) {
      const next = this.isPermissionError(err) ? 'denied' : 'unavailable';
      this.state$.next(next);
      return next;
    }
  }

  /** Nativo: plugin Capacitor (permiso real de iOS/Android). Web: API del navegador. */
  private async getCoords(): Promise<{ latitude: number; longitude: number }> {
    if (Capacitor.isNativePlatform()) {
      let perm = await Geolocation.checkPermissions();
      if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
        perm = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
      }
      if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
        throw { code: 1 };
      }
      const pos = await this.withTimeout(
        Geolocation.getCurrentPosition({
          enableHighAccuracy: false,
          timeout: 15000,
          maximumAge: 5 * 60 * 1000,
        }),
        20000
      );
      return pos.coords;
    }

    if (!('geolocation' in navigator)) {
      throw new Error('geolocation not available');
    }
    const pos = await this.withTimeout(
      new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 15000,
          maximumAge: 5 * 60 * 1000,
        });
      }),
      60000 // en web incluye el tiempo del aviso de permiso del navegador
    );
    return pos.coords;
  }

  private isPermissionError(err: any): boolean {
    if (err?.code === 1) return true; // PERMISSION_DENIED (web)
    const msg = String(err?.message ?? err ?? '').toLowerCase();
    return msg.includes('denied') || msg.includes('permission');
  }

  /** Evita que la comprobación se quede colgada si el sistema nunca responde. */
  private withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), ms);
      p.then(
        v => { clearTimeout(t); resolve(v); },
        e => { clearTimeout(t); reject(e); }
      );
    });
  }

  isInSpain(lat: number, lon: number): boolean {
    // Península + Baleares + Ceuta/Melilla
    const peninsula =
      lat >= 35.9 && lat <= 43.85 && lon >= -9.6 && lon <= 4.4;
    // Canarias
    const canarias =
      lat >= 27.5 && lat <= 29.5 && lon >= -18.3 && lon <= -13.3;

    return peninsula || canarias;
  }
}
