import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular';
import { finalize } from 'rxjs';
import { AuthService } from '../core/services/auth.service';
import { environment } from '../../environments/environment';
import { BiometricService } from '../core/services/biometric.service';
import { PushNotificationsService } from '../core/services/push-notifications.service';

@Component({
  selector: 'app-perfil',
  templateUrl: './perfil.page.html',
  styleUrls: ['./perfil.page.scss'],
  standalone: false,
})
export class PerfilPage implements OnInit {
  @ViewChild('avatarInput') avatarInput?: ElementRef<HTMLInputElement>;

  usuario: {
    nombre: string;
    correo: string;
    imagen: string | null;
  } = {
    nombre: 'Usuario',
    correo: '',
    imagen: null,
  };

  form = {
    name: '',
    last_name: '',
    last_name2: '',
    email: '',
    phone: '',
    birthday: '',
    nif_cif: '',
  };

  editMode = false;
  saving = false;
  biometricBusy = false;
  uploadingAvatar = false;
  dniLocked = false;
  isDateOpen = false;
  readonly defaultBirthDate = '1990-01-01';
  readonly maxBirthDate = new Date().toISOString().slice(0, 10);

  // Editor / recortador circular de foto de perfil (estilo Búho Lotero)
  mostrarEditorAvatar = false;
  cropImageSrc = '';
  cropZoom = 1;
  readonly cropMinZoom = 1;
  readonly cropMaxZoom = 3;
  cropPanX = 0;
  cropPanY = 0;
  private isDraggingCrop = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private initialPanX = 0;
  private initialPanY = 0;
  private readonly cropCircleSize = 220;

  usuarioImagenUrl: string | null = null;
  biometricReady = false;
  biometricEnabled = false;
  pushNotificationsEnabled = true;
  promoCampaignsEnabled = false;

  private readonly pushPrefKey = 'partilot_pref_push_notifications';
  private readonly promoPrefKey = 'partilot_pref_promo_campaigns';

  constructor(
    private router: Router,
    private alertController: AlertController,
    private toastController: ToastController,
    public authService: AuthService,
    private biometricService: BiometricService,
    private pushNotificationsService: PushNotificationsService
  ) {}

  async ngOnInit() {
    this.loadPreferences();
    this.hydrateFromUser(this.authService.getUser());

    if (this.authService.isLoggedIn()) {
      this.authService.getProfile().subscribe({
        next: (res) => {
          if (res?.success && res.user) {
            this.hydrateFromUser(res.user);
          }
        },
        error: () => {},
      });
    }

    this.biometricReady = await this.biometricService.isBiometryAvailable();
    this.biometricEnabled = this.biometricService.isBiometricEnabled();
  }

  private hydrateFromUser(user: any): void {
    if (!user) {
      return;
    }
    const rawName = (user.name || user.nombre || '').trim();
    const rawLast = (user.last_name || user.apellido || '').trim();
    const email = (user.email || user.correo || '').trim();
    const emailPrefix = email.split('@')[0].trim().toLowerCase();
    const isAutoEmailName = !rawLast && (!rawName || (emailPrefix && rawName.toLowerCase() === emailPrefix));

    const displayName = rawLast
      ? `${rawName} ${rawLast}`.trim()
      : isAutoEmailName
        ? 'Usuario'
        : rawName;

    this.usuario = {
      nombre: displayName,
      correo: email,
      imagen: user.image || user.imagen || null,
    };
    this.usuarioImagenUrl = this.buildUserImageUrl(this.usuario.imagen);

    const nifCif = (user.nif_cif || '').trim().toUpperCase();
    this.dniLocked = nifCif.length > 0;

    this.form = {
      name: isAutoEmailName ? '' : rawName,
      last_name: rawLast,
      last_name2: (user.last_name2 || '').trim(),
      email,
      phone: (user.phone || '').trim(),
      birthday: this.normalizeBirthday(user.birthday),
      nif_cif: nifCif,
    };

    if (user.push_notifications !== undefined && user.push_notifications !== null) {
      this.pushNotificationsEnabled = Boolean(user.push_notifications);
      localStorage.setItem(this.pushPrefKey, String(this.pushNotificationsEnabled));
    }
    if (user.promo_campaigns !== undefined && user.promo_campaigns !== null) {
      this.promoCampaignsEnabled = Boolean(user.promo_campaigns);
      localStorage.setItem(this.promoPrefKey, String(this.promoCampaignsEnabled));
    }
  }

