import { Location } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertController, MenuController, ToastController } from '@ionic/angular';
import { Subject, finalize } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService } from '../core/services/auth.service';
import { RoleSwitchService } from '../core/services/role-switch.service';
import { PushNotificationsService } from '../core/services/push-notifications.service';
import {
  ApiNotificationRow,
  InAppNotificationsService,
} from '../core/services/in-app-notifications.service';
import {
  normalizeNotificationTipoForUi,
  notificationKindLabel,
} from '../core/constants/notification-kind.labels';
import { toVisibleCopy } from '../core/utils/visible-copy';

export type RolNotificacion = 'usuario' | 'vendedor' | 'gestor';

export interface AppNotificacion {
  id: number;
  tipo: string;
  titulo: string;
  mensaje: string;
  fecha: string | Date;
  leida: boolean;
  detalle?: string;
  rolContext: RolNotificacion;
  entidadNombre?: string;
  invitadorTexto?: string;
  entity_image?: string | null;
  roleInvitationKey?: string | null;
  assignmentState?: string | null;
  actionable?: boolean;
  proposalId?: number | null;
}

@Component({
  selector: 'app-notificaciones',
  templateUrl: './notificaciones.page.html',
  styleUrls: ['./notificaciones.page.scss'],
  standalone: false,
})
export class NotificacionesPage implements OnInit, OnDestroy {

  notificaciones: AppNotificacion[] = [];
  notificacionesFiltradas: AppNotificacion[] = [];
  rolActual: RolNotificacion = 'usuario';
  notificacionesNoLeidas = 0;

  cargandoLista = false;
  errorCarga = '';

