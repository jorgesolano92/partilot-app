import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, of } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { LotteryService } from './lottery.service';
import { CarteraService } from './cartera.service';
import { LocalCacheService } from './local-cache.service';

interface CacheSyncMeta {
  version: string;
  since: string;
}

interface SyncStatusResponse {
  success: boolean;
  server_time: string;
  authenticated: boolean;
  results_version?: string;
  wallet_version?: string;
  historial_version?: string;
  notifications_unread?: number;
}

const CACHE_KEYS = {
  RESULTS_DATA: 'cache_results_data',
  RESULTS_META: 'cache_results_meta',
  WALLET_DATA: 'cache_wallet_data',
  WALLET_META: 'cache_wallet_meta',
  HISTORIAL_DATA: 'cache_historial_data',
  HISTORIAL_META: 'cache_historial_meta',
} as const;

@Injectable({
  providedIn: 'root',
})
export class AppWarmupService {
  private readonly apiUrl = environment.apiUrl;

  private hydrationPromise: Promise<void> | null = null;
  private cachedResults: any[] | null = null;
  private cachedParticipations: any[] | null = null;
  private cachedHistorial: any[] | null = null;
  private cachedLegalHtml: Record<string, string> = {};

  private readonly legalAssetPaths: Record<string, string> = {
    'terminos-y-condiciones': 'assets/legal/terminos-y-condiciones.html',
    'politica-de-privacidad': 'assets/legal/politica-de-privacidad.html',
    'aviso-legal': 'assets/legal/aviso-legal.html',
  };

  private readonly criticalAssets = [
    'assets/logo.svg',
    'assets/logo_menu.svg',
    'assets/lottery.svg',
    'assets/decimo-general.jpg',
    'assets/shapes.svg',
    'assets/face_id.svg',
    'assets/menu/home.svg',
    'assets/menu/home_s.svg',
    'assets/menu/cartera.svg',
    'assets/menu/cartera_s.svg',
    'assets/menu/escaner.svg',
    'assets/menu/escaner_s.svg',
    'assets/menu/sorteos.svg',
    'assets/menu/sorteos_s.svg',
    'assets/menu/historial.svg',
    'assets/menu/historial_s.svg',
    'assets/images/cartera.png',
    'assets/images/participaciones.png',
    'assets/images/escaner.png',
    'assets/images/venta.png',
    'assets/images/pago.png',
  ];

  constructor(
    private http: HttpClient,
    private lotteryService: LotteryService,
    private carteraService: CarteraService,
    private localCache: LocalCacheService
  ) {}

  /**
   * Hidrata en memoria assets, módulos lazy y datos persistidos en IndexedDB,
   * y sincroniza de forma incremental contra GET /api/app/sync-status.
   */
  waitForHydration(isLoggedIn: boolean): Promise<void> {
    if (this.hydrationPromise) {
      return this.hydrationPromise;
    }

    this.hydrationPromise = Promise.all([
      this.preloadImages(),
      this.preloadLegalDocs(),
      this.preloadRouteModules(isLoggedIn),
      this.hydrateAndSyncData(isLoggedIn),
    ]).then(() => undefined);

    return this.hydrationPromise;
  }

  getLegalHtml(slug: string): string | null {
    return this.cachedLegalHtml[slug] ?? null;
  }

  getCachedResults(): any[] | null {
    return this.cachedResults;
  }

  getCachedParticipations(): any[] | null {
    return this.cachedParticipations;
  }

  getCachedHistorial(): any[] | null {
    return this.cachedHistorial;
  }

  async setCachedResults(items: any[]): Promise<void> {
    this.cachedResults = items;
    await this.localCache.set(CACHE_KEYS.RESULTS_DATA, items);
  }

  async setCachedParticipations(items: any[]): Promise<void> {
    this.cachedParticipations = items;
    await this.localCache.set(CACHE_KEYS.WALLET_DATA, items);
  }

  async setCachedHistorial(items: any[]): Promise<void> {
    this.cachedHistorial = items;
    await this.localCache.set(CACHE_KEYS.HISTORIAL_DATA, items);
  }

