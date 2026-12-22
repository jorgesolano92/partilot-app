import { Component, OnInit, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { NavController } from '@ionic/angular';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { AuthService } from '../core/services/auth.service';
import { BiometricService } from '../core/services/biometric.service';
import { AppWarmupService } from '../core/services/app-warmup.service';
import {
  esUrlComprobacionParticipacion,
  queryParamsDesdeDeepLink,
} from '../core/utils/participation-deeplink.util';

@Component({
  selector: 'app-splash',
  templateUrl: './splash.page.html',
  styleUrls: ['./splash.page.scss'],
  standalone: false,
})
export class SplashPage implements OnInit, OnDestroy {
  showSpinner = true;
  showWelcomeButtons = false;
  private destroyed = false;

  constructor(
    private router: Router,
    private navCtrl: NavController,
    private authService: AuthService,
    private biometricService: BiometricService,
    private appWarmupService: AppWarmupService
  ) {}

  async ngOnInit(): Promise<void> {
    this.biometricService.restoreUnlockAfterProcessRestart();
    const isLoggedIn = this.authService.isLoggedIn();
    const hydrationPromise = this.appWarmupService.waitForHydration(isLoggedIn);

    if (Capacitor.isNativePlatform()) {
      const handled = await this.tryHandleColdStartDeepLink();
      if (handled) {
        return;
      }
    }

    // Mínimo 2.2s para completar el fade-in de 2s del logo mientras hidrata en paralelo (máx 3s)
    const minSplashDelay = new Promise<void>((resolve) => setTimeout(resolve, 2200));
    const safetyTimeout = new Promise<void>((resolve) => setTimeout(resolve, 3000));

    await Promise.all([
      minSplashDelay,
      Promise.race([hydrationPromise, safetyTimeout]),
    ]);

    if (!this.destroyed) {
      this.navigateAfterSplash();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  goToLogin(): void {
    this.navCtrl.navigateForward('/login', { animated: true });
  }

  goToRegister(): void {
    this.navCtrl.navigateForward('/registro', { animated: true });
  }

  private navigateAfterSplash(): void {
    const path = (this.router.url || '').split('?')[0];
    if (path !== '' && path !== '/') {
      return;
    }

    if (this.authService.isLoggedIn()) {
      if (this.biometricService.mustShowBiometricGate()) {
        this.router.navigate(['/biometric-unlock'], { replaceUrl: true });
        return;
      }
      this.authService.navigateToDefaultHome();
    } else {
      // Usuario no autenticado: mantener pantalla de bienvenida con Accede / Regístrate
      this.showSpinner = false;
      setTimeout(() => {
        if (!this.destroyed) {
          this.showWelcomeButtons = true;
        }
      }, 200);
    }
  }

  /** Arranque en frío desde QR / App Link (antes del redirect automático a login). */
  private async tryHandleColdStartDeepLink(): Promise<boolean> {
    try {
      const launch = await App.getLaunchUrl();
      const url = launch?.url;
      if (!url || !esUrlComprobacionParticipacion(url)) {
        return false;
      }

      if (this.authService.isLoggedIn()) {
        const queryParams = queryParamsDesdeDeepLink(url);
        if (queryParams) {
          await this.router.navigate(['/tabs/comprobar-participacion'], {
            queryParams,
            replaceUrl: true,
          });
          return true;
        }
      }

      await this.router.navigate(['/registro'], { replaceUrl: true });
      return true;
    } catch {
      return false;
    }
  }
}
