import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { AuthService } from '../core/services/auth.service';
import { LegalService, LegalClientConfig } from '../core/services/legal.service';
import { isAtLeastAge, MIN_GAMBLING_AGE } from '../core/utils/age.util';

@Component({
  selector: 'app-registro',
  templateUrl: './registro.page.html',
  styleUrls: ['./registro.page.scss'],
  standalone: false,
})
export class RegistroPage implements OnInit {
  email = '';
  password = '';
  readonly minPasswordLength = 8;
  fechaNacimiento = '';
  fechaNacimientoLabel = '';
  isDateOpen = false;
  readonly defaultBirthDate = '1995-01-01';
  readonly maxBirthDate = new Date().toISOString().slice(0, 10);
  aceptarCondiciones = false;
  loading = false;
  showPassword = false;
  errorMessage = '';
  legalConfig: LegalClientConfig | null = null;
  legalConfigLoaded = false;

  constructor(
    private router: Router,
    private alertController: AlertController,
    public authService: AuthService,
    private legalService: LegalService
  ) {}

  ngOnInit() {
    this.legalService.getClientConfig().subscribe((config) => {
      this.legalConfig = config;
      this.legalConfigLoaded = true;
    });
  }

  ionViewDidEnter() {
    if (this.authService.isLoggedIn()) {
      this.authService.navigateToDefaultHome('/tabs/tab3');
    }
  }

  get canSubmit(): boolean {
    return (
      !this.loading &&
      this.aceptarCondiciones &&
      !!this.email.trim() &&
      !!this.password &&
      !!this.fechaNacimiento
    );
  }

  togglePassword() {
    this.showPassword = !this.showPassword;
  }

  clearError() {
    this.errorMessage = '';
  }

  openDateModal() {
    this.isDateOpen = true;
  }

  onDateChange(event: CustomEvent) {
    const raw = event?.detail?.value;
    if (!raw) {
      return;
    }
    const isoDate = String(raw).slice(0, 10);
    this.fechaNacimiento = isoDate;
    const [year, month, day] = isoDate.split('-');
    this.fechaNacimientoLabel = year && month && day ? `${day}/${month}/${year}` : isoDate;
    this.clearError();
    this.isDateOpen = false;
  }

  async onSubmit() {
    if (!this.email.trim()) {
      this.errorMessage = 'Introduce el email de acceso';
      return;
    }
    if (!this.password) {
      this.errorMessage = 'Introduce la contraseña';
      return;
    }
    if (this.password.length < this.minPasswordLength) {
      this.errorMessage = `La contraseña debe tener al menos ${this.minPasswordLength} caracteres`;
      return;
    }
    if (!this.fechaNacimiento) {
      this.errorMessage = 'Introduce tu fecha de nacimiento';
      return;
    }
    if (!isAtLeastAge(this.fechaNacimiento, MIN_GAMBLING_AGE)) {
      this.errorMessage = `Debes tener al menos ${MIN_GAMBLING_AGE} años para registrarte en PARTILOT`;
      return;
    }
    if (!this.aceptarCondiciones) {
      this.errorMessage = 'Debes aceptar las Condiciones de uso';
      return;
    }

    this.loading = true;
    this.authService.register(this.email, this.password, this.fechaNacimiento).subscribe({
      next: (response) => {
        this.loading = false;
        if (!response?.success || !response?.token) {
          void this.mostrarAlerta(
            'Registro incompleto',
            'Tu cuenta puede haberse creado, pero no se inició la sesión. Prueba a acceder con tu email y contraseña.'
          );
          this.router.navigate(['/login'], { replaceUrl: true });
          return;
        }
        void this.router.navigate(['/biometric-setup'], {
          replaceUrl: true,
          state: { email: this.email.trim(), password: this.password },
        });
      },
      error: (err) => {
        this.loading = false;
        const errors = err.error?.errors as Record<string, string[]> | undefined;
        const message =
          err.error?.message ||
          (errors
            ? ([] as string[]).concat(...Object.values(errors)).join(' ')
            : 'Error al registrar. Intenta de nuevo.');
        this.errorMessage = message;
      },
    });
  }

  irALogin() {
    this.router.navigate(['/login']);
  }

  verCondiciones(event: Event) {
    event.preventDefault();
    event.stopPropagation();
    this.router.navigate(['/condiciones-legales']);
  }

  private async mostrarAlerta(header: string, message: string) {
    const alert = await this.alertController.create({
      header,
      message,
      buttons: ['OK'],
    });
    await alert.present();
  }
}