  private normalizeBirthday(raw: string | null | undefined): string {
    if (!raw) return '';
    const trimmed = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
      const [d, m, y] = trimmed.split('/');
      return `${y}-${m}-${d}`;
    }
    return trimmed;
  }

  get birthdayLabel(): string {
    if (!this.form.birthday) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(this.form.birthday)) {
      const [y, m, d] = this.form.birthday.split('-');
      return `${d}/${m}/${y}`;
    }
    return this.form.birthday;
  }

  toggleEdit(): void {
    if (this.editMode) {
      this.hydrateFromUser(this.authService.getUser());
      this.editMode = false;
      return;
    }
    this.editMode = true;
  }

  openDateModal(): void {
    this.onLockedFieldTap('fecha de nacimiento');
  }

  onLockedFieldTap(campo: 'fecha de nacimiento' | 'DNI / NIF'): void {
    if (!this.editMode) {
      return;
    }
    if (campo === 'DNI / NIF' && !this.dniLocked) {
      return;
    }
    void this.presentRectificationAlert(campo);
  }

  private async presentRectificationAlert(campo: 'fecha de nacimiento' | 'DNI / NIF'): Promise<void> {
    const subject = encodeURIComponent('Solicitud de rectificación de datos personales');
    const alert = await this.alertController.create({
      header: 'Dato bloqueado',
      message: `Por motivos de seguridad y verificación, tu ${campo} no se puede modificar directamente desde la app. Si hay algún error, contacta con soporte.`,
      buttons: [
        { text: 'Cerrar', role: 'cancel' },
        {
          text: 'Contactar con soporte',
          handler: () => {
            window.location.href = `mailto:soporte@partilot.es?subject=${subject}`;
          },
        },
      ],
    });
    await alert.present();
  }

  /** Validación idéntica a App\Rules\SpanishDocument del panel (NIF/DNI, NIE y CIF). */
  private isValidSpanishDocument(value: string): boolean {
    const doc = value.trim().toUpperCase();
    if (!doc) return true;
    return this.validateNif(doc) || this.validateNie(doc) || this.validateCif(doc);
  }

  private validateNif(doc: string): boolean {
    if (!/^[0-9]{8}[TRWAGMYFPDXBNJZSQVHLCKE]$/.test(doc)) return false;
    const num = parseInt(doc.slice(0, 8), 10);
    const letters = 'TRWAGMYFPDXBNJZSQVHLCKE';
    return doc[8] === letters[num % 23];
  }

  private validateNie(doc: string): boolean {
    if (!/^[XYZ][0-9]{7}[TRWAGMYFPDXBNJZSQVHLCKE]$/.test(doc)) return false;
    const prefixMap: Record<string, string> = { X: '0', Y: '1', Z: '2' };
    const num = parseInt(prefixMap[doc[0]] + doc.slice(1, 8), 10);
    const letters = 'TRWAGMYFPDXBNJZSQVHLCKE';
    return doc[8] === letters[num % 23];
  }

  private validateCif(doc: string): boolean {
    if (!/^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$/.test(doc)) return false;
    const firstChar = doc[0];
    const numStr = doc.slice(1, 8);
    const control = doc[8];
    const letters = 'JABCDEFGHI';

    const checkStandard = this.cifControlDigit(numStr, [0, 2, 4, 6]);
    const validStandard = control === String(checkStandard) || control === letters[checkStandard];

    if (['A', 'B', 'E', 'H'].includes(firstChar)) {
      return control === String(checkStandard);
    }
    if (firstChar === 'G') {
      const checkAlt = this.cifControlDigit(numStr, [0, 2, 4]);
      const validAlt = control === String(checkAlt) || control === letters[checkAlt];
      return validStandard || validAlt;
    }
    return control === letters[checkStandard];
  }

  private cifControlDigit(numStr: string, doublePositions: number[]): number {
    let sum = 0;
    for (let i = 0; i < 7; i++) {
      const digit = parseInt(numStr[i], 10);
      if (doublePositions.includes(i)) {
        const doubled = digit * 2;
        sum += Math.floor(doubled / 10) + (doubled % 10);
      } else {
        sum += digit;
      }
    }
    return (10 - (sum % 10)) % 10;
  }

  saveProfile(): void {
    if (this.saving) return;

    const dniClean = this.form.nif_cif.trim().toUpperCase();
    if (!this.dniLocked && dniClean !== '' && !this.isValidSpanishDocument(dniClean)) {
      void this.showToast('El documento no es un NIF, NIE, DNI o CIF válido', 'danger');
      return;
    }

    const payload: {
      name?: string;
      last_name?: string;
      last_name2?: string;
      email?: string;
      phone?: string;
      nif_cif?: string;
    } = {
      name: this.form.name.trim(),
      last_name: this.form.last_name.trim(),
      last_name2: this.form.last_name2.trim(),
      email: this.form.email.trim(),
      phone: this.form.phone.trim(),
    };
    if (!this.dniLocked && dniClean !== '') {
      payload.nif_cif = dniClean;
    }

    this.saving = true;
    this.authService
      .updateProfile(payload)
      .pipe(finalize(() => (this.saving = false)))
      .subscribe({
        next: async (res) => {
          if (res?.success && res.user) {
            this.hydrateFromUser(res.user);
            this.editMode = false;
            await this.showToast('Datos guardados correctamente', 'success');
          } else {
            await this.showToast(res?.message || 'No se pudieron guardar los datos', 'danger');
          }
        },
        error: async (err) => {
          await this.showToast(err?.error?.message || 'Error al guardar los datos', 'danger');
        },
      });
  }

  get cropTransformStyle(): string {
    return `translate3d(${this.cropPanX}px, ${this.cropPanY}px, 0) scale(${this.cropZoom})`;
  }

  triggerAvatarUpload(): void {
    if (this.usuarioImagenUrl) {
      this.cropImageSrc = this.usuarioImagenUrl;
      this.resetCropParams();
      this.mostrarEditorAvatar = true;
      return;
    }
    this.avatarInput?.nativeElement.click();
  }

  elegirOtraFoto(): void {
    this.avatarInput?.nativeElement.click();
  }

  onAvatarSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        this.cropImageSrc = reader.result;
        this.resetCropParams();
        this.mostrarEditorAvatar = true;
      }
      input.value = '';
    };
    reader.readAsDataURL(file);
  }

  resetCropParams(): void {
    this.cropZoom = 1;
    this.cropPanX = 0;
    this.cropPanY = 0;
  }

  ajustarZoom(delta: number): void {
    this.cropZoom = Math.min(
      this.cropMaxZoom,
      Math.max(this.cropMinZoom, +(this.cropZoom + delta).toFixed(2))
    );
  }

  onCropPointerDown(event: MouseEvent | TouchEvent): void {
    this.isDraggingCrop = true;
    const pt = this.getPointerCoords(event);
    this.dragStartX = pt.x;
    this.dragStartY = pt.y;
    this.initialPanX = this.cropPanX;
    this.initialPanY = this.cropPanY;
  }

  onCropPointerMove(event: MouseEvent | TouchEvent): void {
    if (!this.isDraggingCrop) return;
    if (event.cancelable) event.preventDefault();
    const pt = this.getPointerCoords(event);
    this.cropPanX = this.initialPanX + (pt.x - this.dragStartX);
    this.cropPanY = this.initialPanY + (pt.y - this.dragStartY);
  }

  onCropPointerUp(): void {
    this.isDraggingCrop = false;
  }

  private getPointerCoords(event: MouseEvent | TouchEvent): { x: number; y: number } {
    if ('touches' in event && event.touches.length > 0) {
      return { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }
    const me = event as MouseEvent;
    return { x: me.clientX, y: me.clientY };
  }

  cerrarEditorAvatar(): void {
    if (this.uploadingAvatar) return;
    this.mostrarEditorAvatar = false;
  }

  async confirmarRecorteAvatar(): Promise<void> {
    if (!this.cropImageSrc || this.uploadingAvatar) return;

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = (err) => reject(err);
        img.src = this.cropImageSrc;
      });

      const outputSize = 400;
      const canvas = document.createElement('canvas');
      canvas.width = outputSize;
      canvas.height = outputSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outputSize, outputSize);

      const circleSize = this.cropCircleSize;
      const imgAspect = img.naturalWidth / img.naturalHeight;
      let baseDrawW = circleSize;
      let baseDrawH = circleSize;
      if (imgAspect > 1) {
        baseDrawH = circleSize;
        baseDrawW = circleSize * imgAspect;
      } else {
        baseDrawW = circleSize;
        baseDrawH = circleSize / imgAspect;
      }

      const scaleFactor = outputSize / circleSize;
      ctx.save();
      ctx.translate(outputSize / 2, outputSize / 2);
      ctx.translate(this.cropPanX * scaleFactor, this.cropPanY * scaleFactor);
      ctx.scale(this.cropZoom, this.cropZoom);
      ctx.drawImage(
        img,
        (-baseDrawW * scaleFactor) / 2,
        (-baseDrawH * scaleFactor) / 2,
        baseDrawW * scaleFactor,
        baseDrawH * scaleFactor
      );
      ctx.restore();

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
      );
      if (!blob) {
        await this.showToast('No se pudo procesar la imagen', 'danger');
        return;
      }

      const croppedFile = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
      this.uploadingAvatar = true;
      this.authService
        .uploadAvatar(croppedFile)
        .pipe(finalize(() => (this.uploadingAvatar = false)))
        .subscribe({
          next: async (res) => {
            if (res?.success && res.user) {
              this.hydrateFromUser(res.user);
              this.mostrarEditorAvatar = false;
              await this.showToast('Foto de perfil actualizada', 'success');
            } else {
              await this.showToast(res?.message || 'No se pudo subir la imagen', 'danger');
            }
          },
          error: async (err) => {
            await this.showToast(err?.error?.message || 'Error al subir la imagen', 'danger');
          },
        });
    } catch {
      await this.showToast('No se pudo cargar la imagen para recortar', 'danger');
    }
  }

  private loadPreferences(): void {
    const pushStored = localStorage.getItem(this.pushPrefKey);
    const promoStored = localStorage.getItem(this.promoPrefKey);
    this.pushNotificationsEnabled = pushStored === null ? true : pushStored === 'true';
    this.promoCampaignsEnabled = promoStored === 'true';
  }

  onPushToggle(): void {
    const nextVal = !this.pushNotificationsEnabled;
    this.pushNotificationsEnabled = nextVal;
    localStorage.setItem(this.pushPrefKey, String(nextVal));

    this.authService.updateProfile({ push_notifications: nextVal }).subscribe({
      next: () => {
        const sync$ = nextVal
          ? this.pushNotificationsService.syncTokenWithBackend()
          : this.pushNotificationsService.unregisterFromBackend();
        sync$.subscribe(async (ok) => {
          if (!ok) {
            this.pushNotificationsEnabled = !nextVal;
            localStorage.setItem(this.pushPrefKey, String(!nextVal));
            this.authService.updateProfile({ push_notifications: !nextVal }).subscribe();
            await this.showToast(
              'No se pudo sincronizar el dispositivo con el servidor de notificaciones',
              'danger'
            );
          }
        });
      },
      error: async () => {
        this.pushNotificationsEnabled = !nextVal;
        localStorage.setItem(this.pushPrefKey, String(!nextVal));
        await this.showToast('No se pudo guardar la preferencia de notificaciones', 'danger');
      },
    });
  }

  onPromoToggle(): void {
    const nextVal = !this.promoCampaignsEnabled;
    this.promoCampaignsEnabled = nextVal;
    localStorage.setItem(this.promoPrefKey, String(nextVal));

    this.authService.updateProfile({ promo_campaigns: nextVal }).subscribe({
      error: async () => {
        this.promoCampaignsEnabled = !nextVal;
        localStorage.setItem(this.promoPrefKey, String(!nextVal));
        await this.showToast('No se pudo guardar la preferencia promocional', 'danger');
      },
    });
  }

  async onBiometricToggle(): Promise<void> {
    if (this.biometricBusy) return;

    // Desactivar: no requiere biometría.
    if (this.biometricEnabled) {
      this.biometricEnabled = false;
      this.biometricService.setBiometricEnabled(false);
      return;
    }

    // Activar: exigir confirmación biométrica del dispositivo antes de dejarlo activo.
    this.biometricBusy = true;
    try {
      const ok = await this.biometricService.authenticate();
      if (!ok) {
        await this.showToast(
          'No se pudo confirmar la biometría. El acceso biométrico no se ha activado.',
          'danger'
        );
        return;
      }
      this.biometricEnabled = true;
      this.biometricService.setBiometricEnabled(true);
      const token = this.authService.getToken();
      if (token) {
        await this.biometricService.saveBiometricToken(token);
      }
      this.biometricService.markBiometricUnlockSessionOk();
      await this.showToast('Acceso biométrico activado', 'success');
    } finally {
      this.biometricBusy = false;
    }
  }

  private buildUserImageUrl(path: string | null | undefined): string | null {
    if (!path) return null;
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    const normalized = path.replace(/^\/+/, '').replace(/^storage\/?/, '');
    return normalized ? `${base}/storage/${normalized}` : null;
  }

  onUserImageError(): void {
    this.usuarioImagenUrl = null;
  }

  goToEliminarCuenta(): void {
    void this.router.navigate(['/eliminar-cuenta']);
  }

  private async showToast(message: string, color: 'success' | 'danger'): Promise<void> {
    const toast = await this.toastController.create({
      message,
      duration: 2400,
      position: 'top',
      icon: color === 'success' ? 'checkmark-circle' : 'alert-circle',
      cssClass: ['partilot-toast', color === 'success' ? 'partilot-toast-ok' : 'partilot-toast-err'],
    });
    await toast.present();
  }
}
