import { Injectable } from '@angular/core';

/**
 * Almacenamiento asíncrono persistente basado en IndexedDB (con fallback en memoria).
 * Evita bloquear el hilo principal con JSON.parse/stringify síncronos en localStorage
 * y permite guardar listas completas (cartera, historial, resultados) e imágenes.
 */
@Injectable({
  providedIn: 'root',
})
export class LocalCacheService {
  private readonly dbName = 'partilot_app_db';
  private readonly dbVersion = 1;
  private readonly kvStore = 'kv';
  private readonly imageStore = 'images';

  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryFallback = new Map<string, unknown>();
  private imageUrlMemory = new Map<string, string>();

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) {
      return this.dbPromise;
    }

    if (typeof indexedDB === 'undefined') {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }

    this.dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(this.dbName, this.dbVersion);

        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(this.kvStore)) {
            db.createObjectStore(this.kvStore);
          }
          if (!db.objectStoreNames.contains(this.imageStore)) {
            db.createObjectStore(this.imageStore);
          }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  async get<T>(key: string): Promise<T | null> {
    const db = await this.openDb();
    if (!db) {
      return (this.memoryFallback.get(key) as T) ?? null;
    }

    return new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(this.kvStore, 'readonly');
        const store = tx.objectStore(this.kvStore);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => resolve((this.memoryFallback.get(key) as T) ?? null);
      } catch {
        resolve((this.memoryFallback.get(key) as T) ?? null);
      }
    });
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.memoryFallback.set(key, value);
    const db = await this.openDb();
    if (!db) {
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(this.kvStore, 'readwrite');
        const store = tx.objectStore(this.kvStore);
        store.put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async remove(key: string): Promise<void> {
    this.memoryFallback.delete(key);
    const db = await this.openDb();
    if (!db) {
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(this.kvStore, 'readwrite');
        const store = tx.objectStore(this.kvStore);
        store.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async clearKeys(keys: string[]): Promise<void> {
    await Promise.all(keys.map((k) => this.remove(k)));
  }

  /**
   * Precarga una imagen remota y guarda su Blob en IndexedDB para acceso instantáneo offline/rehidratado.
   */
  async warmImage(url: string): Promise<void> {
    const clean = (url || '').trim();
    if (!clean || clean.startsWith('data:') || clean.startsWith('blob:')) {
      return;
    }
    if (this.imageUrlMemory.has(clean)) {
      return;
    }

    const existingBlob = await this.getImageBlob(clean);
    if (existingBlob) {
      try {
        this.imageUrlMemory.set(clean, URL.createObjectURL(existingBlob));
      } catch {
        // Ignorar si no soporta createObjectURL
      }
      return;
    }

    try {
      const resp = await fetch(clean, { mode: 'cors' });
      if (!resp.ok) return;
      const blob = await resp.blob();
      if (!blob || blob.size === 0) return;
      await this.setImageBlob(clean, blob);
      try {
        this.imageUrlMemory.set(clean, URL.createObjectURL(blob));
      } catch {
        // Ignorar
      }
    } catch {
      // Fallback: precarga estándar en caché HTTP del navegador
      try {
        const img = new Image();
        img.decoding = 'async';
        img.src = clean;
      } catch {
        // Ignorar
      }
    }
  }

  getCachedImageUrl(originalUrl: string): string {
    return this.imageUrlMemory.get(originalUrl) || originalUrl;
  }

  private async getImageBlob(url: string): Promise<Blob | null> {
    const db = await this.openDb();
    if (!db) return null;

    return new Promise<Blob | null>((resolve) => {
      try {
        const tx = db.transaction(this.imageStore, 'readonly');
        const req = tx.objectStore(this.imageStore).get(url);
        req.onsuccess = () => resolve((req.result as Blob) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private async setImageBlob(url: string, blob: Blob): Promise<void> {
    const db = await this.openDb();
    if (!db) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(this.imageStore, 'readwrite');
        tx.objectStore(this.imageStore).put(blob, url);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}
