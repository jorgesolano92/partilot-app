import { Component, OnInit, AfterViewInit, OnDestroy, ElementRef } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { AuthService } from '../core/services/auth.service';
import { RoleSwitchService } from '../core/services/role-switch.service';

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  standalone: false,
})
export class TabsPage implements OnInit, AfterViewInit, OnDestroy {

  rolActual: 'usuario' | 'vendedor' | 'gestor' = 'usuario';
  pillTransform = 'translate3d(0, 0, 0)';
  pillReady = false;
  isWhiteSheetRoute = false;
  private lastActiveTab: string | null = null;
  private rolAnterior: string = '';
  private intervalId: any;
  private routerSubscription: Subscription | null = null;
  private resizeHandler = () => this.updateActivePill();

  constructor(
    private router: Router,
    private hostRef: ElementRef<HTMLElement>,
    public authService: AuthService,
    private roleSwitchService: RoleSwitchService
  ) {}

  ngOnInit() {
    this.detectarRol();
    this.updateWhiteSheetRoute();
    this.rolAnterior = this.rolActual;
    
    // Escuchar cambios en localStorage para detectar cambios de rol (solo funciona entre pestañas)
    window.addEventListener('storage', () => {
      this.detectarRol();
    });
    
    // Verificar cambios de rol periódicamente (para cambios en la misma pestaña)
    this.intervalId = setInterval(() => {
      this.detectarRol();
      // Si el rol cambió, forzar actualización
      if (this.rolAnterior !== this.rolActual) {
        this.rolAnterior = this.rolActual;
        // Forzar detección de cambios de Angular
        setTimeout(() => {
          // Esto fuerza a Angular a detectar el cambio
        }, 0);
      }
    }, 500); // Verificar cada 500ms
    
    // También escuchar cambios de ruta
    this.routerSubscription = this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe(() => {
      this.detectarRol();
      this.updateWhiteSheetRoute();
      this.schedulePillUpdate();
    });

    window.addEventListener('resize', this.resizeHandler);
  }

  ngAfterViewInit() {
    this.schedulePillUpdate();
  }

