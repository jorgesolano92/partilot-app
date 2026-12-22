import { Component, OnDestroy, OnInit } from '@angular/core';
import { MenuController } from '@ionic/angular';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from './core/services/auth.service';
import { BiometricService } from './core/services/biometric.service';
import { PushNotificationsService } from './core/services/push-notifications.service';
import { SpainLocationService, SpainLocationState } from './core/services/spain-location.service';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Keyboard } from '@capacitor/keyboard';
import { StatusBar, Style } from '@capacitor/status-bar';
import { environment } from '../environments/environment';
import {
  esUrlComprobacionParticipacion,
  queryParamsDesdeDeepLink,
} from './core/utils/participation-deeplink.util';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent implements OnInit, OnDestroy {
  currentRoute: string = '';
  rolActual: 'usuario' | 'vendedor' | 'gestor' = 'usuario';
  userName: string = '';
  userEmail: string = '';
  userImage: string | null = null;
  geoState: SpainLocationState = 'checking';
  private geoCheckedOnce = false;

  private appStateListener: PluginListenerHandle | null = null;
  private appUrlOpenListener: PluginListenerHandle | null = null;
  private keyboardListeners: PluginListenerHandle[] = [];
  private initialViewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;

  constructor(
    private menuController: MenuController,
    private router: Router,
    public authService: AuthService,
    private biometricService: BiometricService,
    private pushNotificationsService: PushNotificationsService,
    private spainLocation: SpainLocationService
  ) {
    // Detectar cambios de ruta
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      this.currentRoute = event.url;
      this.detectarRol();
      this.actualizarUsuario();
      this.evaluarUbicacionSiCorresponde();
    });
  }

  get geoBlockVisible(): boolean {
    // No mostrar mientras se consulta backend/ubicación; solo tras un resultado denegatorio.
    if (
      !this.authService.isLoggedIn() ||
      this.geoState === 'allowed' ||
      this.geoState === 'checking'
    ) {
      return false;
    }
    const path = (this.currentRoute || this.router.url || '').split('?')[0];
    if (this.esRutaExentaUbicacion(path)) {
      return false;
    }
    return true;
  }

  private esRutaExentaUbicacion(path: string): boolean {
    const p = path || '';
    return (
      p === '' ||
      p === '/' ||
      p.startsWith('/login') ||
      p.startsWith('/registro') ||
      p.startsWith('/recuperar-contrasena') ||
      p.startsWith('/restablecer-contrasena') ||
      p.startsWith('/condiciones-legales') ||
      p.startsWith('/tabs/condiciones-legales') ||
      p.startsWith('/documento-legal') ||
      p.startsWith('/biometric-unlock') ||
      p.startsWith('/biometric-setup') ||
      p.startsWith('/aceptacion-rol') ||
      p.startsWith('/juego-responsable') ||
      p.startsWith('/tabs/juego-responsable')
    );
  }

  private evaluarUbicacionSiCorresponde(): void {
    const path = (this.currentRoute || this.router.url || '').split('?')[0];
    if (!this.authService.isLoggedIn() || this.esRutaExentaUbicacion(path)) {
      return;
    }
    if (!this.geoCheckedOnce || (this.geoState !== 'allowed' && this.geoState !== 'checking')) {
      this.geoCheckedOnce = true;
      void this.reintentarUbicacion();
    }
  }

  async ngOnInit() {
    this.biometricService.restoreUnlockAfterProcessRestart();
    this.detectarRol();
    this.actualizarUsuario();
    await this.inicializarStatusBar();
    await this.registrarListenerEstadoApp();
    await this.registrarDeepLinks();
    await this.registrarListenersTeclado();
    this.evaluarUbicacionSiCorresponde();
    try {
      await this.pushNotificationsService.initialize();
      this.pushNotificationsService.syncTokenWithBackend().subscribe();
    } catch (e) {
      console.warn('Push notifications init:', e);
    }
  }

  async reintentarUbicacion(): Promise<void> {
    this.geoState = 'checking';
    this.geoState = await this.spainLocation.ensureSpainAccess();
  }

  ngOnDestroy(): void {
    void this.appStateListener?.remove();
    this.appStateListener = null;
    void this.appUrlOpenListener?.remove();
    this.appUrlOpenListener = null;
    for (const l of this.keyboardListeners) {
      void l.remove();
    }
    this.keyboardListeners = [];
    document.body.classList.remove('keyboard-open');
  }

  private async registrarListenersTeclado(): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      try {
        const showL = await Keyboard.addListener('keyboardWillShow', () => {
          document.body.classList.add('keyboard-open');
        });
        const didShowL = await Keyboard.addListener('keyboardDidShow', () => {
          document.body.classList.add('keyboard-open');
        });
        const hideL = await Keyboard.addListener('keyboardWillHide', () => {
          document.body.classList.remove('keyboard-open');
        });
        const didHideL = await Keyboard.addListener('keyboardDidHide', () => {
          document.body.classList.remove('keyboard-open');
        });
        this.keyboardListeners.push(showL, didShowL, hideL, didHideL);
      } catch {
        // Fallback por viewport abajo
      }
    }

    if (typeof window !== 'undefined' && window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        const currentH = window.visualViewport?.height ?? window.innerHeight;
        if (this.initialViewportHeight > 0 && currentH < this.initialViewportHeight * 0.78) {
          document.body.classList.add('keyboard-open');
        } else if (this.initialViewportHeight > 0 && currentH >= this.initialViewportHeight * 0.9) {
          document.body.classList.remove('keyboard-open');
        }
      });
    }
  }

  /** En segundo plano se anota la hora; al volver se pide biometría solo tras 3 minutos. */
  private async registrarListenerEstadoApp(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      this.appStateListener = await App.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          this.biometricService.noteEnteredBackground();
        } else {
          this.biometricService.noteReturnedToForeground();
          this.redirigirABiometricaSiCorresponde();
          const path = (this.currentRoute || this.router.url || '').split('?')[0];
          if (this.authService.isLoggedIn() && !this.esRutaExentaUbicacion(path)) {
            void this.reintentarUbicacion();
          }
        }
      });
    } catch (e) {
      console.warn('App state listener no disponible:', e);
    }
  }

  private redirigirABiometricaSiCorresponde(): void {
    if (!this.biometricService.mustShowBiometricGate()) return;
    const path = (this.router.url || '').split('?')[0];
    if (this.rutaExentaBiometrica(path)) return;
    this.router.navigate(['/biometric-unlock'], {
      queryParams: { returnUrl: this.router.url },
      replaceUrl: true,
    });
  }

  private rutaExentaBiometrica(path: string): boolean {
    const p = path || '';
    if (p === '' || p === '/') return true;
    if (p.startsWith('/login')) return true;
    if (p.startsWith('/registro')) return true;
    if (p.startsWith('/tabs/comprobar-participacion')) return true;
    return false;
  }

  /** Deep links HTTPS partilot.es/comprobar-participaciones?ref=... */
  private async registrarDeepLinks(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    try {
      this.appUrlOpenListener = await App.addListener('appUrlOpen', ({ url }) => {
        this.manejarDeepLink(url);
      });
    } catch (e) {
      console.warn('Deep link listener no disponible:', e);
    }
  }

  private manejarDeepLink(url: string): void {
    if (!esUrlComprobacionParticipacion(url)) return;

    const queryParams = queryParamsDesdeDeepLink(url);
    if (!queryParams) return;

    const path = (this.router.url || '').split('?')[0];
    if (path.startsWith('/registro')) {
      return;
    }

    // Siempre navegar a comprobar con el ref (también si ya estás en esa pantalla).
    if (this.authService.isLoggedIn()) {
      this.router.navigate(['/tabs/comprobar-participacion'], {
        queryParams,
        replaceUrl: true,
      });
      return;
    }

    this.router.navigate(['/registro'], { replaceUrl: true });
  }

  /**
   * Configura la barra de estado del dispositivo para que no se monte sobre el header.
   * Solo se ejecuta en app nativa (Capacitor).
   */
  private async inicializarStatusBar(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setStyle({ style: Style.Light });
      await StatusBar.setBackgroundColor({ color: '#f5f5f5' });
    } catch (e) {
      console.warn('StatusBar no disponible:', e);
    }
  }

  actualizarUsuario() {
    const user = this.authService.getUser();
    if (user) {
      this.userName = this.obtenerNombreCompleto(user);
      this.userEmail = user.email || '';
      this.userImage = this.getUserImageUrl(user.image);
    } else {
      this.userImage = null;
    }
  }

  /** Nombre para el menú: nombre + primer apellido; si solo viene el prefijo del email autogenerado, muestra 'Usuario'. */
  private obtenerNombreCompleto(user: { name?: string; last_name?: string; last_name2?: string; nombre?: string; apellido?: string; email?: string }): string {
    const nombre = (user.name || user.nombre || '').trim();
    const primerApellido = (user.last_name || user.apellido || '').trim();
    if (primerApellido) {
      return `${nombre} ${primerApellido}`.trim();
    }
    const emailPrefix = (user.email || '').split('@')[0].trim().toLowerCase();
    if (!nombre || (emailPrefix && nombre.toLowerCase() === emailPrefix)) {
      return 'Usuario';
    }
    return nombre;
  }

  /** URL de la imagen del usuario (desde API). Las imágenes de usuario se sirven desde storage. */
  getUserImageUrl(imagePath: string | null | undefined): string | null {
    if (!imagePath) return null;
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) return imagePath;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    const path = imagePath.startsWith('/') ? imagePath.slice(1) : imagePath;
    return `${base}/storage/${path.replace(/^storage\/?/, '')}`;
  }

  onUserImageError() {
    this.userImage = null;
  }

  logout(event: Event) {
    event.preventDefault();
    event.stopPropagation();
    this.menuController.close('main-menu');
    this.authService.logout().subscribe(() => { });
  }

  detectarRol() {
    const rolGuardado = localStorage.getItem('rolActual');
    const esVendedorStr = localStorage.getItem('esVendedor');

    if (rolGuardado) {
      this.rolActual = rolGuardado as 'usuario' | 'vendedor' | 'gestor';
    } else if (esVendedorStr === 'true') {
      this.rolActual = 'vendedor';
    } else {
      // Detectar desde la ruta
      if (this.currentRoute.includes('/gestor-tab') || this.currentRoute.includes('/gestor-home') || this.currentRoute.includes('/gestor-vendedores') || this.currentRoute.includes('/gestor-asignacion') || this.currentRoute.includes('/gestor-devolucion') || this.currentRoute.includes('/gestor-pago')) {
        this.rolActual = 'gestor';
        localStorage.setItem('rolActual', 'gestor');
        localStorage.setItem('esVendedor', 'false');
      } else if (this.currentRoute.includes('/vendedor-tab') || this.currentRoute.includes('/venta') || this.currentRoute.includes('/venta-qr') || this.currentRoute.includes('/venta-manual')) {
        this.rolActual = 'vendedor';
        localStorage.setItem('rolActual', 'vendedor');
        localStorage.setItem('esVendedor', 'true');
      } else {
        this.rolActual = 'usuario';
      }
    }
  }

  esVendedor(): boolean {
    return this.rolActual === 'vendedor';
  }

  esGestor(): boolean {
    return this.rolActual === 'gestor';
  }

  cerrarMenu() {
    this.menuController.close('main-menu');
  }

  /** Contador para el badge del menú lateral (notificaciones no leídas). */
  get notificacionesNoLeidas(): number {
    const server = localStorage.getItem('notificaciones_unread_server');
    if (server !== null && server !== '') {
      const n = parseInt(server, 10);
      if (!Number.isNaN(n)) {
        return n;
      }
    }
    try {
      const arr = JSON.parse(localStorage.getItem('notificaciones') || '[]') as { leida?: boolean }[];
      return Array.isArray(arr) ? arr.filter((x) => !x.leida).length : 0;
    } catch {
      return 0;
    }
  }
}