  /**
   * Comprueba en servidor solo la sección indicada (?scope=wallet|historial|results)
   * y descarga únicamente si cambió su versión. Devuelve la lista actualizada si cambió, o null si sigue igual.
   */
  async syncSection(scope: 'wallet' | 'historial' | 'results'): Promise<{ changed: boolean; data: any[] | null }> {
    if (scope === 'results' && !this.cachedResults) {
      const local = await this.localCache.get<any[]>(CACHE_KEYS.RESULTS_DATA);
      if (Array.isArray(local)) this.cachedResults = local;
    } else if (scope === 'wallet' && !this.cachedParticipations) {
      const local = await this.localCache.get<any[]>(CACHE_KEYS.WALLET_DATA);
      if (Array.isArray(local)) this.cachedParticipations = local;
    } else if (scope === 'historial' && !this.cachedHistorial) {
      const local = await this.localCache.get<any[]>(CACHE_KEYS.HISTORIAL_DATA);
      if (Array.isArray(local)) this.cachedHistorial = local;
    }

    const status = await firstValueFrom(
      this.http
        .get<SyncStatusResponse>(`${this.apiUrl}/app/sync-status`, { params: { scope } })
        .pipe(
          timeout(1800),
          catchError(() => of(null))
        )
    );

    if (!status?.success) {
      return { changed: false, data: null };
    }

    if (scope === 'results') {
      const meta = await this.localCache.get<CacheSyncMeta>(CACHE_KEYS.RESULTS_META);
      if (this.cachedResults && meta && meta.version === status.results_version) {
        return { changed: false, data: this.cachedResults };
      }
      await this.syncResultsIncremental(status, meta);
      return { changed: true, data: this.cachedResults };
    }

    if (!status.authenticated) {
      return { changed: false, data: null };
    }

    if (scope === 'wallet') {
      const meta = await this.localCache.get<CacheSyncMeta>(CACHE_KEYS.WALLET_META);
      if (this.cachedParticipations && meta && meta.version === status.wallet_version) {
        return { changed: false, data: this.cachedParticipations };
      }
      await this.syncWalletIncremental(status, meta);
      return { changed: true, data: this.cachedParticipations };
    }

    const meta = await this.localCache.get<CacheSyncMeta>(CACHE_KEYS.HISTORIAL_META);
    if (this.cachedHistorial && meta && meta.version === status.historial_version) {
      return { changed: false, data: this.cachedHistorial };
    }
    await this.syncHistorialIncremental(status, meta);
    return { changed: true, data: this.cachedHistorial };
  }

  /**
   * Invalida las versiones locales de cartera e historial tras una acción del usuario
   * (digitalizar, regalar, aceptar/rechazar regalo, cobrar o donar).
   */
  async invalidateWalletAndHistorial(): Promise<void> {
    this.hydrationPromise = null;
    await this.localCache.clearKeys([CACHE_KEYS.WALLET_META, CACHE_KEYS.HISTORIAL_META]);
  }

  /**
   * Limpia datos privados del usuario en RAM e IndexedDB al cerrar sesión.
   * Mantiene resultados públicos de Lotería.
   */
  async clearUserCache(): Promise<void> {
    this.hydrationPromise = null;
    this.cachedParticipations = null;
    this.cachedHistorial = null;
    await this.localCache.clearKeys([
      CACHE_KEYS.WALLET_DATA,
      CACHE_KEYS.WALLET_META,
      CACHE_KEYS.HISTORIAL_DATA,
      CACHE_KEYS.HISTORIAL_META,
    ]);
  }

