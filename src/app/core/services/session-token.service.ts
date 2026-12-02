import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';

const LEGACY_TOKEN_KEY = 'token';
const SECURE_TOKEN_KEY = 'partilot_session_token';

/**
 * Gestiona el token de sesión de la app:
 * - En nativo (Android/iOS) lo persiste en almacenamiento seguro (Keychain/Keystore) y migra el legado de localStorage.
 * - En web mantiene respaldo en localStorage, manteniendo una caché síncrona en memoria para interceptores y guards.
 */
@Injectable({ providedIn: 'root' })
export class SessionTokenService {
  private cachedToken: string | null = null;

  async hydrate(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      try {
        this.cachedToken = localStorage.getItem(LEGACY_TOKEN_KEY);
      } catch {
        this.cachedToken = null;
      }
      return;
    }

    try {
      const secureValue = await SecureStorage.get(SECURE_TOKEN_KEY);
      if (typeof secureValue === 'string' && secureValue.trim() !== '') {
        this.cachedToken = secureValue;
        this.removeLegacyLocalStorage();
        return;
      }
    } catch {
      /* Si SecureStorage no tiene clave o falla, comprobamos migración desde localStorage. */
    }

    try {
      const legacy = localStorage.getItem(LEGACY_TOKEN_KEY);
      if (legacy && legacy.trim() !== '') {
        this.cachedToken = legacy;
        await SecureStorage.set(SECURE_TOKEN_KEY, legacy);
        this.removeLegacyLocalStorage();
      }
    } catch {
      /* Mantener al menos en memoria si Keychain/Keystore no está disponible. */
    }
  }

  getToken(): string | null {
    if (this.cachedToken) {
      return this.cachedToken;
    }
    try {
      return localStorage.getItem(LEGACY_TOKEN_KEY);
    } catch {
      return null;
    }
  }

  setToken(token: string): void {
    this.cachedToken = token;
    if (!Capacitor.isNativePlatform()) {
      try {
        localStorage.setItem(LEGACY_TOKEN_KEY, token);
      } catch {
        /* ignore */
      }
      return;
    }

    this.removeLegacyLocalStorage();
    void SecureStorage.set(SECURE_TOKEN_KEY, token).catch(() => {
      /* No persistir en localStorage en nativo si falla el almacenamiento seguro. */
    });
  }

  clearToken(): void {
    this.cachedToken = null;
    this.removeLegacyLocalStorage();
    if (Capacitor.isNativePlatform()) {
      void SecureStorage.remove(SECURE_TOKEN_KEY).catch(() => {
        /* ignore */
      });
    }
  }

  private removeLegacyLocalStorage(): void {
    try {
      localStorage.removeItem(LEGACY_TOKEN_KEY);
    } catch {
      /* ignore */
    }
  }
}
