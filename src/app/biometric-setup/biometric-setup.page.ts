import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { BiometryType } from '@aparajita/capacitor-biometric-auth';
import { AuthService } from '../core/services/auth.service';
import { BiometricService } from '../core/services/biometric.service';

@Component({
  selector: 'app-biometric-setup',
  templateUrl: './biometric-setup.page.html',
  styleUrls: ['./biometric-setup.page.scss'],
  standalone: false,
})
export class BiometricSetupPage implements OnInit {
  biometryType: 'FACE_ID' | 'TOUCH_ID' = 'FACE_ID';
  loading = false;
  private pendingEmail = '';
  private pendingPassword = '';
  private returnUrl: string | null = null;

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private authService: AuthService,
    private biometricService: BiometricService
  ) {
    const returnUrl = this.route.snapshot.queryParams['returnUrl'];
    if (typeof returnUrl === 'string' && returnUrl.startsWith('/')) {
      this.returnUrl = returnUrl;
    }
    const state = this.router.getCurrentNavigation()?.extras?.state as
      | { email?: string; password?: string }
      | undefined;
    this.pendingEmail = state?.email || '';
    this.pendingPassword = state?.password || '';
  }

  async ngOnInit(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      this.biometryType = 'FACE_ID';
      return;
    }

    const available = await this.biometricService.isBiometryAvailable();
    if (!available) {
      this.finishSetup();
      return;
    }

    const type = await this.biometricService.getBiometryType();
    if (type === BiometryType.faceId || type === BiometryType.faceAuthentication) {
      this.biometryType = 'FACE_ID';
    } else {
      this.biometryType = 'TOUCH_ID';
    }
  }

  toggleBiometryTypeForDev(): void {
    if (!Capacitor.isNativePlatform()) {
      this.biometryType = this.biometryType === 'FACE_ID' ? 'TOUCH_ID' : 'FACE_ID';
    }
  }

  async enableBiometrics(): Promise<void> {
    if (this.loading) return;
    this.loading = true;

    try {
      if (Capacitor.isNativePlatform()) {
        const ok = await this.biometricService.authenticate();
        if (!ok) {
          this.loading = false;
          return;
        }
      }

      this.biometricService.setBiometricEnabled(true);
      this.biometricService.markBiometricSetupOffered();
      await this.authService.persistBiometricAccessIfEnabled();
      this.biometricService.markBiometricUnlockSessionOk();
      this.finishSetup();
    } finally {
      this.loading = false;
    }
  }

  skipSetup(): void {
    this.biometricService.setBiometricEnabled(false);
    this.biometricService.markBiometricSetupOffered();
    this.finishSetup();
  }

  private finishSetup(): void {
    this.authService.navigateToDefaultHome(this.returnUrl);
  }
}
