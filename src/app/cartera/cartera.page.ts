import { Component, OnInit, OnDestroy } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { Router } from '@angular/router';
import { CarteraService } from '../core/services/cartera.service';
import { AuthService } from '../core/services/auth.service';
import { RoleSwitchService } from '../core/services/role-switch.service';
import { AlertModalService } from '../core/services/alert-modal.service';
import { AppWarmupService } from '../core/services/app-warmup.service';
import { environment } from '../../environments/environment';
import { EMPTY, Subject, Subscription } from 'rxjs';
import { catchError, switchMap, takeUntil } from 'rxjs/operators';
import {
  defaultListQuery,
  ParticipationListMeta,
  ParticipationListQuery,
  toIsoDate,
} from '../core/models/list-pagination.model';
import { refreshWithLoadingWatch } from '../core/utils/ion-refresher.util';

@Component({
  selector: 'app-cartera',
  templateUrl: './cartera.page.html',
  styleUrls: ['./cartera.page.scss'],
  standalone: false,
})
export class CarteraPage implements OnInit, OnDestroy {

  participaciones: any[] = [];
  rolActual: 'usuario' | 'vendedor' | 'gestor' = 'usuario';
  participacionExpandidaId: number | null = null;
  desgloseVisibleId: number | null = null;
  loading = false;
  participacionParaRegalar: any = null;
  emailDestinatario = '';
  mensajeRegalo = '';
  mostrarModalExito = false;
  mensajeExitoRegalo = '';
  entidadRegaloExito = '';
  emailRegaladoA = '';
  premioEnGestionModal: { entidad: string; premio: string; esBloqueo: boolean; mensaje?: string } | null = null;
  mostrarModalCodigoVinculacion = false;
  codigoVinculacion = '';
  vinculandoCodigo = false;
  listQuery: ParticipationListQuery = this.buildWalletListQuery();
  listMeta: ParticipationListMeta | null = null;
  loadingMore = false;
  errorCarga: string | null = null;
  ultimaActualizacionLabel: string | null = null;
  private participacionesChangedSubscription?: Subscription;
  private readonly loadTrigger$ = new Subject<void>();
  private readonly destroy$ = new Subject<void>();

  private buildWalletListQuery(): ParticipationListQuery {
    const base = defaultListQuery(false);
    const from = new Date();
    from.setMonth(from.getMonth() - 12);
    return {
      ...base,
      date_from: toIsoDate(from),
    };
  }

  constructor(
    private router: Router,
    private carteraService: CarteraService,
    public authService: AuthService,
    private alertModal: AlertModalService,
    private alertController: AlertController,
    private roleSwitchService: RoleSwitchService,
    private appWarmup: AppWarmupService
  ) { }

  ngOnInit() {
    this.detectarRol();

    this.loadTrigger$
      .pipe(
        switchMap(() =>
          this.carteraService.getParticipations(this.listQuery).pipe(
            catchError(() => {
              this.loading = false;
              const cached = this.authService.getUserCache<any[]>('cartera_u');
              if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
                this.participaciones = cached.items;
                this.ultimaActualizacionLabel = this.formatUpdateTime(cached.updatedAt);
                this.errorCarga = `No hemos podido actualizar tu cartera. Mostramos tus últimos datos (${this.ultimaActualizacionLabel}).`;
              } else if (this.participaciones.length === 0) {
                this.listMeta = null;
                this.errorCarga = 'No hemos podido cargar tu cartera. Comprueba tu conexión e inténtalo de nuevo.';
              }
              return EMPTY;
            })
          )
        ),
        takeUntil(this.destroy$)
      )
      .subscribe((res) => {
        this.loading = false;
        this.errorCarga = null;
        this.ultimaActualizacionLabel = null;
        this.participaciones = (res.participations || []).map((p: any) => ({ ...p, estado: p.estado || 'activa' }));
        this.listMeta = res.meta ?? null;
        this.authService.setUserCache('cartera_u', this.participaciones);
      });

