import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { EMPTY, Subject } from 'rxjs';
import { catchError, switchMap, takeUntil } from 'rxjs/operators';
import { LotteryService } from '../core/services/lottery.service';
import { AuthService } from '../core/services/auth.service';
import { RoleSwitchService } from '../core/services/role-switch.service';
import { AppWarmupService } from '../core/services/app-warmup.service';
import { ExternalLinkService } from '../core/services/external-link.service';
import { refreshWithLoadingWatch } from '../core/utils/ion-refresher.util';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-resultados',
  templateUrl: './resultados.page.html',
  styleUrls: ['./resultados.page.scss'],
  standalone: false,
})
export class ResultadosPage implements OnInit, OnDestroy {

  resultados: any[] = [];
  rolActual: 'usuario' | 'vendedor' | 'gestor' = 'usuario';
  loading = false;
  errorCarga: string | null = null;
  private readonly resultsCacheKey = 'partilot_resultados_cache';
  private readonly loadTrigger$ = new Subject<void>();
  private readonly destroy$ = new Subject<void>();
  resultadoExpandidoId: number | null = null;
  escrutinioResultado: any = null;
  mostrarModalListasOficiales = false;
  mostrarModalPedreas = false;
  pedreasParaModal: string[] | null = null;
  nombreSorteoPedreas = '';

  constructor(
    private router: Router,
    private lotteryService: LotteryService,
    public authService: AuthService,
    private roleSwitchService: RoleSwitchService,
    private appWarmup: AppWarmupService,
    private externalLinkService: ExternalLinkService
  ) { }