  private async hydrateAndSyncData(isLoggedIn: boolean): Promise<void> {
    // Fase 0: Hidratación instantánea desde IndexedDB a RAM (< 10 ms)
    const [resultsData, resultsMeta, walletData, walletMeta, historialData, historialMeta] = await Promise.all([
      this.localCache.get<any[]>(CACHE_KEYS.RESULTS_DATA),
      this.localCache.get<CacheSyncMeta>(CACHE_KEYS.RESULTS_META),
      isLoggedIn ? this.localCache.get<any[]>(CACHE_KEYS.WALLET_DATA) : Promise.resolve(null),
      isLoggedIn ? this.localCache.get<CacheSyncMeta>(CACHE_KEYS.WALLET_META) : Promise.resolve(null),
      isLoggedIn ? this.localCache.get<any[]>(CACHE_KEYS.HISTORIAL_DATA) : Promise.resolve(null),
      isLoggedIn ? this.localCache.get<CacheSyncMeta>(CACHE_KEYS.HISTORIAL_META) : Promise.resolve(null),
    ]);

    if (Array.isArray(resultsData)) {
      this.cachedResults = resultsData;
    }
    if (isLoggedIn && Array.isArray(walletData)) {
      this.cachedParticipations = walletData;
    }
    if (isLoggedIn && Array.isArray(historialData)) {
      this.cachedHistorial = historialData;
    }

    // Fase 1: Comprobación ligera en servidor (/api/app/sync-status)
    const status = await firstValueFrom(
      this.http.get<SyncStatusResponse>(`${this.apiUrl}/app/sync-status`).pipe(
        timeout(1800),
        catchError(() => of(null))
      )
    );

    if (!status?.success) {
      return;
    }

    if (typeof status.notifications_unread === 'number') {
      try {
        localStorage.setItem('notificaciones_unread_server', String(status.notifications_unread));
      } catch {
        // Ignorar
      }
    }

    const syncTasks: Array<Promise<void>> = [];

    // 1. Sincronizar Resultados solo si cambió results_version o no hay caché
    const needsResultsSync = !this.cachedResults || !resultsMeta || resultsMeta.version !== status.results_version;
    if (needsResultsSync) {
      syncTasks.push(this.syncResultsIncremental(status, resultsMeta));
    }

    // 2. Sincronizar Cartera e Historial solo si está logueado y cambió su versión
    if (isLoggedIn && status.authenticated) {
      const needsWalletSync = !this.cachedParticipations || !walletMeta || walletMeta.version !== status.wallet_version;
      if (needsWalletSync) {
        syncTasks.push(this.syncWalletIncremental(status, walletMeta));
      }

      const needsHistorialSync = !this.cachedHistorial || !historialMeta || historialMeta.version !== status.historial_version;
      if (needsHistorialSync) {
        syncTasks.push(this.syncHistorialIncremental(status, historialMeta));
      }
    }

    await Promise.all(syncTasks);
  }

  private async syncResultsIncremental(status: SyncStatusResponse, meta: CacheSyncMeta | null): Promise<void> {
    const canDelta = Boolean(this.cachedResults && meta?.since);
    const res = await firstValueFrom(
      this.lotteryService.getResults(canDelta ? meta!.since : null).pipe(
        timeout(2500),
        catchError(() => of(null))
      )
    );
    if (!Array.isArray(res)) return;

    const merged = canDelta ? this.mergeById(this.cachedResults || [], res, 'draw_date') : res;
    this.cachedResults = merged;
    await Promise.all([
      this.localCache.set(CACHE_KEYS.RESULTS_DATA, merged),
      status.results_version
        ? this.localCache.set(CACHE_KEYS.RESULTS_META, { version: status.results_version, since: status.server_time })
        : Promise.resolve(),
    ]);
    this.warmResultImages(merged);
  }

  private async syncWalletIncremental(status: SyncStatusResponse, meta: CacheSyncMeta | null): Promise<void> {
    const canDelta = Boolean(this.cachedParticipations && meta?.since);
    const res = await firstValueFrom(
      this.carteraService.getParticipations(undefined, canDelta ? meta!.since : null).pipe(
        timeout(2500),
        catchError(() => of(null))
      )
    );
    if (!res?.success || !Array.isArray(res.participations)) return;

    let nextList: any[];
    if (res.incremental && canDelta) {
      nextList = this.mergeById(this.cachedParticipations || [], res.participations);
      if (Array.isArray(res.active_ids)) {
        const activeSet = new Set(res.active_ids.map((id) => String(id)));
        nextList = nextList.filter((item) => activeSet.has(String(item.id)));
      }
    } else {
      nextList = res.participations;
    }

    this.cachedParticipations = nextList;
    await Promise.all([
      this.localCache.set(CACHE_KEYS.WALLET_DATA, nextList),
      status.wallet_version
        ? this.localCache.set(CACHE_KEYS.WALLET_META, {
            version: status.wallet_version,
            since: res.server_time || status.server_time,
          })
        : Promise.resolve(),
    ]);
    this.warmParticipationImages(nextList);
  }

