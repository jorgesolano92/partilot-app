import { Component } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { AuthService } from '../core/services/auth.service';

@Component({
  selector: 'app-comprobar-numero',
  templateUrl: './comprobar-numero.page.html',
  styleUrls: ['./comprobar-numero.page.scss'],
  standalone: false,
})
export class ComprobarNumeroPage {

  lotteries: any[] = [];
  selectedLottery: any = null;
  selectedLotteryId: number | null = null;
  sorteoDropdownOpen = false;
  mostrarModalComprobacion = false;
  numeroComprobadoStr = '';
  numero: string = '';
  importeJugado: number = 6;
  loading = false;
  loadingLotteries = false;
  result: {
    number: number;
    total_prize: number;
    prizes: Array<{ category: string; amount: number; type?: string }>;
  } | null = null;
  errorMessage: string | null = null;

  private apiUrl = environment.apiUrl;
  private pendingLotteryId: number | null = null;
  private cameFromResultados = false;

  constructor(
    private http: HttpClient,
    private location: Location,
    private router: Router,
    private route: ActivatedRoute,
    private authService: AuthService
  ) {}

  ionViewWillEnter() {
    const idParam = this.route.snapshot.queryParamMap.get('lotteryId');
    const parsedId = idParam ? Number(idParam) : NaN;
    this.pendingLotteryId = !Number.isNaN(parsedId) && parsedId > 0 ? parsedId : null;
    this.cameFromResultados = this.pendingLotteryId !== null;

    if (this.lotteries.length === 0) {
      this.loadLotteries();
    } else if (this.pendingLotteryId) {
      const found = this.lotteries.find((l: any) => Number(l.id) === this.pendingLotteryId);
      if (found) {
        this.selectLottery(found);
      }
    }
  }

  loadLotteries() {
    this.loadingLotteries = true;
    this.http.get<any[]>(`${this.apiUrl}/lottery/results`).subscribe({
      next: (rawList) => {
        const conResultados = (rawList || []).filter((l: any) => l.result != null);
        const tresMesesAtras = new Date();
        tresMesesAtras.setMonth(tresMesesAtras.getMonth() - 3);
        const filtrados = conResultados.filter((l: any) => {
          if (!l.draw_date) return false;
          return new Date(l.draw_date) >= tresMesesAtras;
        });

        if (this.pendingLotteryId) {
          const existsInFiltered = filtrados.some((l: any) => Number(l.id) === this.pendingLotteryId);
          if (!existsInFiltered) {
            const extra = conResultados.find((l: any) => Number(l.id) === this.pendingLotteryId);
            if (extra) {
              filtrados.unshift(extra);
            }
          }
        }

        filtrados.sort((a: any, b: any) => new Date(b.draw_date).getTime() - new Date(a.draw_date).getTime());
        this.lotteries = filtrados;
        this.loadingLotteries = false;

        if (this.pendingLotteryId) {
          const found = this.lotteries.find((l: any) => Number(l.id) === this.pendingLotteryId);
          if (found) {
            this.selectLottery(found);
          }
        } else if (!this.selectedLottery && this.lotteries.length > 0) {
          this.selectLottery(this.lotteries[0]);
        }
      },
      error: () => {
        this.loadingLotteries = false;
      }
    });
  }

  getDecimoPrice(lottery: any = this.selectedLottery): number {
    const raw = Number(lottery?.ticket_price);
    return !Number.isNaN(raw) && raw > 0 ? raw : 6;
  }

  formatShortDate(drawDate: string | null | undefined): string {
    if (!drawDate) return '';
    const d = new Date(drawDate);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' });
  }