  ngOnInit() {
    this.detectarRol();

    this.loadTrigger$
      .pipe(
        switchMap(() =>
          this.lotteryService.getResults().pipe(
            catchError((error) => {
              console.error('Error cargando resultados:', error);
              this.loading = false;
              this.aplicarFallbackResultados();
              return EMPTY;
            })
          )
        ),
        takeUntil(this.destroy$)
      )
      .subscribe((lotteries: any[]) => {
        this.resultados = this.mapLotteriesToResultados(lotteries);
        this.loading = false;
        this.errorCarga = null;
        this.guardarCacheResultados(this.resultados);
      });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  ionViewWillEnter() {
    this.detectarRol();
    this.loadResultados();
  }

  handleRefresh(event: CustomEvent): void {
    refreshWithLoadingWatch(event, () => this.loading, () => this.loadResultados(true));
  }

  detectarRol() {
    const rolGuardado = localStorage.getItem('rolActual');
    const esVendedorStr = localStorage.getItem('esVendedor');
    
    if (rolGuardado) {
      this.rolActual = rolGuardado as 'usuario' | 'vendedor' | 'gestor';
    } else if (esVendedorStr === 'true') {
      this.rolActual = 'vendedor';
    } else {
      this.rolActual = 'usuario';
    }
  }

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

  loadResultados(forceFull = false) {
    const warmup = this.appWarmup.getCachedResults();
    if (this.resultados.length === 0) {
      if (warmup && warmup.length > 0) {
        this.resultados = this.mapLotteriesToResultados(warmup);
      } else {
        const cached = this.leerCacheResultados();
        if (cached && cached.items.length > 0) {
          this.resultados = cached.items;
        }
      }
    }

    if (!forceFull && warmup) {
      this.loading = false;
      this.errorCarga = null;
      void this.appWarmup.syncSection('results').then((res) => {
        if (res.changed && Array.isArray(res.data)) {
          this.resultados = this.mapLotteriesToResultados(res.data);
          this.guardarCacheResultados(this.resultados);
        }
      });
      return;
    }

    this.loading = this.resultados.length === 0;
    this.errorCarga = null;
    this.loadTrigger$.next();
  }

  private mapLotteriesToResultados(lotteries: any[]): any[] {
    return lotteries.map((lottery: any) => {
            // Extraer información de los resultados
            const resultado = lottery.result || {};
            
            // Formatear fecha
            const fechaSorteo = lottery.draw_date 
              ? new Date(lottery.draw_date).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' })
              : '--/--/--';

            // Extraer números de premios (pueden venir como arrays JSON u objeto)
            let primerPremio = this.extraerPrimerValor(resultado?.primer_premio);
            let segundoPremio = this.extraerPrimerValor(resultado?.segundo_premio);
            let tercerPremio = null;
            
            if (resultado?.terceros_premios && Array.isArray(resultado.terceros_premios) && resultado.terceros_premios.length > 0) {
              tercerPremio = resultado.terceros_premios[0]?.decimo || resultado.terceros_premios[0]?.numero || resultado.terceros_premios[0];
            }
            
            // Extraer reintegros (pueden venir como array de objetos con 'decimo')
            let extracciones: string[] = [];
            if (resultado?.reintegros) {
              if (Array.isArray(resultado.reintegros)) {
                extracciones = resultado.reintegros
                  .map((r: any) => r?.decimo || r?.numero || r)
                  .filter((n: any) => n !== null && n !== undefined)
                  .map((n: any) => n.toString());
              } else if (typeof resultado.reintegros === 'string') {
                extracciones = resultado.reintegros.split('-').map((n: string) => n.trim()).filter((n: string) => n);
              }
            }

            // Extraer fracción y serie si existen (pueden estar en el primer premio)
            let fraccion = null;
            let serie = null;
            if (resultado?.primer_premio && Array.isArray(resultado.primer_premio) && resultado.primer_premio.length > 0) {
              fraccion = resultado.primer_premio[0]?.fraccion || null;
              serie = resultado.primer_premio[0]?.serie || null;
            }

            // Listas para el detalle: premios formateados (1º-5º); extracciones tal cual vienen del décimo en BD (sin quitar ceros)
            const tercerosPremiosRawLista = this.extraerNumeros(resultado?.terceros_premios).map(n => n.padStart(5, '0'));
            const cuartosPremiosRawLista = this.extraerNumeros(resultado?.cuartos_premios).map(n => n.padStart(5, '0'));
            const quintosPremiosRawLista = this.extraerNumeros(resultado?.quintos_premios).map(n => n.padStart(5, '0'));
            const tercerosPremiosLista = this.extraerNumeros(resultado?.terceros_premios).map(n => this.formatearNumero(n));
            const cuartosPremiosLista = this.extraerNumeros(resultado?.cuartos_premios).map(n => this.formatearNumero(n));
            const quintosPremiosLista = this.extraerNumeros(resultado?.quintos_premios).map(n => this.formatearNumero(n));
            const extracciones5Lista = this.extraerNumeros(resultado?.extracciones_cinco_cifras);
            const extracciones4Lista = this.extraerNumeros(resultado?.extracciones_cuatro_cifras);
            const extracciones3Lista = this.extraerNumeros(resultado?.extracciones_tres_cifras);
            const extracciones2Lista = this.extraerNumeros(resultado?.extracciones_dos_cifras);
            let premioEspecialStr: string | null = null;
            if (resultado?.premio_especial) {
              if (Array.isArray(resultado.premio_especial) && resultado.premio_especial.length > 0) {
                const p = resultado.premio_especial[0];
                const val = p?.decimo ?? p?.numero ?? p;
                premioEspecialStr = val != null ? this.formatearNumero(val) : null;
              } else if (typeof resultado.premio_especial === 'string') {
                premioEspecialStr = resultado.premio_especial;
              }
            }
            const pedreasLista = this.extraerNumeros(resultado?.pedreas);

            // Formatear nombre del sorteo (extraer número del name)
            const nombreCompleto = lottery.name || '';
            const numeroSorteo = nombreCompleto.split('/')[0] || lottery.id?.toString() || '';
            const anio = nombreCompleto.split('/')[1] || new Date(lottery.draw_date).getFullYear().toString().slice(-2) || '';

            return {
              id: lottery.id,
              numero: numeroSorteo,
              anio: anio,
              fecha: fechaSorteo,
              fechaCompleta: lottery.draw_date,
              officialListBaseUrl: lottery.official_list_base_url || null,
              officialListPdfUrl: lottery.official_list_pdf_url || lottery.result?.official_list_pdf_url || null,
              imageUrl: this.getImageUrl(lottery.image),
              primerPremio: primerPremio ? this.formatearNumero(primerPremio) : null,
              primerPremioRaw: primerPremio ? primerPremio.toString().trim().padStart(5, '0') : null,
              primerPremioImporte: this.extraerImportePremio(resultado?.primer_premio, lottery, 'primer'),
              segundoPremio: segundoPremio ? this.formatearNumero(segundoPremio) : null,
              segundoPremioRaw: segundoPremio ? segundoPremio.toString().trim().padStart(5, '0') : null,
              segundoPremioImporte: this.extraerImportePremio(resultado?.segundo_premio, lottery, 'segundo'),
              tercerPremio: tercerPremio ? this.formatearNumero(tercerPremio) : null,
              extracciones: extracciones,
              reintegroImporte: this.extraerImportePremio(resultado?.reintegros, lottery, 'reintegro'),
              fraccion: fraccion,
              serie: serie,
              tipoSorteo: lottery.lottery_type?.name || lottery.lotteryType?.name || '',
              nombreCompleto: nombreCompleto,
              expandido: false,
              todosLosResultados: resultado,
              // Listas para el detalle (todos los premios)
              tercerosPremiosRawLista,
              cuartosPremiosRawLista,
              quintosPremiosRawLista,
              terceroPremioImporte: this.extraerImportePremio(resultado?.terceros_premios, lottery, 'otro'),
              cuartoPremioImporte: this.extraerImportePremio(resultado?.cuartos_premios, lottery, 'otro'),
              quintoPremioImporte: this.extraerImportePremio(resultado?.quintos_premios, lottery, 'otro'),
              tercerosPremiosLista,
              cuartosPremiosLista,
              quintosPremiosLista,
              extracciones5Lista,
              extracciones4Lista,
              extracciones3Lista,
              extracciones2Lista,
              premioEspecialStr,
              pedreasLista
            };
          });
  }

  private leerCacheResultados(): { items: any[]; updatedAt: string } | null {
    try {
      const raw = localStorage.getItem(this.resultsCacheKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { items: any[]; updatedAt: string };
      return parsed && Array.isArray(parsed.items) ? parsed : null;
    } catch {
      return null;
    }
  }

  private guardarCacheResultados(items: any[]): void {
    try {
      localStorage.setItem(
        this.resultsCacheKey,
        JSON.stringify({ items, updatedAt: new Date().toISOString() })
      );
    } catch {
      /* ignore */
    }
  }

  private aplicarFallbackResultados(): void {
    const cached = this.leerCacheResultados();
    if (cached && cached.items.length > 0) {
      this.resultados = cached.items;
      const hora = new Date(cached.updatedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
      this.errorCarga = `No hemos podido actualizar los resultados. Mostramos los últimos publicados (${hora}).`;
    } else {
      this.resultados = [];
      this.errorCarga = 'No hemos podido cargar los resultados. Comprueba tu conexión e inténtalo de nuevo.';
    }
  }

  formatearNumero(numero: string | number): string {
    if (numero === null || numero === undefined) return '--.--';
    const numStr = numero.toString().trim().padStart(5, '0');
    if (numStr.length >= 5) {
      return `${numStr.slice(0, 2)}.${numStr.slice(2)}`;
    }
    return numStr;
  }

  /** Convierte array del backend (ej. [{decimo:'12345'}] ) en string[] */
  private extraerNumeros(arr: any): string[] {
    if (!arr || !Array.isArray(arr)) return [];
    return arr
      .map((r: any) => r?.decimo ?? r?.numero ?? r)
      .filter((n: any) => n !== null && n !== undefined)
      .map((n: any) => n.toString().trim());
  }

  /** Extrae el primer número de primer_premio o segundo_premio (array u objeto) */
  private extraerPrimerValor(val: any): string | null {
    if (val == null) return null;
    if (typeof val === 'string') return val.trim() || null;
    if (Array.isArray(val) && val.length > 0) {
      const first = val[0];
      if (typeof first === 'string') return first.trim() || null;
      return (first?.decimo ?? first?.numero ?? first) != null ? String(first.decimo ?? first.numero ?? first).trim() : null;
    }
    if (typeof val === 'object' && (val.decimo != null || val.numero != null)) {
      return String(val.decimo ?? val.numero).trim();
    }
    return null;
  }

  toggleDetalle(resultado: any) {
    const id = resultado.id;
    if (this.resultadoExpandidoId === id) {
      this.resultadoExpandidoId = null;
      resultado.expandido = false;
    } else {
      this.resultadoExpandidoId = id;
      resultado.expandido = true;
    }
  }

  estaExpandido(resultado: any): boolean {
    return this.resultadoExpandidoId === resultado.id;
  }

  verEscrutinio(resultado: any, event: Event): void {
    event.stopPropagation();
    this.escrutinioResultado = resultado;
  }

  cerrarEscrutinio(): void {
    this.escrutinioResultado = null;
    this.mostrarModalListasOficiales = false;
  }

  volverDesdeHeader(): void {
    if (this.escrutinioResultado) {
      this.cerrarEscrutinio();
      return;
    }
    void this.router.navigateByUrl(this.authService.getHomeTabHref());
  }

  abrirListasOficiales(): void {
    const r = this.escrutinioResultado;
    if (!r) return;

    if (r.officialListPdfUrl && String(r.officialListPdfUrl).toLowerCase().includes('.pdf')) {
      void this.externalLinkService.open(r.officialListPdfUrl);
      return;
    }

    const defaultBase =
      'https://www.loteriasyapuestas.es/f/loterias/documentos/Loter%C3%ADa%20Nacional/listas%20de%20premios/SM_LISTAOFICIAL.A';
    let cleanBase = (r.officialListBaseUrl || defaultBase).trim();
    if (cleanBase.includes('SM_LISTAOFICIAL.A')) {
      cleanBase = cleanBase.split('SM_LISTAOFICIAL.A')[0] + 'SM_LISTAOFICIAL.A';
    } else if (!cleanBase.endsWith('.A')) {
      cleanBase = defaultBase;
    }

    let year = new Date().getFullYear();
    if (r.fechaCompleta) {
      const parsed = new Date(r.fechaCompleta);
      if (!Number.isNaN(parsed.getTime())) {
        year = parsed.getFullYear();
      }
    } else if (r.anio) {
      const cleanAnio = String(r.anio).replace(/\D/g, '');
      if (cleanAnio.length === 2) year = Number('20' + cleanAnio);
      else if (cleanAnio.length === 4) year = Number(cleanAnio);
    }

    const numSorteo = String(r.numero || '').replace(/\D/g, '').padStart(3, '0');
    if (numSorteo && numSorteo !== '000') {
      const pdfUrl = `${cleanBase}${year}.S${numSorteo}.pdf`;
      void this.externalLinkService.open(pdfUrl);
      return;
    }

    this.mostrarModalListasOficiales = true;
  }

  cerrarListasOficiales(): void {
    this.mostrarModalListasOficiales = false;
  }

  getImageUrl(imagePath: string | null | undefined): string | null {
    if (!imagePath) return null;
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
      return imagePath;
    }
    const apiBaseUrl = environment.apiUrl.replace(/\/api\/?$/, '');
    const normalized = imagePath.replace(/^storage\/?/, '');
    return encodeURI(`${apiBaseUrl}/uploads/${normalized}`);
  }

  esSorteoNavidad(resultado: any): boolean {
    const tipo = (resultado?.tipoSorteo || '').toLowerCase();
    const nombre = (resultado?.nombreCompleto || '').toLowerCase();
    return tipo.includes('navidad') || nombre.includes('navidad');
  }

  esSorteoNino(resultado: any): boolean {
    if (this.esSorteoNavidad(resultado)) return false;
    const tipo = (resultado?.tipoSorteo || '').toLowerCase();
    const nombre = (resultado?.nombreCompleto || '').toLowerCase();
    return tipo.includes('niño') || tipo.includes('nino') || nombre.includes('niño') || nombre.includes('nino');
  }

  private extraerImportePremio(val: any, lottery: any, tipo: 'primer' | 'segundo' | 'reintegro' | 'otro'): number | null {
    let rawPrize: any = null;
    if (Array.isArray(val) && val.length > 0) {
      rawPrize = val[0]?.prize ?? null;
    } else if (val && typeof val === 'object') {
      rawPrize = val.prize ?? null;
    }

    if (rawPrize !== null && rawPrize !== undefined && !Number.isNaN(Number(rawPrize))) {
      const euros = Number(rawPrize) / 100;
      if (euros > 0) return euros;
    }

    if (tipo === 'reintegro' && lottery?.ticket_price != null && !Number.isNaN(Number(lottery.ticket_price))) {
      const price = Number(lottery.ticket_price);
      if (price > 0) return price;
    }

    return null;
  }

  formatImporte(amount: number | null | undefined): string {
    if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '';
    return Number(amount).toLocaleString('es-ES', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    });
  }

  irAComprobarManual(resultado: any, event: Event): void {
    event.stopPropagation();
    this.router.navigate(['/tabs/comprobar-numero'], {
      queryParams: { lotteryId: resultado.id }
    });
  }

  abrirModalPedreas(resultado: any): void {
    this.nombreSorteoPedreas = resultado.nombreCompleto || (resultado.numero + '/' + resultado.anio) || 'Sorteo';
    this.pedreasParaModal = resultado.pedreasLista?.length ? [...resultado.pedreasLista] : [];
    this.mostrarModalPedreas = true;
  }

  cerrarModalPedreas(): void {
    this.mostrarModalPedreas = false;
    this.pedreasParaModal = null;
    this.nombreSorteoPedreas = '';
  }

}