  private async syncHistorialIncremental(status: SyncStatusResponse, meta: CacheSyncMeta | null): Promise<void> {
    const canDelta = Boolean(this.cachedHistorial && meta?.since);
    const res = await firstValueFrom(
      this.carteraService.getHistorial(undefined, canDelta ? meta!.since : null).pipe(
        timeout(2500),
        catchError(() => of(null))
      )
    );
    if (!res?.success || !Array.isArray(res.historial)) return;

    const nextList =
      res.incremental && canDelta
        ? this.mergeById(this.cachedHistorial || [], res.historial, 'fecha')
        : res.historial;

    this.cachedHistorial = nextList;
    await Promise.all([
      this.localCache.set(CACHE_KEYS.HISTORIAL_DATA, nextList),
      status.historial_version
        ? this.localCache.set(CACHE_KEYS.HISTORIAL_META, {
            version: status.historial_version,
            since: res.server_time || status.server_time,
          })
        : Promise.resolve(),
    ]);
  }

  private mergeById(existing: any[], incoming: any[], sortDescField?: string): any[] {
    const map = new Map<string, any>();
    for (const item of existing) {
      if (item?.id != null) map.set(String(item.id), item);
    }
    for (const item of incoming) {
      if (item?.id != null) map.set(String(item.id), item);
    }
    const merged = Array.from(map.values());
    if (sortDescField) {
      merged.sort((a, b) => {
        const va = a?.[sortDescField] ? new Date(a[sortDescField]).getTime() : 0;
        const vb = b?.[sortDescField] ? new Date(b[sortDescField]).getTime() : 0;
        return vb - va;
      });
    } else {
      merged.sort((a, b) => Number(b?.id ?? 0) - Number(a?.id ?? 0));
    }
    return merged;
  }

  private warmParticipationImages(items: any[]): void {
    const base = this.apiUrl.replace(/\/api\/?$/, '');
    const urls = new Set<string>();
    for (const p of items.slice(0, 30)) {
      const raw = p?.imagen || p?.image || p?.design_image;
      if (typeof raw === 'string' && raw.trim()) {
        const clean = raw.trim();
        if (clean.startsWith('http://') || clean.startsWith('https://')) {
          urls.add(clean);
        } else {
          urls.add(encodeURI(`${base}/storage/${clean.replace(/^storage\/?/, '')}`));
        }
      }
    }
    urls.forEach((url) => void this.localCache.warmImage(url));
  }

  private warmResultImages(items: any[]): void {
    const base = this.apiUrl.replace(/\/api\/?$/, '');
    const urls = new Set<string>();
    for (const lot of items.slice(0, 15)) {
      const raw = lot?.image;
      if (typeof raw === 'string' && raw.trim()) {
        const clean = raw.trim();
        if (clean.startsWith('http://') || clean.startsWith('https://')) {
          urls.add(clean);
        } else {
          urls.add(encodeURI(`${base}/uploads/${clean.replace(/^storage\/?/, '')}`));
        }
      }
    }
    urls.forEach((url) => void this.localCache.warmImage(url));
  }

  private preloadLegalDocs(): Promise<void> {
    const entries = Object.entries(this.legalAssetPaths);
    return Promise.all(
      entries.map(([slug, url]) =>
        fetch(url)
          .then((r) => (r.ok ? r.text() : null))
          .then((html) => {
            if (html) {
              this.cachedLegalHtml[slug] = html;
            }
          })
          .catch(() => undefined)
      )
    ).then(() => undefined);
  }

  private preloadImages(): Promise<void> {
    const tasks = this.criticalAssets.map(
      (src) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => {
            if (typeof img.decode === 'function') {
              img.decode().catch(() => undefined).finally(resolve);
            } else {
              resolve();
            }
          };
          img.onerror = () => resolve();
          img.src = src;
        })
    );

    return Promise.all(tasks).then(() => undefined);
  }

  private preloadRouteModules(isLoggedIn: boolean): Promise<void> {
    const loaders: Array<() => Promise<unknown>> = isLoggedIn
      ? [
          () => import('../../tabs/tabs.module'),
          () => import('../../cartera/cartera.module'),
          () => import('../../resultados/resultados.module'),
          () => import('../../escaner/escaner.module'),
          () => import('../../historial/historial.module'),
          () => import('../../notificaciones/notificaciones.module'),
        ]
      : [
          () => import('../../login/login.module'),
          () => import('../../registro/registro.module'),
          () => import('../../tabs/tabs.module'),
        ];

    return Promise.all(loaders.map((load) => load().catch(() => undefined))).then(() => undefined);
  }
}