  formatPrice(val: number): string {
    return Number(val).toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  getLotteryOptionLabel(lottery: any): string {
    if (!lottery) return '';
    const name = lottery.name || '';
    const date = this.formatShortDate(lottery.draw_date);
    const price = this.formatPrice(this.getDecimoPrice(lottery));
    return date ? `Sorteo ${name} · ${date} (${price}€)` : `Sorteo ${name} (${price}€)`;
  }

  onSorteoChange(lotteryId: any) {
    const id = Number(lotteryId);
    const found = this.lotteries.find((l: any) => Number(l.id) === id);
    if (found) {
      this.selectLottery(found);
    }
  }

  toggleSorteoDropdown() {
    this.sorteoDropdownOpen = !this.sorteoDropdownOpen;
  }

  seleccionarSorteoDropdown(lottery: any) {
    this.selectLottery(lottery);
    this.sorteoDropdownOpen = false;
  }

  decrementImporte() {
    const current = Number(this.importeJugado) || 0;
    if (current > 1) {
      this.importeJugado = Math.max(1, current - 1);
    }
  }

  incrementImporte() {
    const current = Number(this.importeJugado) || 0;
    this.importeJugado = current + 1;
  }

  validarImporte() {
    const val = Number(this.importeJugado);
    if (Number.isNaN(val) || val <= 0) {
      this.importeJugado = 1;
    }
  }

  getPrizeFactor(): number {
    const decimo = this.getDecimoPrice();
    const jugado = Number(this.importeJugado);
    if (decimo <= 0 || Number.isNaN(jugado) || jugado <= 0) return 1;
    return jugado / decimo;
  }

  selectLottery(lottery: any) {
    this.selectedLottery = lottery;
    this.selectedLotteryId = lottery?.id ? Number(lottery.id) : null;
    this.importeJugado = this.getDecimoPrice(lottery);
    this.result = null;
    this.errorMessage = null;
  }

  volverASeleccionarSorteo() {
    this.selectedLottery = null;
    this.numero = '';
    this.result = null;
    this.errorMessage = null;
  }

  goBack() {
    if (this.cameFromResultados) {
      const rol = localStorage.getItem('rolActual');
      const resultadosUrl = rol === 'vendedor'
        ? '/tabs/vendedor-tab4'
        : rol === 'gestor'
          ? '/tabs/gestor-tab4'
          : '/tabs/tab4';
      void this.router.navigateByUrl(resultadosUrl);
      return;
    }
    if (this.selectedLottery) {
      this.volverASeleccionarSorteo();
      return;
    }
    if (window.history.length > 1) {
      this.location.back();
      return;
    }
    void this.router.navigateByUrl(this.authService.getHomeTabHref());
  }

  cerrarModalComprobacion() {
    this.mostrarModalComprobacion = false;
  }

  getImageUrl(imagePath: string | null | undefined): string {
    if (!imagePath) return '';
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) return imagePath;
    const base = this.apiUrl.replace(/\/api\/?$/, '');
    const normalized = imagePath.replace(/^storage\/?/, '');
    return encodeURI(`${base}/uploads/${normalized}`);
  }

  getDecimoModalImage(): string {
    if (this.selectedLottery?.image) {
      return this.getImageUrl(this.selectedLottery.image);
    }
    return 'assets/decimo-general.jpg';
  }

  onModalImageError(event: Event) {
    const img = event.target as HTMLImageElement | null;
    if (img && !img.src.includes('decimo-general.jpg')) {
      img.src = 'assets/decimo-general.jpg';
    }
  }

  formatEuroEs(val: number): string {
    return Number(val || 0).toLocaleString('es-ES', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  comprobar() {
    this.errorMessage = null;
    this.result = null;
    this.sorteoDropdownOpen = false;

    if (!this.selectedLottery?.id) {
      this.errorMessage = 'Selecciona un sorteo.';
      return;
    }
    const num = String(this.numero ?? '').trim().replace(/\D/g, '');
    if (num === '' || num.length > 5) {
      this.errorMessage = 'Introduce un número válido (0-99999).';
      return;
    }
    const n = parseInt(num, 10);
    if (isNaN(n) || n < 0 || n > 99999) {
      this.errorMessage = 'El número debe estar entre 0 y 99999.';
      return;
    }

    this.numeroComprobadoStr = String(n).padStart(5, '0');
    this.loading = true;
    const body = {
      lottery_id: this.selectedLottery.id,
      start_range: n,
      end_range: n,
      page: 1,
      per_page: 100,
      sort_order: 'desc',
      premio_al_decimo: true
    };

    this.http.post<{
      success: boolean;
      results: Array<{ number: number; total_prize: number; prizes: Array<{ category: string; amount: number; type?: string }> }>;
      message?: string;
    }>(`${this.apiUrl}/scrutiny/generate`, body).subscribe({
      next: (res) => {
        this.loading = false;
        if (res.success && res.results && res.results.length > 0) {
          this.result = res.results[0];
        } else {
          this.result = { number: n, total_prize: 0, prizes: [] };
        }
        this.mostrarModalComprobacion = true;
      },
      error: (err) => {
        this.loading = false;
        const msg = err?.error?.message || err?.message || 'Error al comprobar el número.';
        this.errorMessage = msg;
      }
    });
  }
}
