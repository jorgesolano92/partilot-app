import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { BiometricAuth, BiometryType } from '@aparajita/capacitor-biometric-auth';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import type {
  CapacitorBarcodeScannerOptions,
  CapacitorBarcodeScannerScanResult,
} from '@capacitor/barcode-scanner';
import { SessionTokenService } from './session-token.service';

@Injectable({
  providedIn: 'root',
})
export class BiometricService {
  private readonly enabledKey = 'biometric_enabled';
  private readonly setupOfferedKey = 'biometric_setup_offered';
  private readonly legacyCredsKey = 'biometric_login_credentials';
  private readonly biometricTokenKey = 'partilot_biometric_session_token';
  private readonly biometryTypeKey = 'biometric_type';
  /** sessionStorage: sesión desbloqueada con biometría en esta instancia de la WebView. */
  private readonly unlockSessionKey = 'partilot_biometric_unlock_ok';
  /** localStorage: instante en el que la app pasó a segundo plano. */
  private readonly backgroundAtKey = 'partilot_biometric_background_at';
  /** Tras este tiempo en segundo plano se vuelve a pedir biometría. */
  private readonly backgroundGraceMs = 3 * 60 * 1000;

  constructor(private sessionToken: SessionTokenService) {
    this.purgeLegacyPlaintextCredentials();
  }

  /** Elimina cualquier credencial en texto plano heredada de versiones anteriores. */
  private purgeLegacyPlaintextCredentials(): void {
    try {
      localStorage.removeItem(this.legacyCredsKey);
    } catch {
      /* ignore */
    }
  }

  /**
   * El escáner nativo de QR suele poner la app en `isActive: false`; sin esto se invalida el desbloqueo
   * biométrico y al volver se fuerza /biometric-unlock perdiendo el flujo.
   */
  private nativeBarcodeScanDepth = 0;

