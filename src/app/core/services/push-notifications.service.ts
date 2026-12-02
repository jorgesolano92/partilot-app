import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { ToastController } from '@ionic/angular';
import { Capacitor } from '@capacitor/core';
import {
  ActionPerformed,
  PushNotifications,
  PushNotificationSchema,
  Token,
} from '@capacitor/push-notifications';
import { BehaviorSubject, Observable, Subject, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { SessionTokenService } from './session-token.service';
import { InAppNotificationsService } from './in-app-notifications.service';

const STORAGE_KEY = 'fcm_device_token';

/**
 * Push nativo vía Capacitor: en Android el token es FCM (tras configurar Firebase / google-services.json).
 * El envío al backend es opcional: define {@link environment.fcmDeviceRegisterPath}.
 */
@Injectable({ providedIn: 'root' })
export class PushNotificationsService {
  private listenersAttached = false;

  /** Último token de dispositivo (FCM en Android). */
  readonly deviceToken$ = new BehaviorSubject<string | null>(null);
  private readonly foregroundSubject = new Subject<PushNotificationSchema>();
  readonly foregroundNotification$ = this.foregroundSubject.asObservable();

  constructor(
    private http: HttpClient,
    private router: Router,
    private toastController: ToastController,
    private sessionToken: SessionTokenService,
    private inAppNotifications: InAppNotificationsService
  ) {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      this.deviceToken$.next(saved);
    }
  }

  /**
   * Solicita permisos, registra listeners y pide el token al sistema.
   * Idempotente: los listeners solo se registran una vez.
   */
  async initialize(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      return;
    }

    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') {
      console.warn('[Push] Permiso de notificaciones no concedido:', perm.receive);
      return;
    }

    if (!this.listenersAttached) {
      this.listenersAttached = true;
      await PushNotifications.addListener('registration', (t: Token) => {
        const v = t.value;
        if (v) {
          localStorage.setItem(STORAGE_KEY, v);
          this.deviceToken$.next(v);
          this.syncTokenWithBackend().subscribe();
        }
      });
      await PushNotifications.addListener('registrationError', (err) => {
        console.warn('[Push] Error de registro:', err.error);
      });
      await PushNotifications.addListener('pushNotificationReceived', (n: PushNotificationSchema) => {
        this.onForegroundNotification(n);
      });
      await PushNotifications.addListener('pushNotificationActionPerformed', (a: ActionPerformed) => {
        this.onNotificationOpened(a);
      });
    }

    await PushNotifications.register();
  }

  /** Borra token local (p. ej. al cerrar sesión). No llama a FCM unregister. */
  clearLocalDeviceToken(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.deviceToken$.next(null);
  }

  /**
   * Envía el token al backend si hay sesión y `environment.fcmDeviceRegisterPath` está definido.
   * Devuelve `true` si se sincronizó correctamente (o no aplica en web/sin endpoint), `false` si falló o falta token en nativo.
   */
  syncTokenWithBackend(): Observable<boolean> {
    const path = environment.fcmDeviceRegisterPath;
    if (!path) {
      return of(true);
    }
    const authToken = this.sessionToken.getToken();
    const deviceToken = this.deviceToken$.value;
    if (!authToken) {
      return of(false);
    }
    if (!deviceToken) {
      return of(!Capacitor.isNativePlatform());
    }
    const base = environment.apiUrl.replace(/\/$/, '');
    const rel = path.replace(/^\//, '');
    const url = `${base}/${rel}`;
    const platform = Capacitor.getPlatform();
    return this.http.post(url, { fcm_token: deviceToken, platform }).pipe(
      map(() => true),
      catchError((err) => {
        console.warn('[Push] No se pudo registrar el token en el servidor:', err);
        return of(false);
      })
    );
  }

  /**
   * Elimina este dispositivo en el servidor (misma API Bearer que el resto).
   * Devuelve `true` si se desregistró (o no aplica), `false` si falló en el servidor.
   */
  unregisterFromBackend(): Observable<boolean> {
    const path = environment.fcmDeviceUnregisterPath;
    if (!path) {
      return of(true);
    }
    const authToken = this.sessionToken.getToken();
    const deviceToken = this.deviceToken$.value || localStorage.getItem(STORAGE_KEY);
    if (!authToken) {
      return of(false);
    }
    if (!deviceToken) {
      return of(!Capacitor.isNativePlatform());
    }
    const base = environment.apiUrl.replace(/\/$/, '');
    const url = `${base}/${path.replace(/^\//, '')}`;
    return this.http.post(url, { fcm_token: deviceToken }).pipe(
      map(() => true),
      catchError((err) => {
        console.warn('[Push] No se pudo eliminar el token en el servidor:', err);
        return of(false);
      })
    );
  }

  private onForegroundNotification(n: PushNotificationSchema): void {
    console.info('[Push] Notificación recibida en primer plano');
    this.foregroundSubject.next(n);

    if (this.sessionToken.getToken()) {
      this.inAppNotifications.unreadCount().subscribe({
        next: (r) => {
          if (r?.success && typeof r.count === 'number') {
            try {
              localStorage.setItem('notificaciones_unread_server', String(r.count));
            } catch {
              /* ignore */
            }
          }
        },
        error: () => {
          /* ignore */
        },
      });
    }

    const data = n.data as Record<string, unknown> | undefined;
    void this.presentForegroundToast(n.title || 'Nueva notificación', n.body || '', data);
  }

  private async presentForegroundToast(
    header: string,
    message: string,
    data?: Record<string, unknown>
  ): Promise<void> {
    const toast = await this.toastController.create({
      header,
      message,
      duration: 4500,
      position: 'top',
      cssClass: ['partilot-toast', 'partilot-toast-ok'],
      buttons: [
        {
          text: 'Ver',
          handler: () => {
            this.openNotificationTarget(data, true);
          },
        },
      ],
    });
    await toast.present();
  }

  /** Al pulsar la notificación: prioriza `notification_id` → modal en bandeja; si no, `url`/`route`. */
  private onNotificationOpened(a: ActionPerformed): void {
    const data = a.notification?.data as Record<string, unknown> | undefined;
    this.openNotificationTarget(data, false);
  }

  private openNotificationTarget(
    data: Record<string, unknown> | undefined,
    fallbackToInbox: boolean
  ): void {
    if (!data) {
      if (fallbackToInbox) {
        void this.router.navigate(['/tabs/notificaciones']);
      }
      return;
    }
    const nid = data['notification_id'] ?? data['notificationId'];
    if (nid != null && String(nid).trim() !== '') {
      void this.router.navigate(['/tabs/notificaciones'], {
        queryParams: { modalId: String(nid) },
        replaceUrl: true,
      });
      return;
    }
    const raw = data['url'] ?? data['route'];
    if (typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//')) {
      void this.router.navigateByUrl(raw);
      return;
    }
    if (fallbackToInbox) {
      void this.router.navigate(['/tabs/notificaciones']);
    }
  }
}
