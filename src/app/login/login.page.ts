import { Component } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { BiometryType } from '@aparajita/capacitor-biometric-auth';
import { AuthService } from '../core/services/auth.service';
import { AlertController } from '@ionic/angular';
import { BiometricService } from '../core/services/biometric.service';
import { toVisibleCopy } from '../core/utils/visible-copy';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: false,
})
export class LoginPage {
  email = '';
  password = '';
  returnUrl = '/tabs';
  loading = false;
  showPassword = false;
  errorMessage = '';
  shakeError = false;
  biometricReady = false;
  biometricEnabled = false;
  biometricIcon = 'finger-print-outline';
  /** Face ID solo en iOS con biometría facial; Android siempre huella. */
  isFaceBiometric = false;
  /** Tras pulsar cara/huella sin biometría activa, el login con contraseña la activa. */
  private activateBiometricAfterPassword = false;

  constructor(
    public authService: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    private alertController: AlertController,
    private biometricService: BiometricService
  ) {
    const returnUrl = this.route.snapshot.queryParams['returnUrl'];
    this.returnUrl = returnUrl || '/tabs';
  }

  ionViewDidEnter() {
    if (!this.authService.isLoggedIn()) return;
    if (this.biometricService.mustShowBiometricGate()) {
      this.router.navigate(['/biometric-unlock'], {
        replaceUrl: true,
        queryParams: { returnUrl: this.returnUrl || '/tabs' },
      });
      return;
    }
    this.navigateByRole();
  }

  async ionViewWillEnter() {
    this.biometricReady = await this.biometricService.isBiometryAvailable();
    this.biometricEnabled = this.biometricService.isBiometricEnabled();
    this.biometricIcon = await this.biometricService.getBiometricIconName();
    if (Capacitor.getPlatform() === 'android') {
      this.isFaceBiometric = false;
      this.biometricIcon = 'finger-print-outline';
    } else {
      const type = await this.biometricService.getBiometryType();
      this.isFaceBiometric =
        type === BiometryType.faceId || type === BiometryType.faceAuthentication;
    }
  }

  private navigateByRole() {
    this.authService.navigateToDefaultHome(this.returnUrl);
  }

  togglePassword() {
    this.showPassword = !this.showPassword;
  }

  clearError() {
    this.errorMessage = '';
  }

  private triggerError(message: string) {
    this.errorMessage = message;
    this.shakeError = false;
    requestAnimationFrame(() => {
      this.shakeError = true;
      setTimeout(() => {
        this.shakeError = false;
      }, 450);
    });
  }

  recordarPassword() {
    void this.router.navigate(['/recuperar-contrasena'], {
      state: { email: this.email.trim() },
    });
  }

  async loginBiometrico() {
    if (this.loading) return;
    if (!this.biometricEnabled) {
      this.activateBiometricAfterPassword = true;
      await this.mostrarAlerta('Acceso biométrico', 'Introduce el usuario y la contraseña');
      return;
    }
    const biometricToken = await this.biometricService.getBiometricToken();
    if (!biometricToken) {
      this.activateBiometricAfterPassword = true;
      await this.mostrarAlerta('Acceso biométrico', 'Introduce el usuario y la contraseña para activar el acceso biométrico.');
      return;
    }
    const authorized = await this.biometricService.authenticate();
    if (!authorized) return;

    this.loading = true;
    this.authService.loginWithBiometricToken(biometricToken).subscribe({
      next: async (response) => {
        this.loading = false;
        if (response.success && response.token) {
          await this.authService.persistBiometricAccessIfEnabled();
          this.biometricService.markBiometricUnlockSessionOk();
          this.navigateByRole();
        } else {
          await this.mostrarAlerta('Error', toVisibleCopy(response.message) || 'No se pudo iniciar sesión biométrica.');
        }
      },
      error: async (err) => {
        this.loading = false;
        if (err.status === 401) {
          await this.biometricService.clearBiometricToken();
          this.biometricEnabled = false;
          await this.mostrarAlerta('Sesión caducada', 'Tu acceso biométrico ha caducado. Inicia sesión con tu contraseña para renovarlo.');
          return;
        }
        const message = toVisibleCopy(err.error?.message) || 'Error de conexión. Verifica la URL de la API.';
        await this.mostrarAlerta('Error', message);
      },
    });
  }