    // Suscribirse a cambios en las participaciones
    this.participacionesChangedSubscription = this.carteraService
      .getParticipacionesChanged()
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.loadParticipaciones(true);
      });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.participacionesChangedSubscription) {
      this.participacionesChangedSubscription.unsubscribe();
    }
  }

  ionViewWillEnter() {
    this.detectarRol();
    this.loadParticipaciones();
    this.checkPendingGiftsAlert();
  }

  handleRefresh(event: CustomEvent): void {
    refreshWithLoadingWatch(event, () => this.loading, () => this.loadParticipaciones(true));
  }

  detectarRol() {
    const rolGuardado = localStorage.getItem('rolActual');
    const esVendedorStr = localStorage.getItem('esVendedor');
    const tieneSeller = this.authService.isSeller();
    
    if (rolGuardado) {
      this.rolActual = rolGuardado as 'usuario' | 'vendedor' | 'gestor';
      // Si elige vendedor pero no tiene seller, forzar a usuario
      if (this.rolActual === 'vendedor' && !tieneSeller) {
        this.rolActual = 'usuario';
      }
    } else if (esVendedorStr === 'true' && tieneSeller) {
      this.rolActual = 'vendedor';
    } else {
      this.rolActual = 'usuario';
    }
  }

  cambiarRol(rol: 'usuario' | 'vendedor' | 'gestor') {
    const tieneSeller = this.authService.isSeller();
    if (rol === 'vendedor' && !tieneSeller) {
      return;
    }

    void this.roleSwitchService.confirmRoleChange(rol, this.rolActual, () => {
      this.rolActual = rol;
      localStorage.setItem('rolActual', rol);
      if (rol === 'vendedor') {
        localStorage.setItem('esVendedor', 'true');
        this.router.navigate(['/tabs/vendedor-tab3']);
      } else if (rol === 'usuario') {
        localStorage.setItem('esVendedor', tieneSeller ? 'true' : 'false');
        this.router.navigate(['/tabs/tab3']);
      } else if (rol === 'gestor') {
        localStorage.setItem('esVendedor', 'false');
        this.router.navigate(['/tabs/gestor-tab3']);
      }
    });
  }

  loadParticipaciones(forceFull = false) {
    // Solo cargar participaciones si está logueado y está en modo usuario (no en modo vendedor)
    if (!this.authService.isLoggedIn() || this.rolActual === 'vendedor') {
      this.participaciones = [];
      this.listMeta = null;
      this.errorCarga = null;
      return;
    }

    const warmup = this.appWarmup.getCachedParticipations();
    if (this.participaciones.length === 0) {
      if (warmup && warmup.length > 0) {
        this.participaciones = warmup.map((p: any) => ({ ...p, estado: p.estado || 'activa' }));
        this.ultimaActualizacionLabel = 'reciente';
      } else {
        const cached = this.authService.getUserCache<any[]>('cartera_u');
        if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
          this.participaciones = cached.items;
          this.ultimaActualizacionLabel = this.formatUpdateTime(cached.updatedAt);
        }
      }
    }

    if (!forceFull && warmup) {
      this.loading = false;
      this.errorCarga = null;
      void this.appWarmup.syncSection('wallet').then((res) => {
        if (res.changed && Array.isArray(res.data)) {
          this.participaciones = res.data.map((p: any) => ({ ...p, estado: p.estado || 'activa' }));
          this.ultimaActualizacionLabel = 'ahora';
        }
      });
      return;
    }

    this.loading = this.participaciones.length === 0;
    this.errorCarga = null;
    this.listQuery = { ...this.listQuery, page: 1 };
    this.loadTrigger$.next();
  }

  private formatUpdateTime(iso?: string): string {
    if (!iso) return 'reciente';
    try {
      return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return 'reciente';
    }
  }

  get hasMorePages(): boolean {
    return !!this.listMeta && this.listMeta.page < this.listMeta.last_page;
  }

  cargarMasParticipaciones(): void {
    if (!this.hasMorePages || this.loadingMore || this.loading) return;
    const nextPage = (this.listMeta?.page || 1) + 1;
    this.loadingMore = true;
    this.carteraService.getParticipations({ ...this.listQuery, page: nextPage }).subscribe({
      next: (res) => {
        this.loadingMore = false;
        const nuevas = (res.participations || []).map((p: any) => ({ ...p, estado: p.estado || 'activa' }));
        const existentes = new Set(this.participaciones.map((item: any) => item.id));
        const unicas = nuevas.filter((item: any) => !existentes.has(item.id));
        this.participaciones = [...this.participaciones, ...unicas];
        this.listMeta = res.meta ?? this.listMeta;
        this.listQuery = { ...this.listQuery, page: nextPage };
      },
      error: () => {
        this.loadingMore = false;
      },
    });
  }

  onPanelScroll(event: Event): void {
    if (!this.hasMorePages || this.loadingMore || this.loading) return;
    const el = event.target as HTMLElement | null;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      this.cargarMasParticipaciones();
    }
  }

  onListFiltersApply(): void {
    this.listQuery = {
      ...this.listQuery,
      page: 1,
      per_page: Number(this.listQuery.per_page) || 20,
      include_expired: !!this.listQuery.include_expired,
    };
    this.loadParticipaciones();
  }

  onListPageChange(page: number): void {
    this.listQuery = { ...this.listQuery, page };
    this.loadParticipaciones();
  }

  get participacionesCartera(): any[] {
    return this.participaciones.filter(p => !p.is_storage);
  }

  get participacionesAlmacen(): any[] {
    return this.participaciones.filter(p => p.is_storage);
  }

  esAlmacen(participacion: any): boolean {
    return !!participacion?.is_storage;
  }

  /** Cobro presencial solo en almacén (papel sin digitalizar); no en cartera digitalizada. */
  muestraCobroPresencial(participacion: any): boolean {
    if (!participacion?.presencial_contact?.formatted || !(participacion.premio > 0)) {
      return false;
    }
    if (participacion.is_storage) {
      return true;
    }
    return !participacion.requires_online_collection
      && !participacion.is_digital
      && participacion.wallet_mode !== 'digital';
  }

  getImageUrl(path: string | null | undefined): string {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    const normalized = path.replace(/^storage\/?/, '');
    return `${base}/uploads/${normalized}`;
  }

  agregarParticipacion() {
    this.router.navigate(['/tabs/digitalizar-participacion']);
  }

  abrirModalCodigoVinculacion() {
    this.codigoVinculacion = '';
    this.mostrarModalCodigoVinculacion = true;
  }

  cerrarModalCodigoVinculacion() {
    this.mostrarModalCodigoVinculacion = false;
    this.codigoVinculacion = '';
  }

  vincularPorCodigo() {
    const code = this.codigoVinculacion.trim();
    if (!code || this.vinculandoCodigo) {
      return;
    }
    this.vinculandoCodigo = true;
    this.carteraService.claimPendingDigitalByCode(code).subscribe({
      next: async (res) => {
        this.vinculandoCodigo = false;
        if (res.success) {
          this.cerrarModalCodigoVinculacion();
          this.carteraService.notifyParticipacionesChanged();
          this.loadParticipaciones();
          const detalle = res.entity ? ` (${res.entity})` : '';
          await this.alertModal.show(
            'Participaciones vinculadas',
            res.message || `Se han añadido ${res.quantity ?? ''} participación(es) a tu cartera${detalle}.`
          );
        } else {
          await this.alertModal.show('Error', res.message || 'No se pudo vincular el código.');
        }
      },
      error: async (err) => {
        this.vinculandoCodigo = false;
        const msg = err?.error?.message || 'Código no válido o ya utilizado.';
        await this.alertModal.show('Error', msg);
      },
    });
  }

  irACobrarGestionar() {
    this.router.navigate(['/tabs/cobrar-gestionar']);
  }

  toggleDetalle(participacion: any) {
    const id = participacion.id;
    if (this.participacionExpandidaId === id) {
      this.participacionExpandidaId = null;
      this.desgloseVisibleId = null;
    } else {
      this.participacionExpandidaId = id;
      this.desgloseVisibleId = null;
    }
  }

  estaExpandida(participacion: any): boolean {
    return this.participacionExpandidaId === participacion.id;
  }

  tieneDesglosePremio(participacion: any): boolean {
    return Array.isArray(participacion?.premio_desglose) && participacion.premio_desglose.length > 0;
  }

  mostrarDesglosePremio(participacion: any, event: Event): void {
    event.stopPropagation();
    if (!this.tieneDesglosePremio(participacion)) {
      return;
    }
    this.desgloseVisibleId = this.desgloseVisibleId === participacion.id ? null : participacion.id;
  }

  mostrarInfoEstadoCobro(participacion: any, event: Event): void {
    event.stopPropagation();
    const entidad = participacion?.entidad || 'la entidad';
    const premio = Number(participacion?.premio ?? 0).toFixed(2).replace('.', ',');

    this.premioEnGestionModal = {
      entidad,
      premio,
      esBloqueo: participacion?.block_reason !== 'funds_pending',
      mensaje: participacion?.user_message,
    };
  }

  cerrarModalEnGestion(): void {
    this.premioEnGestionModal = null;
  }

  getEstadoTexto(estado: string): string {
    const map: { [key: string]: string } = {
      cobrada: 'Pagada',
      donada: 'Donada',
      caducada: 'Caducada',
      regalada: 'Regalada',
      pendiente_regalo: 'Regalo pendiente',
      recibida: 'Recibida',
      activa: ''
    };
    return map[estado] || '';
  }

  esAtenuada(participacion: any): boolean {
    const e = participacion?.estado || 'activa';
    return e === 'regalada' || e === 'pendiente_regalo';
  }

  puedeAceptarRegalo(participacion: any): boolean {
    return participacion?.estado === 'pendiente_regalo' && !!participacion?.gift_id;
  }

  formatGiftDate(iso?: string): string {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('es-ES');
    } catch {
      return '—';
    }
  }

  async checkPendingGiftsAlert() {
    if (!this.authService.isLoggedIn() || this.rolActual === 'vendedor') return;
    this.carteraService.getPendingGifts().subscribe({
      next: async (res) => {
        if (!res.success || !res.count) return;
        const first = res.gifts?.[0];
        const from = first?.from_name || first?.from_email || 'Alguien';
        await this.alertModal.show(
          'Participación regalada',
          `${from} te ha regalado una participación. Revísala en tu cartera y acéptala si quieres recibirla.`
        );
      }
    });
  }

  async aceptarRegalo(participacion: any, event?: Event) {
    event?.stopPropagation();
    if (!participacion?.gift_id) return;
    const ok = await this.confirmDialog(
      'Aceptar regalo',
      'Al aceptar, la participación pasará a tu cartera de forma definitiva y no podrá reclamarse.'
    );
    if (!ok) return;
    this.carteraService.acceptGift(participacion.gift_id).subscribe({
      next: async (res) => {
        this.carteraService.notifyParticipacionesChanged();
        this.loadParticipaciones();
        await this.alertModal.show('Regalo aceptado', res.message || 'La participación ya es tuya.');
      },
      error: async (err) => {
        await this.alertModal.show('Error', err?.error?.message || 'No se pudo aceptar el regalo.');
      }
    });
  }

  async rechazarRegalo(participacion: any, event?: Event) {
    event?.stopPropagation();
    if (!participacion?.gift_id) return;
    const ok = await this.confirmDialog(
      'Rechazar regalo',
      '¿Seguro? La participación volverá al usuario que te la envió.'
    );
    if (!ok) return;
    this.carteraService.rejectGift(participacion.gift_id).subscribe({
      next: async (res) => {
        this.carteraService.notifyParticipacionesChanged();
        this.loadParticipaciones();
        await this.alertModal.show('Regalo rechazado', res.message || 'Has rechazado el regalo.');
      },
      error: async (err) => {
        await this.alertModal.show('Error', err?.error?.message || 'No se pudo rechazar el regalo.');
      }
    });
  }

  puedeCancelarRegalo(participacion: any): boolean {
    return !!participacion?.gift_id
      && participacion.gift_status === 'pending'
      && !participacion.recibida_regalo
      && !participacion.received_from_email;
  }

  async cancelarRegalo(participacion: any, event?: Event) {
    event?.stopPropagation();
    if (!participacion?.gift_id) return;
    const ok = await this.confirmDialog(
      'Cancelar regalo',
      'El destinatario aún no lo ha aceptado. ¿Quieres anular el envío? La participación seguirá en tu cartera.'
    );
    if (!ok) return;
    this.carteraService.cancelGift(participacion.gift_id).subscribe({
      next: async (res) => {
        this.carteraService.notifyParticipacionesChanged();
        this.loadParticipaciones();
        await this.alertModal.show('Regalo cancelado', res.message || 'La participación sigue en tu cartera.');
      },
      error: async (err) => {
        await this.alertModal.show('Error', err?.error?.message || 'No se pudo cancelar el regalo.');
      }
    });
  }

  puedeRegalar(participacion: any): boolean {
    if (!participacion || participacion.is_storage) return false;
    if (participacion.can_gift === false || participacion.is_digital === false) return false;
    const e = participacion.estado || 'activa';
    if (e === 'cobrada' || e === 'donada' || e === 'caducada' || e === 'regalada' || e === 'pendiente_regalo') return false;
    if (participacion.received_from_email || participacion.gift_status === 'accepted') return false;
    return true;
  }

  abrirModalRegalo(participacion: any, event: Event) {
    event?.stopPropagation();
    this.participacionParaRegalar = participacion;
    this.emailDestinatario = '';
    this.mensajeRegalo = '';
  }

  cerrarModalRegalo() {
    this.participacionParaRegalar = null;
    this.emailDestinatario = '';
    this.mensajeRegalo = '';
  }

  isEmailRegaloValido(): boolean {
    const email = (this.emailDestinatario || '').trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  }

  async enviarRegalo() {
    if (!this.participacionParaRegalar || !this.isEmailRegaloValido()) return;
    const email = this.emailDestinatario.trim();
    const ok = await this.confirmDialog(
      'Confirmar regalo',
      `¿Enviar la participación a ${email}? Asegúrate de que el correo es correcto: no podrás deshacerlo.`
    );
    if (!ok) return;
    const entidad = this.participacionParaRegalar?.entidad || 'la entidad';
    this.carteraService.gift(this.participacionParaRegalar.id, email, this.mensajeRegalo).subscribe({
      next: (res: any) => {
        this.cerrarModalRegalo();
        this.entidadRegaloExito = entidad;
        this.emailRegaladoA = res.gifted_to_email || email;
        this.mensajeExitoRegalo = `La participación perteneciente a ${entidad} ha sido enviada correctamente a ${this.emailRegaladoA}.`;
        this.mostrarModalExito = true;
        this.loadParticipaciones();
      },
      error: async (err) => {
        const msg = err.error?.message || 'No se pudo enviar el regalo.';
        await this.alertModal.show('Error', msg);
      }
    });
  }

  cerrarModalExito() {
    this.mostrarModalExito = false;
    this.mensajeExitoRegalo = '';
    this.entidadRegaloExito = '';
    this.emailRegaladoA = '';
  }

  getDonadaBadgeLabel(participacion: any): string {
    const mod = participacion?.donation_modality;
    if (mod === 'codigo') return 'Código';
    if (mod === 'mixto') return 'Don/Cod';
    return 'Donada';
  }

  manejarErrorImagen(event: any) {
    if (event?.target) {
      event.target.style.display = 'none';
      const parent = event.target.closest('.participacion-image');
      if (parent) parent.classList.add('image-error');
    }
  }

  private async confirmDialog(header: string, message: string): Promise<boolean> {
    return new Promise(async (resolve) => {
      const alert = await this.alertController.create({
        header,
        message,
        buttons: [
          { text: 'Cancelar', role: 'cancel', handler: () => resolve(false) },
          { text: 'Aceptar', handler: () => resolve(true) },
        ],
      });
      await alert.present();
    });
  }
}