  async isBiometryAvailable(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
      const info = await BiometricAuth.checkBiometry();
      localStorage.setItem(this.biometryTypeKey, String(info.biometryType ?? BiometryType.none));
      return info.isAvailable === true && info.biometryType !== BiometryType.none;
    } catch {
      return false;
    }
  }

  async getBiometryType(): Promise<BiometryType> {
    if (!Capacitor.isNativePlatform()) return BiometryType.none;
    try {
      const info = await BiometricAuth.checkBiometry();
      localStorage.setItem(this.biometryTypeKey, String(info.biometryType ?? BiometryType.none));
      return info.biometryType ?? BiometryType.none;
    } catch {
      return BiometryType.none;
    }
  }

  isBiometricEnabled(): boolean {
    return localStorage.getItem(this.enabledKey) === '1';
  }

  hasBeenOfferedBiometricSetup(): boolean {
    return localStorage.getItem(this.setupOfferedKey) === '1' || this.isBiometricEnabled();
  }

  markBiometricSetupOffered(): void {
    localStorage.setItem(this.setupOfferedKey, '1');
  }

  setBiometricEnabled(enabled: boolean): void {
    if (enabled) {
      localStorage.setItem(this.enabledKey, '1');
      this.markBiometricSetupOffered();
      return;
    }
    this.clearStoredLoginCredentials();
  }

  async getBiometricIconName(): Promise<string> {
    const type = await this.getBiometryType();
    if (type === BiometryType.faceId || type === BiometryType.faceAuthentication) {
      return 'scan-circle-outline';
    }
    return 'finger-print-outline';
  }

  async authenticate(): Promise<boolean> {
    if (!(await this.isBiometryAvailable())) return false;
    try {
      await BiometricAuth.authenticate({
        reason: 'Accede con biometría',
        cancelTitle: 'Cancelar',
        allowDeviceCredential: false,
      });
      return true;
    } catch {
      return false;
    }
  }

  async saveBiometricToken(token: string): Promise<void> {
    this.purgeLegacyPlaintextCredentials();
    if (!this.isBiometricEnabled() || !token) return;
    localStorage.setItem(this.enabledKey, '1');
    if (!Capacitor.isNativePlatform()) return;
    try {
      await SecureStorage.set(this.biometricTokenKey, token);
    } catch {
      /* Si falla el almacenamiento seguro nativo, no persistir en localStorage. */
    }
  }

  async getBiometricToken(): Promise<string | null> {
    this.purgeLegacyPlaintextCredentials();
    if (localStorage.getItem(this.enabledKey) !== '1') return null;
    if (!Capacitor.isNativePlatform()) return null;
    try {
      const value = await SecureStorage.get(this.biometricTokenKey);
      return typeof value === 'string' && value.trim() !== '' ? value : null;
    } catch {
      return null;
    }
  }

  async clearBiometricToken(): Promise<void> {
    this.purgeLegacyPlaintextCredentials();
    localStorage.removeItem(this.enabledKey);
    localStorage.removeItem(this.biometryTypeKey);
    if (Capacitor.isNativePlatform()) {
      try {
        await SecureStorage.remove(this.biometricTokenKey);
      } catch {
        /* ignore */
      }
    }
  }

  clearStoredLoginCredentials(): void {
    void this.clearBiometricToken();
  }

  /** True mientras está abierto el lector nativo de códigos (no tratar ese “pause” como salida de la app). */
  isNativeBarcodeScanInProgress(): boolean {
    return this.nativeBarcodeScanDepth > 0;
  }

  /**
   * Ejecuta el escáner nativo incrementando el contador **antes** de cualquier `await`
   * (si no, `appStateChange` puede dispararse durante el `import()` y aún invalidar biometría).
   */
  /** True si el error proviene de cancelar el escáner (no es fallo técnico; no mostrar alerta). */
  isScanCancelled(error: unknown): boolean {
    const msg = String(
      (error as { message?: string; errorMessage?: string })?.message
        ?? (error as { errorMessage?: string })?.errorMessage
        ?? error
        ?? ''
    ).toLowerCase();
    return /cancel|canceled|cancelled|user\s+cancel|scan cancelled|operation cancelled|aborted/.test(msg);
  }

  scanBarcodeWithoutBiometricPause(
    options: CapacitorBarcodeScannerOptions
  ): Promise<CapacitorBarcodeScannerScanResult> {
    this.nativeBarcodeScanDepth++;
    const run = async (): Promise<CapacitorBarcodeScannerScanResult> => {
      try {
        const { CapacitorBarcodeScanner } = await import('@capacitor/barcode-scanner');
        return await CapacitorBarcodeScanner.scanBarcode(options);
      } finally {
        this.nativeBarcodeScanDepth = Math.max(0, this.nativeBarcodeScanDepth - 1);
      }
    };
    return run();
  }

  /** Al enviar la app a segundo plano: exigir biometría otra vez al volver. */
  invalidateBiometricUnlockSession(): void {
    try {
      sessionStorage.removeItem(this.unlockSessionKey);
    } catch {
      /* ignore */
    }
  }

  /** Tras autenticación biométrica correcta en esta sesión de app. */
  markBiometricUnlockSessionOk(): void {
    try {
      sessionStorage.setItem(this.unlockSessionKey, '1');
    } catch {
      /* ignore */
    }
    this.clearBackgroundTimestamp();
  }

  /** Marca el paso a segundo plano para medir los 3 minutos de gracia. */
  noteEnteredBackground(): void {
    if (!Capacitor.isNativePlatform()) return;
    if (this.isNativeBarcodeScanInProgress()) return;
    if (!this.isBiometricEnabled()) return;
    try {
      localStorage.setItem(this.backgroundAtKey, String(Date.now()));
    } catch {
      /* ignore */
    }
  }

  /** Al volver a primer plano: pedir biometría solo si pasaron 3 minutos o más. */
  noteReturnedToForeground(): void {
    if (!Capacitor.isNativePlatform()) return;
    if (this.isNativeBarcodeScanInProgress()) return;
    const started = this.readBackgroundTimestamp();
    this.clearBackgroundTimestamp();
    if (!started) return;
    if (Date.now() - started >= this.backgroundGraceMs) {
      this.invalidateBiometricUnlockSession();
    }
  }

  /**
   * Si el proceso murió en segundo plano, conserva el desbloqueo cuando
   * el usuario vuelve antes de 3 minutos.
   */
  restoreUnlockAfterProcessRestart(): void {
    if (!Capacitor.isNativePlatform()) return;
    if (!this.isBiometricEnabled() || !this.sessionToken.getToken()) {
      this.clearBackgroundTimestamp();
      return;
    }
    const started = this.readBackgroundTimestamp();
    if (started && Date.now() - started < this.backgroundGraceMs) {
      this.markBiometricUnlockSessionOk();
      return;
    }
    if (started) {
      this.invalidateBiometricUnlockSession();
      this.clearBackgroundTimestamp();
    }
  }

  private readBackgroundTimestamp(): number {
    try {
      const raw = Number(localStorage.getItem(this.backgroundAtKey) || '0');
      return Number.isFinite(raw) && raw > 0 ? raw : 0;
    } catch {
      return 0;
    }
  }

  private clearBackgroundTimestamp(): void {
    try {
      localStorage.removeItem(this.backgroundAtKey);
    } catch {
      /* ignore */
    }
  }

  /**
   * ¿Hay que mostrar la pantalla de desbloqueo antes de usar la app?
   * Solo app nativa, con sesión, biometría activada y aún no desbloqueado en esta sesión.
   */
  mustShowBiometricGate(): boolean {
    if (!Capacitor.isNativePlatform()) {
      return false;
    }
    if (!this.isBiometricEnabled()) {
      return false;
    }
    if (!this.sessionToken.getToken()) {
      return false;
    }
    try {
      return sessionStorage.getItem(this.unlockSessionKey) !== '1';
    } catch {
      return true;
    }
  }
}