  irARegistro() {
    this.router.navigate(['/registro']);
  }

  async onSubmit() {
    const hasEmail = !!this.email.trim();
    const hasPassword = !!this.password;

    if (!hasEmail && !hasPassword) {
      this.triggerError('Introduce el usuario y la contraseña');
      return;
    }
    if (!hasEmail) {
      this.triggerError('Introduce el usuario');
      return;
    }
    if (!hasPassword) {
      this.triggerError('Introduce la contraseña');
      return;
    }

    this.loading = true;
    // Usar loginUsuario que determina automáticamente el rol del usuario
    this.authService.loginUsuario(this.email, this.password).subscribe({
      next: async (response) => {
        this.loading = false;
        if (response.success) {
          await this.continuarTrasLoginConPassword(!!response.token);
        } else {
          this.triggerError(toVisibleCopy(response.message) || 'Email o contraseña incorrectos');
        }
      },
      error: async (err) => {
        this.loading = false;
        if (err.error?.deletion_reactivable) {
          await this.ofrecerReactivacion(err.error?.deletion_scheduled_at);
          return;
        }
        if (err.status === 0) {
          this.triggerError('No se pudo conectar con el servidor. Comprueba tu conexión.');
          return;
        }
        const message = toVisibleCopy(err.error?.message) || 'Email o contraseña incorrectos.';
        this.triggerError(message);
      }
    });
  }

  private async ofrecerReactivacion(scheduledAt?: string | null) {
    const fecha = scheduledAt ? new Date(scheduledAt).toLocaleDateString('es-ES') : null;
    const alert = await this.alertController.create({
      header: 'Cuenta en proceso de baja',
      message: fecha
        ? `Solicitaste eliminar tu cuenta. Se borrará definitivamente el ${fecha}. ¿Quieres reactivarla?`
        : 'Solicitaste eliminar tu cuenta. ¿Quieres reactivarla?',
      buttons: [
        { text: 'No', role: 'cancel' },
        {
          text: 'Reactivar cuenta',
          handler: () => {
            this.reactivarCuenta();
          },
        },
      ],
    });
    await alert.present();
  }

  private reactivarCuenta() {
    this.loading = true;
    this.authService.cancelAccountDeletion(this.email.trim(), this.password).subscribe({
      next: () => {
        this.loading = false;
        this.onSubmit();
      },
      error: async (err) => {
        this.loading = false;
        await this.mostrarAlerta('Error', toVisibleCopy(err.error?.message) || 'No se pudo reactivar la cuenta.');
      },
    });
  }

  private async continuarTrasLoginConPassword(hasToken: boolean): Promise<void> {
    if (this.biometricReady && hasToken && this.activateBiometricAfterPassword) {
      this.activateBiometricAfterPassword = false;
      await this.activarBiometriaTrasLogin();
      this.navigateByRole();
      return;
    }
    this.activateBiometricAfterPassword = false;

    if (this.biometricReady && hasToken && this.biometricEnabled) {
      await this.authService.persistBiometricAccessIfEnabled();
      this.navigateByRole();
      return;
    }

    if (
      this.biometricReady &&
      hasToken &&
      !this.biometricEnabled &&
      !this.biometricService.hasBeenOfferedBiometricSetup()
    ) {
      void this.router.navigate(['/biometric-setup'], {
        replaceUrl: true,
        queryParams: { returnUrl: this.returnUrl || '/tabs' },
      });
      return;
    }

    this.navigateByRole();
  }

  private async activarBiometriaTrasLogin(): Promise<void> {
    this.biometricService.markBiometricSetupOffered();
    this.biometricService.setBiometricEnabled(true);
    const ok = await this.biometricService.authenticate();
    if (!ok) {
      this.biometricService.setBiometricEnabled(false);
      this.biometricEnabled = false;
      return;
    }
    this.biometricEnabled = true;
    await this.authService.persistBiometricAccessIfEnabled();
    this.biometricService.markBiometricUnlockSessionOk();
  }

  private async mostrarAlerta(header: string, message: string) {
    const alert = await this.alertController.create({
      header,
      message,
      buttons: ['OK']
    });
    await alert.present();
  }
}