  ngOnDestroy() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
    if (this.routerSubscription) {
      this.routerSubscription.unsubscribe();
    }
    window.removeEventListener('resize', this.resizeHandler);
  }

  onTabChange() {
    this.updateWhiteSheetRoute();
    this.schedulePillUpdate();
  }

  private updateWhiteSheetRoute() {
    const url = this.router.url || '';
    const isHome = /\/tabs\/(tab3|vendedor-tab3|gestor-tab3)(?:\/|\?|$)/.test(url);
    this.isWhiteSheetRoute = url.includes('/tabs/') && !isHome;
  }

  private schedulePillUpdate() {
    requestAnimationFrame(() => {
      this.updateActivePill();
      setTimeout(() => this.updateActivePill(), 40);
    });
  }

  private updateActivePill() {
    const tabBar = this.hostRef.nativeElement.querySelector('ion-tab-bar.tab-box') as HTMLElement | null;
    if (!tabBar) {
      this.pillReady = false;
      return;
    }

    const buttons = Array.from(tabBar.querySelectorAll('ion-tab-button')) as HTMLElement[];
    const selectedBtn = tabBar.querySelector('ion-tab-button.tab-selected') as HTMLElement | null;

    let targetBtn: HTMLElement | null = selectedBtn;
    if (selectedBtn) {
      this.lastActiveTab = selectedBtn.getAttribute('tab');
      buttons.forEach(btn => btn.classList.remove('tab-pill-active'));
    } else {
      const homeTab = this.rolActual === 'vendedor'
        ? 'vendedor-tab3'
        : this.rolActual === 'gestor'
          ? 'gestor-tab3'
          : 'tab3';
      const sorteosTab = this.rolActual === 'vendedor'
        ? 'vendedor-tab4'
        : this.rolActual === 'gestor'
          ? 'gestor-tab4'
          : 'tab4';
      const isComprobarManual = (this.router.url || '').includes('/tabs/comprobar-numero');
      const fallbackTab = isComprobarManual ? sorteosTab : (this.lastActiveTab || homeTab);
      targetBtn = (tabBar.querySelector(`ion-tab-button[tab="${fallbackTab}"]`) as HTMLElement | null)
        || (tabBar.querySelector(`ion-tab-button[tab="${homeTab}"]`) as HTMLElement | null);
      buttons.forEach(btn => btn.classList.toggle('tab-pill-active', btn === targetBtn));
    }

    if (!targetBtn) {
      this.pillReady = false;
      return;
    }

    const centerX = targetBtn.offsetLeft + targetBtn.offsetWidth / 2 - 32;
    this.pillTransform = `translate3d(${Math.round(centerX)}px, 0, 0)`;
    this.pillReady = true;
  }

  ionViewWillEnter() {
    // Detectar rol cada vez que se entra a la vista
    this.detectarRol();
    this.schedulePillUpdate();
  }

  detectarRol() {
    const canSeller = this.authService.canSeller();
    const canManager = this.authService.canManager();
    const rolGuardado = localStorage.getItem('rolActual');

    if (rolGuardado) {
      this.rolActual = rolGuardado as 'usuario' | 'vendedor' | 'gestor';
      if (this.rolActual === 'vendedor' && !canSeller) {
        this.rolActual = 'usuario';
        localStorage.setItem('rolActual', 'usuario');
        localStorage.setItem('esVendedor', 'false');
      } else if (this.rolActual === 'gestor' && !canManager) {
        this.rolActual = canSeller ? 'vendedor' : 'usuario';
        localStorage.setItem('rolActual', this.rolActual);
        localStorage.setItem('esVendedor', canSeller ? 'true' : 'false');
      }
    } else {
      if (canManager) {
        this.rolActual = 'gestor';
        localStorage.setItem('rolActual', 'gestor');
        localStorage.setItem('esVendedor', 'false');
      } else if (canSeller) {
        this.rolActual = 'vendedor';
        localStorage.setItem('rolActual', 'vendedor');
        localStorage.setItem('esVendedor', 'true');
      } else {
        this.rolActual = 'usuario';
        localStorage.setItem('rolActual', 'usuario');
        localStorage.setItem('esVendedor', 'false');
      }
    }

    this.redirigirSiRutaNoCorrespondeAlPerfil();
  }

  /**
   * Si estás logueado como vendedor no puedes ver tabs de usuario y viceversa.
   */
  private redirigirSiRutaNoCorrespondeAlPerfil() {
    if (!this.authService.isLoggedIn()) return;

    const ruta = this.router.url;
    const enTabUsuario = /\/tabs\/(tab[1-5])(?:\/|$)/.test(ruta);
    const enTabVendedor = /\/tabs\/vendedor-tab/.test(ruta);
    const enTabGestor = /\/tabs\/gestor-tab/.test(ruta);

    if (this.rolActual === 'vendedor' && enTabUsuario) {
      this.router.navigate(['/tabs/vendedor-tab3'], { replaceUrl: true });
      return;
    }
    if (this.rolActual === 'usuario' && (enTabVendedor || enTabGestor)) {
      this.router.navigate(['/tabs/tab3'], { replaceUrl: true });
      return;
    }
    if (this.rolActual === 'gestor' && (enTabUsuario || enTabVendedor)) {
      this.router.navigate(['/tabs/gestor-tab3'], { replaceUrl: true });
      return;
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

  esVendedor(): boolean {
    return this.rolActual === 'vendedor';
  }

  esGestor(): boolean {
    return this.rolActual === 'gestor';
  }

  /** Solo mostrar opción Vendedor si está en tabla sellers. */
  puedeVerVendedor(): boolean {
    return this.authService.canSeller();
  }

  /** Solo mostrar opción Gestor si está en tabla managers. */
  puedeVerGestor(): boolean {
    return this.authService.canManager();
  }

}
