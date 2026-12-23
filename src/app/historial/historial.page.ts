import { Component, OnInit, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { VentasService } from '../core/services/ventas.service';
import { EMPTY, Observable, Subject, Subscription } from 'rxjs';
import { catchError, switchMap, takeUntil } from 'rxjs/operators';
import { CarteraService } from '../core/services/cartera.service';
import { AuthService } from '../core/services/auth.service';
import { RoleSwitchService } from '../core/services/role-switch.service';
import { AppWarmupService } from '../core/services/app-warmup.service';
import { environment } from '../../environments/environment';
import { Capacitor } from '@capacitor/core';
import {
  defaultListQuery,
  ParticipationListMeta,
  ParticipationListQuery,
  toIsoDate,
} from '../core/models/list-pagination.model';
import { refreshWithLoadingWatch } from '../core/utils/ion-refresher.util';

@Component({
  selector: 'app-historial',
  templateUrl: './historial.page.html',
  styleUrls: ['./historial.page.scss'],
  standalone: false,
})
export class HistorialPage implements OnInit, OnDestroy {

  historial: any[] = [];
  private ventasChangedSub?: Subscription;
  private readonly loadTrigger$ = new Subject<void>();
  private readonly destroy$ = new Subject<void>();
  rolActual: 'usuario' | 'vendedor' | 'gestor' = 'usuario';
  loadingHistorial = false;
  loadingMore = false;
  errorHistorial: string | null = null;
  itemExpandido: string | number | null = null; // ID del item expandido (string para API: 'd-1', 'r-1')
  notifyAutoEnabled = false;
  buyerNotifyChannel: 'sms' | 'manual' = 'manual';
  enviandoNotificacion = false;
  listQuery: ParticipationListQuery = this.buildHistorialListQuery();
  listMeta: ParticipationListMeta | null = null;
  filtrosAbiertos = false;
  tipoFiltroActivo: string = 'todos';

  private buildHistorialListQuery(): ParticipationListQuery {
    const base = defaultListQuery(false);
    const from = new Date();
    from.setMonth(from.getMonth() - 12);
    return {
      ...base,
      per_page: 50,
      date_from: toIsoDate(from),
    };
  }

  constructor(
    private router: Router,
    private ventasService: VentasService,
    private carteraService: CarteraService,
    public authService: AuthService,
    private alertController: AlertController,
    private roleSwitchService: RoleSwitchService,
    private appWarmup: AppWarmupService
  ) { }

  ngOnInit() {
    this.detectarRol();

    this.loadTrigger$
      .pipe(
        switchMap(() => {
          if (this.rolActual === 'vendedor') {
            this.loadingHistorial = true;
            return this.ventasService.getHistorial(this.listQuery).pipe(
              catchError(() => {
                this.loadingHistorial = false;
                this.errorHistorial =
                  'No se pudo cargar el historial. Comprueba la conexión. El historial de entregas está en el servidor, no en este dispositivo.';
                this.historial = [];
                this.listMeta = null;
                return EMPTY;
              })
            );
          }

          if (this.rolActual === 'usuario') {
            if (this.historial.length === 0) {
              const warmup = this.appWarmup.getCachedHistorial();
              if (warmup && warmup.length > 0) {
                this.historial = warmup;
              }
            }
            this.loadingHistorial = this.historial.length === 0;
            return this.carteraService.getHistorial(this.listQuery).pipe(
              catchError(() => {
                this.loadingHistorial = false;
                this.errorHistorial = 'No se pudo cargar el historial. Comprueba la conexión.';
                this.cargarHistorialDesdeLocalStorage();
                return EMPTY;
              })
            );
          }

          this.cargarHistorialDesdeLocalStorage();
          return EMPTY;
        }),
        takeUntil(this.destroy$)
      )
      .subscribe((res: any) => {
        this.loadingHistorial = false;
        if (this.rolActual === 'vendedor') {
          if (res?.success && Array.isArray(res.historial)) {
            this.applyBuyerNotifyConfig(res);
            this.historial = this.normalizarFormaPagoEnHistorial(res.historial).sort(
              (a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
            );
            this.listMeta = res.meta ?? null;
            return;
          }
          this.errorHistorial = 'No se pudo cargar el historial desde el servidor.';
          this.historial = [];
          this.listMeta = null;
          return;
        }

        if (this.rolActual === 'usuario') {
          if (res?.success && Array.isArray(res.historial)) {
            this.historial = res.historial.sort(
              (a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
            );
            this.listMeta = res.meta ?? null;
            this.authService.setLocalHistorial(this.historial, 'usuario');
            return;
          }
          this.errorHistorial = 'No se pudo cargar el historial desde el servidor.';
          this.cargarHistorialDesdeLocalStorage();
        }
      });

    this.ventasChangedSub = this.ventasService
      .getVentasChanged()
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.loadHistorial());
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
    this.ventasChangedSub?.unsubscribe();
  }

  ionViewWillEnter() {
    this.detectarRol();
    this.loadHistorial();
  }

  handleRefresh(event: CustomEvent): void {
    refreshWithLoadingWatch(event, () => this.loadingHistorial, () => this.loadHistorial(true));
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
      const ruta = window.location.pathname;
      if (ruta.includes('/vendedor-tab') || ruta.includes('/venta') || ruta.includes('/gestor-participaciones')) {
        this.rolActual = 'vendedor';
      } else {
        this.rolActual = 'usuario';
      }
    }
  }

  canViewUsuario(): boolean { return this.authService.canViewUsuario(); }
  canViewVendedor(): boolean { return this.authService.canViewVendedor(); }
  canViewGestor(): boolean { return this.authService.canViewGestor(); }

  cambiarRol(rol: 'usuario' | 'vendedor' | 'gestor') {
    void this.roleSwitchService.confirmRoleChange(rol, this.rolActual, () => {
      this.rolActual = rol;
      localStorage.setItem('rolActual', rol);

      if (rol === 'vendedor') {
        localStorage.setItem('esVendedor', 'true');
        this.router.navigate(['/tabs/vendedor-tab3']);
      } else if (rol === 'usuario') {
        localStorage.setItem('esVendedor', 'false');
        this.router.navigate(['/tabs/tab3']);
      } else if (rol === 'gestor') {
        localStorage.setItem('esVendedor', 'false');
        this.router.navigate(['/tabs/gestor-tab3']);
      }
    });
  }

  /** Para usuario: digitalizaciones, ventas digitales, regalos, cobros, donaciones y códigos de recarga. */
  private get historialBaseRol(): any[] {
    if (this.rolActual === 'usuario') {
      return this.historial.filter((i: any) =>
        ['digitalizacion', 'venta_digital_recibida', 'regalo', 'recibido-regalo', 'cobro', 'donacion', 'codigo', 'codigo-recarga'].includes(i.tipo)
      );
    }
    return this.historial;
  }

  get tiposDisponiblesFiltro(): Array<{ tipo: string; label: string }> {
    const seen = new Set<string>();
    const options: Array<{ tipo: string; label: string }> = [];
    for (const item of this.historialBaseRol) {
      const t = item?.tipo;
      if (!t || seen.has(t)) continue;
      seen.add(t);
      options.push({ tipo: t, label: this.getTituloTipo(t, item) });
    }
    return options;
  }

  get tipoFiltroLabel(): string | null {
    if (this.tipoFiltroActivo === 'todos') return null;
    const found = this.tiposDisponiblesFiltro.find((o) => o.tipo === this.tipoFiltroActivo);
    return found?.label ?? null;
  }

  toggleFiltros(): void {
    this.filtrosAbiertos = !this.filtrosAbiertos;
  }

  seleccionarTipoFiltro(tipo: string): void {
    this.tipoFiltroActivo = tipo;
    this.filtrosAbiertos = false;
  }

  get historialParaLista(): any[] {
    const base = this.historialBaseRol;
    if (this.tipoFiltroActivo === 'todos') {
      return base;
    }
    return base.filter((i: any) => i.tipo === this.tipoFiltroActivo);
  }

  loadHistorial(forceFull = false) {
    this.errorHistorial = null;
    this.listQuery = { ...this.listQuery, page: 1 };

    if (!forceFull && this.rolActual === 'usuario') {
      const warmup = this.appWarmup.getCachedHistorial();
      if (warmup) {
        if (this.historial.length === 0 && warmup.length > 0) {
          this.historial = warmup;
        }
        this.loadingHistorial = false;
        void this.appWarmup.syncSection('historial').then((res) => {
          if (res.changed && Array.isArray(res.data)) {
            this.historial = res.data;
          }
        });
        return;
      }
    }

    this.loadTrigger$.next();
  }

  get hasMorePages(): boolean {
    if (!this.listMeta) return false;
    return this.listMeta.page < this.listMeta.last_page;
  }

  onPanelScroll(event: Event): void {
    const el = event.target as HTMLElement | null;
    if (!el || !this.hasMorePages || this.loadingHistorial || this.loadingMore) {
      return;
    }
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      this.cargarMasHistorial();
    }
  }

  cargarMasHistorial(): void {
    if (!this.hasMorePages || this.loadingMore || this.loadingHistorial) {
      return;
    }
    if (this.rolActual !== 'vendedor' && this.rolActual !== 'usuario') {
      return;
    }

    const nextPage = (this.listMeta?.page ?? 1) + 1;
    const nextQuery = { ...this.listQuery, page: nextPage };
    this.loadingMore = true;

    const req$: Observable<any> =
      this.rolActual === 'vendedor'
        ? this.ventasService.getHistorial(nextQuery)
        : this.carteraService.getHistorial(nextQuery);

    req$.pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {
        this.loadingMore = false;
        if (res?.success && Array.isArray(res.historial)) {
          const incoming =
            this.rolActual === 'vendedor'
              ? this.normalizarFormaPagoEnHistorial(res.historial)
              : res.historial;
          const seen = new Set(this.historial.map((x: any) => x.id));
          const merged = [...this.historial, ...incoming.filter((x: any) => !seen.has(x.id))];
          this.historial = merged.sort(
            (a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
          );
          this.listMeta = res.meta ?? this.listMeta;
          this.listQuery = nextQuery;
        }
      },
      error: () => {
        this.loadingMore = false;
      },
    });
  }

  onListFiltersApply(): void {
    this.listQuery = {
      ...this.listQuery,
      page: 1,
      per_page: Number(this.listQuery.per_page) || 20,
    };
    this.loadHistorial(true);
  }

  onListPageChange(page: number): void {
    this.listQuery = { ...this.listQuery, page };
    this.loadHistorial(true);
  }

  private cargarHistorialDesdeLocalStorage() {
    try {
      const historialGuardado = this.authService.getLocalHistorial(this.rolActual);
      if (historialGuardado.length > 0) {
        this.historial = this.normalizarFormaPagoEnHistorial(historialGuardado).sort((a: any, b: any) => {
          return new Date(b.fecha).getTime() - new Date(a.fecha).getTime();
        });
      } else {
        this.historial = [];
      }
    } catch (error) {
      console.error('Error cargando historial:', error);
      this.historial = [];
    }
  }

  getIconoTipo(tipo: string): string {
    const iconos: { [key: string]: string } = {
      'venta': 'receipt-outline',
      'venta-digital': 'phone-portrait-outline',
      'venta_digital_recibida': 'phone-portrait-outline',
      'digitalizacion': 'qr-code-outline',
      'regalo': 'paper-plane-outline',
      'recibido-regalo': 'mail-unread-outline',
      'cobro': 'cash-outline',
      'donacion': 'heart-outline',
      'codigo-recarga': 'keypad-outline',
      'codigo': 'keypad-outline'
    };
    return iconos[tipo] || 'document-outline';
  }

  esVentaDigitalPendiente(item: any): boolean {
    return item?.tipo === 'venta-digital' && !!item?.pendienteRegistro;
  }

  /** Etiqueta «Digital» solo en participaciones digitales (venta digital, pool, recibidas). */
  esParticipacionDigital(item: any): boolean {
    if (!item) {
      return false;
    }
    if (item.tipo === 'venta-digital' || item.tipo === 'venta_digital_recibida') {
      return true;
    }
    if (item.esDigital === true || item.participacion?.esDigital === true) {
      return true;
    }
    if (item.participacion?.is_digital === true) {
      return true;
    }
    return false;
  }

  getSetLabel(item: any): string | null {
    if (!item) {
      return null;
    }
    const p = item.participacion;
    const direct =
      item.setLabel ??
      p?.setLabel ??
      p?.set_name ??
      p?.setName;
    if (direct != null && String(direct).trim() !== '') {
      return String(direct).trim();
    }
    const num = p?.set_number ?? item.set_number;
    if (num != null && num !== '') {
      return `Set ${num}`;
    }
    return null;
  }

  puedeEnviarWhatsApp(item: any): boolean {
    if (!this.esVentaDigitalPendiente(item)) {
      return false;
    }
    if (item.notify_channel === 'email' || item.can_resend_email) {
      return true;
    }
    if (this.notifyAutoEnabled && item.buyer_sms_can_send === false) {
      return false;
    }
    return item.notify_channel === 'sms' || item.notify_channel === 'whatsapp' || !item.notify_channel;
  }

  smsLimiteAlcanzado(item: any): boolean {
    return (
      this.esVentaDigitalPendiente(item) &&
      this.notifyAutoEnabled &&
      item.buyer_sms_can_send === false
    );
  }

  getSmsButtonLabel(item: any): string {
    if (item?.notify_channel === 'email' || item?.can_resend_email) {
      return 'Reenviar correo';
    }
    if (!this.notifyAutoEnabled) {
      return 'Abrir WhatsApp';
    }
    const sent = Number(item?.buyer_sms_sent_count ?? 0);
    return sent > 0 ? 'Reenviar mensaje' : 'Enviar mensaje';
  }

  /** Sorteo: API puede enviarlo en participacion o en la raíz del ítem. */
  getHistorialSorteo(item: any): string {
    const v =
      item?.participacion?.sorteo ??
      item?.sorteo ??
      item?.participacion?.lottery_name ??
      item?.lottery_name;
    const s = v != null ? String(v).trim() : '';
    return s !== '' && s !== '—' ? s : '—';
  }

  getHistorialFechaSorteo(item: any): string {
    const v =
      item?.participacion?.fechaSorteo ??
      item?.fechaSorteo ??
      item?.participacion?.fecha_sorteo;
    const s = v != null ? String(v).trim() : '';
    return s !== '' && s !== '—' ? s : '—';
  }

  getCantidadParticipacionesVenta(item: any): number {
    if (item?.quantity != null) {
      const q = Number(item.quantity);
      if (Number.isFinite(q) && q > 0) {
        return q;
      }
    }
    const num = String(item?.participacion?.numero ?? '');
    const match = num.match(/^(\d+)/);
    if (match) {
      return parseInt(match[1], 10);
    }
    return 1;
  }

  private buildMensajeWhatsAppVenta(item: any): string {
    const qty = this.getCantidadParticipacionesVenta(item);
    const entidad = item.participacion?.entidad;
    const sorteo = this.getHistorialSorteo(item);
    const email = item.participacion?.clienteEmail;
    const inviteUrl =
      item.buyer_registration_url || item.participacion?.buyer_registration_url;
    const participacionesTexto =
      qty === 1 ? '1 participación digital' : `${qty} participaciones digitales`;

    let msg = `Hola. Te he vendido ${participacionesTexto}`;
    if (entidad && entidad !== '—') {
      msg += ` de ${entidad}`;
    }
    if (sorteo && sorteo !== '—') {
      msg += ` (${sorteo})`;
    }
    msg += '.';

    if (email) {
      msg +=
        `\n\nRevisa tu correo ${email}: recibirás las instrucciones para reclamar tus participaciones en la app Partilot.`;
      msg += '\n\nEn la app: Cartera → Vincular con código.';
    } else if (inviteUrl) {
      msg +=
        `\n\nPara completar el registro y reclamar tus participaciones, abre este enlace:\n${inviteUrl}`;
    } else {
      msg +=
        '\n\nDescarga la app Partilot y sigue las instrucciones que recibirás para vincular tus participaciones.';
    }

    return msg;
  }

  private normalizarTelefonoWhatsApp(raw: string): string | null {
    let digits = (raw || '').replace(/\D/g, '');
    if (!digits) {
      return null;
    }
    if (digits.startsWith('00')) {
      digits = digits.slice(2);
    }
    if (digits.length === 9 && /^[67]/.test(digits)) {
      digits = `34${digits}`;
    }
    if (digits.length < 8 || digits.length > 15) {
      return null;
    }
    return digits;
  }

  private abrirWhatsApp(telefono: string, mensaje: string): void {
    const url = `https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`;
    if (Capacitor.isNativePlatform()) {
      window.location.href = url;
    } else {
      window.open(url, '_blank');
    }
  }

  private resolvePendingId(item: any): number | null {
    if (item?.pending_id != null) {
      const id = Number(item.pending_id);
      return Number.isFinite(id) && id > 0 ? id : null;
    }
    const raw = String(item?.id ?? '');
    const match = raw.match(/^p-(\d+)$/i);
    if (match) {
      return parseInt(match[1], 10);
    }
    return null;
  }

  private applyBuyerNotifyConfig(res: {
    notify_auto_enabled?: boolean;
    buyer_notify_channel?: string;
    sms_enabled?: boolean;
    whatsapp_enabled?: boolean;
  }): void {
    this.buyerNotifyChannel =
      res.buyer_notify_channel === 'sms' || res.sms_enabled ? 'sms' : 'manual';
    this.notifyAutoEnabled =
      res.notify_auto_enabled ?? this.buyerNotifyChannel === 'sms';
  }

  getNotifyChannelLabel(): string {
    return this.buyerNotifyChannel === 'sms' ? 'SMS' : 'WhatsApp';
  }

  getNotifyAlertHeader(item?: any): string {
    if (!this.notifyAutoEnabled) {
      return 'Enviar por WhatsApp';
    }
    return Number(item?.buyer_sms_sent_count ?? 0) > 0
      ? 'Reenviar mensaje'
      : 'Enviar mensaje al comprador';
  }

  getNotifyAlertMessage(): string {
    if (this.notifyAutoEnabled) {
      return 'Introduce el teléfono del comprador (ej. 34600111222). Se enviará por SMS con código y enlace; no se muestra en la app.';
    }
    return 'Introduce el teléfono del comprador. Se abrirá WhatsApp (wa.me) manualmente. Activa DIGITAL_SALE_SMS_ENABLED y httpSMS en el servidor para envío automático por SMS.';
  }

  getNotifyAlertButtonText(item?: any): string {
    if (!this.notifyAutoEnabled) {
      return 'Abrir WhatsApp';
    }
    return Number(item?.buyer_sms_sent_count ?? 0) > 0 ? 'Reenviar mensaje' : 'Enviar mensaje';
  }

  private actualizarContadorSmsTrasEnvio(
    item: any,
    res: { buyer_sms_sent_count?: number; buyer_sms_sends_remaining?: number }
  ): void {
    if (!item || res.buyer_sms_sent_count == null) {
      return;
    }
    item.buyer_sms_sent_count = res.buyer_sms_sent_count;
    item.buyer_sms_sends_remaining = res.buyer_sms_sends_remaining ?? 0;
    item.buyer_sms_can_send = (res.buyer_sms_sends_remaining ?? 0) > 0;
  }

  private async enviarNotificacionTwilio(
    pendingId: number,
    telefonoRaw?: string,
    item?: any
  ): Promise<void> {
    const telefono = telefonoRaw?.trim();

    this.enviandoNotificacion = true;
    this.ventasService.sendPendingDigitalNotify(pendingId, telefono || undefined).subscribe({
      next: async (res) => {
        this.enviandoNotificacion = false;
        if (res.success) {
          const canal = 'SMS';
          this.actualizarContadorSmsTrasEnvio(item, res);
          const restantes = res.buyer_sms_sends_remaining ?? 0;
          const extra =
            restantes > 0
              ? ` Puedes reenviar ${restantes} vez más desde el historial.`
              : ' No quedan reenvíos disponibles para esta entrega.';
          await this.mostrarAlerta(
            `${canal} enviado`,
            (res.message || `El comprador recibirá el código y el enlace por ${canal}.`) + extra
          );
          return;
        }
        await this.mostrarAlerta('Error', res.message || 'No se pudo enviar el mensaje.');
      },
      error: async (err) => {
        this.enviandoNotificacion = false;
        const msg = err?.error?.message || 'Error de conexión al enviar el mensaje.';
        await this.mostrarAlerta('Error', msg);
      },
    });
  }

  async compartirVentaPorWhatsApp(item: any, event?: Event): Promise<void> {
    if (event) {
      event.stopPropagation();
    }

    const pendingId = this.resolvePendingId(item);
    if (!pendingId) {
      await this.mostrarAlerta('Error', 'No se puede enviar: entrega pendiente no identificada.');
      return;
    }

    if (item.notify_channel === 'email' || item.can_resend_email) {
      this.enviandoNotificacion = true;
      this.ventasService.resendPendingDigitalEmail(pendingId).subscribe({
        next: async (res) => {
          this.enviandoNotificacion = false;
          if (res.success) {
            await this.mostrarAlerta('Correo reenviado', res.message || 'Correo reenviado al comprador.');
            return;
          }
          await this.mostrarAlerta('Error', res.message || 'No se pudo reenviar el correo.');
        },
        error: async (err) => {
          this.enviandoNotificacion = false;
          await this.mostrarAlerta('Error', err?.error?.message || 'Error al reenviar el correo.');
        },
      });
      return;
    }

    if (this.smsLimiteAlcanzado(item)) {
      await this.mostrarAlerta(
        'SMS no disponible',
        'Solo se permite 1 reenvío por entrega. El SMS ya se ha enviado el máximo de veces.'
      );
      return;
    }
    if (!this.puedeEnviarWhatsApp(item) || this.enviandoNotificacion) {
      return;
    }

    if (!this.notifyAutoEnabled) {
      this.enviandoNotificacion = true;
      this.ventasService.getPendingDigitalWhatsAppLink(pendingId).subscribe({
        next: async (res) => {
          this.enviandoNotificacion = false;
          if (res.success && res.whatsapp_url) {
            if (Capacitor.isNativePlatform()) {
              window.location.href = res.whatsapp_url;
            } else {
              window.open(res.whatsapp_url, '_blank');
            }
            return;
          }
          await this.mostrarAlerta('Error', res.message || 'No se pudo abrir WhatsApp.');
        },
        error: async (err) => {
          this.enviandoNotificacion = false;
          await this.mostrarAlerta('Error', err?.error?.message || 'Error al abrir WhatsApp.');
        },
      });
      return;
    }

    await this.enviarNotificacionTwilio(pendingId, undefined, item);
  }

  private async mostrarAlerta(header: string, message: string): Promise<void> {
    const alert = await this.alertController.create({
      header,
      message,
      buttons: ['Aceptar'],
    });
    await alert.present();
  }

  getTituloTipo(tipo: string, item?: any): string {
    if (tipo === 'venta-digital' && item && this.esVentaDigitalPendiente(item)) {
      return 'Entrega digital (pendiente)';
    }
    const titulos: { [key: string]: string } = {
      'venta': 'Entrega',
      'venta-digital': 'Entrega digital',
      'venta_digital_recibida': 'Digital',
      'digitalizacion': 'Digitalización',
      'regalo': 'Envío Regalo',
      'recibido-regalo': 'Recibido Regalo',
      'cobro': 'Cobro',
      'donacion': 'Donación',
      'codigo-recarga': 'Código de Recarga',
      'codigo': 'Código de Recarga'
    };
    return titulos[tipo] || 'Acción';
  }

  getImporteCabeceraUsuario(item: any): number | null {
    if (!item) return null;
    if (!['cobro', 'donacion', 'codigo', 'codigo-recarga'].includes(item.tipo)) {
      return null;
    }
    const raw = item.importeTotal ?? item.importeDonacion ?? item.importeCodigo;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  abrirWebRecarga(url?: string | null): void {
    const raw = (url || 'web.elbuholotero.es').trim();
    const target = raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
    window.open(target, '_blank', 'noopener');
  }

  formatearFechaCorta(fecha: string): string {
    const date = new Date(fecha);
    if (Number.isNaN(date.getTime())) return '—';
    const dia = date.getDate().toString().padStart(2, '0');
    const mes = (date.getMonth() + 1).toString().padStart(2, '0');
    const anio = date.getFullYear().toString().slice(-2);
    return `${dia}/${mes}/${anio}`;
  }

  getColorTipo(tipo: string): string {
    const colores: { [key: string]: string } = {
      'venta': '#28a745',
      'venta-digital': '#0D6EFD',
      'venta_digital_recibida': '#0D6EFD',
      'digitalizacion': '#0D6EFD',
      'regalo': '#F49200',
      'cobro': '#28a745',
      'donacion': '#DC3545',
      'codigo': '#6c757d',
      'codigo-recarga': '#6c757d'
    };
    return colores[tipo] || '#6c757d';
  }

  /** Importe total para venta_digital_recibida (suma de importeTotal de cada participación, incluye donativo) */
  getImporteTotalVentaDigitalRecibida(item: any): number {
    if (!item || item.tipo !== 'venta_digital_recibida') return 0;
    const parts = item.participaciones || (item.participacion ? [item.participacion] : []);
    return parts.reduce((sum: number, p: any) => {
      const total = parseFloat(p?.importeTotal);
      const jugado = parseFloat(p?.importeJugado) || 0;
      const donativo = parseFloat(p?.donativo) || 0;
      return sum + (Number.isFinite(total) ? total : jugado + donativo);
    }, 0);
  }

  /** Donativo por participación para venta_digital_recibida (solo 1 participación, no la suma) */
  getDonativoVentaDigitalRecibida(item: any): number {
    if (!item || item.tipo !== 'venta_digital_recibida') return 0;
    const p = item.participacion || item.participaciones?.[0];
    return parseFloat(p?.donativo) || 0;
  }

  /** Descripción para la lista: "Participación Entidad" o "[4] Participaciones Entidad" cuando count >= 2. */
  getDescripcion(item: any): string {
    let entidad: string =
      item?.participacion?.entidad ||
      item?.participaciones?.[0]?.entidad ||
      item?.entidad ||
      '';

    if (!entidad && typeof item?.descripcion === 'string' && item.descripcion.includes(' - ')) {
      entidad = item.descripcion.split(' - ').slice(1).join(' - ').trim();
    }

    const contacto =
      item?.masked_buyer_contact || item?.participacion?.clienteContactoEnmascarado;
    if (item?.tipo === 'venta-digital' && this.esVentaDigitalPendiente(item)) {
      const base = entidad ? `Entrega digital ${entidad}` : 'Entrega digital';
      return contacto ? `${base} · ${contacto}` : `${base} · Pendiente de registro`;
    }

    let count = 1;
    if (Array.isArray(item?.participaciones) && item.participaciones.length > 0) {
      count = item.participaciones.length;
    } else if (item?.quantity != null && Number(item.quantity) > 0) {
      count = Number(item.quantity);
    } else if (typeof item?.descripcion === 'string') {
      const m = item.descripcion.match(/(\d+)\s+participaci/i);
      if (m) {
        count = parseInt(m[1], 10) || 1;
      }
    }

    if (count >= 2) {
      return entidad ? `[${count}] Participaciones ${entidad}` : `[${count}] Participaciones`;
    }
    return entidad ? `Participación ${entidad}` : 'Participación';
  }

  /** Fecha y hora para la cabecera del listado: "02/09/25 - 16:45h" */
  formatearFechayHora(fecha: string): string {
    const date = new Date(fecha);
    const dia = date.getDate().toString().padStart(2, '0');
    const mes = (date.getMonth() + 1).toString().padStart(2, '0');
    const anio = date.getFullYear().toString().slice(-2);
    const h = date.getHours().toString().padStart(2, '0');
    const m = date.getMinutes().toString().padStart(2, '0');
    return `${dia}/${mes}/${anio} - ${h}:${m}h`;
  }

  /** Asegura que cada item tenga formaPago (la API puede devolver payment_method) */
  private normalizarFormaPagoEnHistorial(historial: any[]): any[] {
    return historial.map(item => {
      const sanitized = { ...item };
      delete sanitized.codigoVinculacion;
      if (sanitized.participacion) {
        sanitized.participacion = { ...sanitized.participacion };
        delete sanitized.participacion.codigoVinculacion;
        if (!sanitized.participacion.sorteo && sanitized.sorteo) {
          sanitized.participacion.sorteo = sanitized.sorteo;
        }
        if (!sanitized.participacion.fechaSorteo && sanitized.fechaSorteo) {
          sanitized.participacion.fechaSorteo = sanitized.fechaSorteo;
        }
      }
      return {
        ...sanitized,
        formaPago: sanitized.formaPago ?? sanitized.payment_method ?? null,
        sorteo: sanitized.sorteo ?? sanitized.participacion?.sorteo ?? null,
        fechaSorteo: sanitized.fechaSorteo ?? sanitized.participacion?.fechaSorteo ?? null,
      };
    });
  }

  getFormaPagoTexto(forma: string | null | undefined): string {
    if (!forma || forma === 'null' || forma === 'undefined') return 'No especificado';
    const map: { [key: string]: string } = {
      'efectivo': 'Efectivo',
      'bizum': 'Bizum',
      'transferencia': 'Transferencia',
      'omitir': 'Omitir',
      'otro': 'Otro',
      'desconocido': 'No especificado'
    };
    return map[forma.toLowerCase()] || forma;
  }

  formatearFecha(fecha: string): string {
    const date = new Date(fecha);
    const hoy = new Date();
    const ayer = new Date(hoy);
    ayer.setDate(ayer.getDate() - 1);

    // Comparar solo fecha (sin hora)
    const fechaDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const hoyDate = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const ayerDate = new Date(ayer.getFullYear(), ayer.getMonth(), ayer.getDate());

    if (fechaDate.getTime() === hoyDate.getTime()) {
      return 'Hoy';
    } else if (fechaDate.getTime() === ayerDate.getTime()) {
      return 'Ayer';
    } else {
      return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    }
  }

  /** Icono específico para ventas en el diseño de vendedor */
  getIconoVenta(tipo: string): string {
    if (tipo === 'venta-digital') {
      return 'phone-portrait-outline';
    }
    return 'receipt-outline'; // ticket para venta normal
  }

  /** Título específico para ventas en el diseño de vendedor */
  getTituloVenta(tipo: string): string {
    if (tipo === 'venta-digital') {
      return 'Entrega digital';
    }
    return 'Entrega';
  }

  /** Toggle del detalle expandido */
  toggleDetalleVenta(item: any, event?: Event) {
    if (event) {
      event.stopPropagation();
    }
    if (this.itemExpandido === item.id) {
      this.itemExpandido = null;
    } else {
      this.itemExpandido = item.id;
    }
  }

  /** Verificar si un item está expandido */
  estaExpandido(item: any): boolean {
    return this.itemExpandido === item.id;
  }

  /** Manejar error al cargar imagen */
  onImageError(event: any) {
    event.target.src = '/assets/participacion.png';
  }

  getImageUrl(imagePath: string | null | undefined): string {
    if (!imagePath) return '';
    // Si ya es una URL completa, retornarla tal cual
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
      return imagePath;
    }
    // Si es una imagen base64, retornarla tal cual
    if (imagePath.startsWith('data:')) {
      return imagePath;
    }
    // Construir URL completa desde la API base (sin /api)
    const apiBaseUrl = environment.apiUrl.replace('/api', '');
    return `${apiBaseUrl}/uploads/${imagePath}`;
  }

  /** URL de imagen de una participación (API devuelve snapshot_path, mock puede usar imagen/snapshotPath) */
  getParticipacionImageUrl(participacion: any): string {
    if (!participacion) return '';
    const path = participacion.snapshot_path ?? participacion.snapshotPath ?? participacion.imagen;
    return path ? (path.startsWith('http') || path.startsWith('data:') ? path : this.getImageUrl(path)) : '';
  }

}