  modalAbierto = false;
  notificacionModal: AppNotificacion | null = null;
  private readonly destroy$ = new Subject<void>();

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private location: Location,
    private menuCtrl: MenuController,
    private alertController: AlertController,
    private toastController: ToastController,
    public authService: AuthService,
    private inAppNotifications: InAppNotificationsService,
    private roleSwitchService: RoleSwitchService,
    private pushNotificationsService: PushNotificationsService
  ) {}

  abrirMenu(): void {
    void this.menuCtrl.open('main-menu');
  }

  volver(): void {
    if (window.history.length > 1) {
      this.location.back();
      return;
    }
    void this.router.navigateByUrl(this.getDefaultBackHref());
  }

  getImageUrl(imagePath: string | null | undefined): string {
    if (!imagePath) return '';
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) return imagePath;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    const normalized = (imagePath || '').replace(/^storage\/?/, '');
    return `${base}/storage/${normalized}`;
  }

  ngOnInit(): void {
    this.detectarRol();
    this.pushNotificationsService.foregroundNotification$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.cargarNotificaciones();
      });
    this.route.queryParams.subscribe((params) => {
      const invitationKey = typeof params['invitation'] === 'string' ? params['invitation'] : '';
      if (invitationKey) {
        void this.router.navigate(['/tabs/notificaciones'], { replaceUrl: true, queryParams: {} });
        void this.abrirDesdeInvitacion(invitationKey);
        return;
      }
      const modalId = params['modalId'];
      if (modalId) {
        const id = Number(modalId);
        void this.router.navigate(['/tabs/notificaciones'], { replaceUrl: true, queryParams: {} });
        if (!Number.isNaN(id)) {
          this.abrirModalDesdePush(id);
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  ionViewWillEnter(): void {
    this.detectarRol();
    this.cargarNotificaciones();
  }

  detectarRol(): void {
    const rolGuardado = localStorage.getItem('rolActual');
    const esVendedorStr = localStorage.getItem('esVendedor');
    const tieneSeller = this.authService.isSeller();

    if (rolGuardado) {
      this.rolActual = rolGuardado as RolNotificacion;
      if (this.rolActual === 'vendedor' && !tieneSeller) {
        this.rolActual = 'usuario';
      }
    } else if (esVendedorStr === 'true' && tieneSeller) {
      this.rolActual = 'vendedor';
    } else {
      this.rolActual = 'usuario';
    }
  }

  cambiarRol(rol: RolNotificacion): void {
    const tieneSeller = this.authService.isSeller();
    if (rol === 'vendedor' && !tieneSeller) {
      return;
    }
    if (rol === 'gestor' && !this.authService.canViewGestor()) {
      return;
    }

    void this.roleSwitchService.confirmRoleChange(rol, this.rolActual, () => {
      this.rolActual = rol;
      localStorage.setItem('rolActual', rol);
      if (rol === 'vendedor') {
        localStorage.setItem('esVendedor', 'true');
      } else if (rol === 'usuario') {
        localStorage.setItem('esVendedor', tieneSeller ? 'true' : 'false');
      } else if (rol === 'gestor') {
        localStorage.setItem('esVendedor', 'false');
      }

      this.aplicarFiltro();
      void this.router.navigate(['/tabs/notificaciones'], { replaceUrl: true });
    });
  }

  getDefaultBackHref(): string {
    return this.authService.getHomeTabHref();
  }

  etiquetaRol(rol: RolNotificacion): string {
    if (rol === 'vendedor') {
      return 'Colaborador';
    }
    if (rol === 'gestor') {
      return 'Gestor';
    }
    return 'Usuario';
  }

  /** Etiqueta legible del kind (`tipo` API). */
  etiquetaTipo(tipo: string): string {
    return notificationKindLabel(tipo);
  }

  esInvitacionVendedor(n: AppNotificacion | null): boolean {
    return (
      !!n &&
      n.tipo === 'invitacion_vendedor' &&
      (n.actionable === true ||
        n.assignmentState === 'pending' ||
        n.assignmentState === 'sent' ||
        Boolean(n.roleInvitationKey))
    );
  }

  esInvitacionGestor(n: AppNotificacion | null): boolean {
    return (
      !!n &&
      n.tipo === 'manager_invitation' &&
      (n.actionable === true ||
        n.assignmentState === 'pending' ||
        n.assignmentState === 'sent' ||
        Boolean(n.roleInvitationKey))
    );
  }

  esInvitacionRol(n: AppNotificacion | null): boolean {
    return this.esInvitacionVendedor(n) || this.esInvitacionGestor(n);
  }

  puedeGestionarTipo(tipo: string): boolean {
    const u = normalizeNotificationTipoForUi(tipo);
    return ['cobro', 'ganador', 'sorteo', 'regalo', 'asignacion_participaciones'].includes(u);
  }

  private mapApi(n: ApiNotificationRow): AppNotificacion {
    return {
      id: n.id,
      tipo: n.tipo,
      titulo: toVisibleCopy(n.titulo || notificationKindLabel(n.tipo)),
      mensaje: toVisibleCopy(n.mensaje || ''),
      fecha: n.fecha,
      leida: n.leida,
      detalle: n.detalle ?? undefined,
      rolContext: (n.rolContext || 'usuario') as RolNotificacion,
      entidadNombre: n.entidadNombre ?? undefined,
      invitadorTexto: n.invitadorTexto ?? undefined,
      entity_image: n.entity_image,
      roleInvitationKey: n.roleInvitationKey ?? null,
      assignmentState: n.assignmentState ?? null,
      actionable: n.actionable === true,
      proposalId: n.proposalId ?? null,
    };
  }

  esAsignacionPendiente(n: AppNotificacion | null): boolean {
    return (
      !!n &&
      normalizeNotificationTipoForUi(n.tipo) === 'asignacion_participaciones' &&
      n.assignmentState === 'pending' &&
      !!n.proposalId
    );
  }

  /** Pendientes de recibo físico, en cualquier rol (no solo el filtro actual). */
  pendientesAsignacion(): AppNotificacion[] {
    return this.notificaciones.filter((n) => this.esAsignacionPendiente(n));
  }

  irPrimeraAsignacionPendiente(): void {
    const first = this.pendientesAsignacion()[0];
    if (!first) {
      return;
    }
    if (this.rolActual !== 'vendedor' && this.authService.canSeller()) {
      this.activarRolVendedorSilencioso();
    }
    this.abrirDetalle(first);
  }

  /** Si hay recibos pendientes, fuerza vista Vendedor para que no queden ocultas en Usuario. */
  private asegurarVistaParaAsignacionesPendientes(): void {
    if (this.pendientesAsignacion().length === 0) {
      return;
    }
    if (this.rolActual === 'vendedor' || !this.authService.canSeller()) {
      return;
    }
    this.activarRolVendedorSilencioso();
  }

  private activarRolVendedorSilencioso(): void {
    this.rolActual = 'vendedor';
    localStorage.setItem('rolActual', 'vendedor');
    localStorage.setItem('esVendedor', 'true');
    this.aplicarFiltro();
  }

  cargarNotificaciones(): void {
    this.errorCarga = '';
    this.cargandoLista = true;
    this.inAppNotifications
      .list()
      .pipe(finalize(() => (this.cargandoLista = false)))
      .subscribe({
        next: (res) => {
          if (res.success && Array.isArray(res.notifications)) {
            this.notificaciones = res.notifications.map((n) => this.mapApi(n));
            this.calcularNoLeidas();
            this.aplicarFiltro();
            this.asegurarVistaParaAsignacionesPendientes();
            this.syncBadgeMenuFromUnread();
          } else {
            this.notificaciones = [];
            this.notificacionesFiltradas = [];
          }
        },
        error: () => {
          this.errorCarga = 'No se pudieron cargar las notificaciones.';
          this.notificaciones = [];
          this.notificacionesFiltradas = [];
        },
      });
  }

  /** Sincroniza contador del menú lateral (localStorage) con el servidor. */
  private syncBadgeMenuFromUnread(): void {
    this.inAppNotifications.unreadCount().subscribe({
      next: (r) => {
        if (r.success && typeof r.count === 'number') {
          this.notificacionesNoLeidas = r.count;
          try {
            localStorage.setItem('notificaciones_unread_server', String(r.count));
          } catch {
            /* ignore */
          }
        }
      },
      error: () => {
        this.calcularNoLeidas();
      },
    });
  }

  calcularNoLeidas(): void {
    this.notificacionesNoLeidas = this.notificaciones.filter((n) => !n.leida).length;
  }

  aplicarFiltro(): void {
    this.notificacionesFiltradas = this.notificaciones
      .filter((n) => n.rolContext === this.rolActual)
      .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  }

  marcarLeida(n: AppNotificacion): void {
    if (n.leida) {
      return;
    }
    this.inAppNotifications.markRead(n.id).subscribe({
      next: () => {
        n.leida = true;
        const ix = this.notificaciones.findIndex((x) => x.id === n.id);
        if (ix !== -1) {
          this.notificaciones[ix] = n;
        }
        this.calcularNoLeidas();
        this.aplicarFiltro();
        this.syncBadgeMenuFromUnread();
      },
      error: () => {},
    });
  }

  /** Lista → pantalla detalle (captura 4). */
  abrirDetalle(notificacion: AppNotificacion): void {
    this.marcarLeida(notificacion);
    void this.router.navigate(['/tabs/notificacion-detalle'], {
      queryParams: { id: notificacion.id },
    });
  }

  private abrirModalDesdePush(id: number): void {
    this.inAppNotifications.getOne(id).subscribe({
      next: (res) => {
        if (res.success && res.notification) {
          const n = this.mapApi(res.notification);
          if (!n.titulo && !n.mensaje) {
            return;
          }
          this.notificacionModal = n;
          this.modalAbierto = true;
          if (!n.leida) {
            this.marcarLeida(n);
          }
        }
      },
      error: () => {},
    });
  }

  private abrirDesdeInvitacion(key: string): void {
    const tryOpen = async () => {
      const target =
        this.notificaciones.find((n) => n.roleInvitationKey === key && this.esInvitacionRol(n)) ??
        this.notificaciones.find((n) => n.roleInvitationKey === key);

      if (target && this.esInvitacionRol(target)) {
        this.notificacionModal = target;
        this.modalAbierto = true;
        this.marcarLeida(target);
        return;
      }

      if (target) {
        this.abrirDetalle(target);
        return;
      }

      const toast = await this.toastController.create({
        message: 'Invitación no disponible o ya procesada.',
        duration: 2500,
        position: 'bottom',
      });
      await toast.present();
    };

    if (this.notificaciones.length > 0) {
      void tryOpen();
      return;
    }

    this.inAppNotifications.list().subscribe({
      next: (res) => {
        if (res.success && Array.isArray(res.notifications)) {
          this.notificaciones = res.notifications.map((n) => this.mapApi(n));
          this.calcularNoLeidas();
          this.aplicarFiltro();
        }
        void tryOpen();
      },
      error: () => {
        void tryOpen();
      },
    });
  }

  cerrarModal(): void {
    this.modalAbierto = false;
    this.notificacionModal = null;
  }

  async aceptarInvitacionVendedor(): Promise<void> {
    const key = this.notificacionModal?.roleInvitationKey;
    this.cerrarModal();
    if (key) {
      void this.router.navigate(['/aceptacion-rol'], { queryParams: { key } });
      return;
    }
    void this.router.navigate(['/aceptacion-rol']);
  }

  async rechazarInvitacionVendedor(): Promise<void> {
    const key = this.notificacionModal?.roleInvitationKey;
    this.cerrarModal();
    if (key) {
      void this.router.navigate(['/aceptacion-rol'], { queryParams: { key } });
      return;
    }
    void this.router.navigate(['/aceptacion-rol']);
  }

  irCondicionesVendedor(): void {
    const key = this.notificacionModal?.roleInvitationKey;
    void this.router.navigate(['/aceptacion-rol'], key ? { queryParams: { key } } : {});
  }

  accionGestionar(n: AppNotificacion): void {
    this.cerrarModal();
    this.navigateByTipo(n);
  }

  private navigateByTipo(n: AppNotificacion): void {
    switch (normalizeNotificationTipoForUi(n.tipo)) {
      case 'cobro':
        void this.router.navigate(['/tabs/cobrar-gestionar']);
        break;
      case 'ganador':
      case 'sorteo':
        void this.router.navigate(['/tabs/tab4']);
        break;
      case 'regalo':
        void this.router.navigate(['/tabs/tab1']);
        break;
      case 'asignacion_participaciones':
        if (this.esAsignacionPendiente(n)) {
          void this.router.navigate(['/notificacion-detalle'], { queryParams: { id: n.id } });
        } else {
          void this.router.navigate(['/tabs/vendedor-tab4']);
        }
        break;
      default:
        break;
    }
  }

  async marcarTodasComoLeidas(): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Confirmar',
      message: '¿Marcar como leídas todas las notificaciones visibles en el servidor?',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Marcar',
          handler: () => {
            this.inAppNotifications.markAllRead().subscribe({
              next: () => {
                this.cargarNotificaciones();
              },
              error: () => {},
            });
          },
        },
      ],
    });
    await alert.present();
  }

  noLeidasEnVista(): number {
    return this.notificacionesFiltradas.filter((n) => !n.leida).length;
  }

  /** Badge de la campana en esta pantalla: no leídas del rol actual (el contador global engañaba). */
  badgeVisible(): number {
    const enVista = this.noLeidasEnVista();
    if (enVista > 0) {
      return enVista;
    }
    // Si esta vista está vacía pero hay no leídas en otros roles, sigue avisando.
    return this.noLeidasEnOtrosRoles();
  }

  noLeidasEnOtrosRoles(): number {
    return this.notificaciones.filter((n) => !n.leida && n.rolContext !== this.rolActual).length;
  }

  notificacionesEnOtrosRoles(): number {
    return this.notificaciones.filter((n) => n.rolContext !== this.rolActual).length;
  }

  rolesConNoLeidas(): RolNotificacion[] {
    const set = new Set<RolNotificacion>();
    for (const n of this.notificaciones) {
      if (!n.leida && n.rolContext !== this.rolActual) {
        set.add(n.rolContext);
      }
    }
    return Array.from(set);
  }

  rolesConNotificaciones(): RolNotificacion[] {
    const set = new Set<RolNotificacion>();
    for (const n of this.notificaciones) {
      if (n.rolContext !== this.rolActual) {
        set.add(n.rolContext);
      }
    }
    return Array.from(set);
  }
}
