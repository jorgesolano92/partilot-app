import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertController, NavController } from '@ionic/angular';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-recuperar-contrasena',
  templateUrl: './recuperar-contrasena.page.html',
  styleUrls: ['./recuperar-contrasena.page.scss'],
  standalone: false,
})
export class RecuperarContrasenaPage implements OnInit {
  step: 'solicitar' | 'restablecer' = 'solicitar';
  email = '';
  token = '';
  password = '';
  passwordConfirm = '';
  showPassword = false;
  loading = false;
  errorMessage = '';
  infoMessage = '';

  constructor(
    private http: HttpClient,
    private route: ActivatedRoute,
    private router: Router,
    private navCtrl: NavController,
    private alertController: AlertController
  ) {
    const state = this.router.getCurrentNavigation()?.extras?.state as { email?: string } | undefined;
    if (state?.email) {
      this.email = state.email;
    }
  }

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      const emailParam = typeof params['email'] === 'string' ? params['email'].trim() : '';
      const tokenParam = typeof params['token'] === 'string' ? params['token'].trim() : '';

      if (emailParam) {
        this.email = emailParam;
      }
      if (tokenParam) {
        this.token = tokenParam;
        this.errorMessage = '';
        this.infoMessage = 'Introduce tu nueva contraseña para completar el restablecimiento.';
        this.step = 'restablecer';
      }
    });
  }

  goBack(): void {
    this.navCtrl.back();
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  clearMessages(): void {
    this.errorMessage = '';
  }

  goToResetStep(): void {
    if (!this.email.trim()) {
      this.errorMessage = 'Introduce primero tu email de acceso';
      return;
    }
    this.errorMessage = '';
    this.infoMessage = 'Introduce el código que recibiste por correo y tu nueva contraseña.';
    this.step = 'restablecer';
  }

  onRequestReset(): void {
    if (!this.email.trim()) {
      this.errorMessage = 'Introduce tu email de acceso';
      return;
    }

    this.loading = true;
    this.errorMessage = '';

    this.http
      .post<{ success?: boolean; message?: string }>(`${environment.apiUrl}/auth/password/forgot`, {
        email: this.email.trim(),
      })
      .subscribe({
        next: (res) => {
          this.loading = false;
          this.infoMessage =
            res?.message ||
            'Si existe una cuenta con ese email, recibirás un correo con el código para restablecer la contraseña.';
          this.step = 'restablecer';
        },
        error: (err) => {
          this.loading = false;
          this.errorMessage = err?.error?.message || 'No se pudo procesar la solicitud. Inténtalo de nuevo.';
        },
      });
  }

  onResetPassword(): void {
    if (!this.email.trim()) {
      this.errorMessage = 'Falta el email de la cuenta. Vuelve al paso anterior e introdúcelo.';
      return;
    }
    if (!this.token.trim()) {
      this.errorMessage = 'Introduce el código o token recibido';
      return;
    }
    if (!this.password || this.password.length < 8) {
      this.errorMessage = 'La nueva contraseña debe tener al menos 8 caracteres';
      return;
    }
    if (this.password !== this.passwordConfirm) {
      this.errorMessage = 'Las contraseñas no coinciden';
      return;
    }

    this.loading = true;
    this.errorMessage = '';

    this.http
      .post<{ success?: boolean; message?: string }>(`${environment.apiUrl}/auth/password/reset`, {
        email: this.email.trim(),
        token: this.token.trim(),
        password: this.password,
        password_confirmation: this.passwordConfirm,
      })
      .subscribe({
        next: async (res) => {
          this.loading = false;
          const alert = await this.alertController.create({
            header: 'Contraseña actualizada',
            message: res?.message || 'Ya puedes iniciar sesión con tu nueva contraseña.',
            buttons: [
              {
                text: 'Acceder',
                handler: () => {
                  void this.router.navigate(['/login'], { replaceUrl: true });
                },
              },
            ],
          });
          await alert.present();
        },
        error: (err) => {
          this.loading = false;
          this.errorMessage = err?.error?.message || 'El código no es válido o ha caducado.';
        },
      });
  }
}
