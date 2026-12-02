# Lista de Tareas Pendientes — `partilot-app-work` y `partilot-panel`

Checklist accionable y priorizada para no dejarnos nada sin corregir ni verificar en nuestra versión antes de pasar a pruebas finales / producción.

---

## Prioridad P0 — Críticas (Seguridad e Integridad Económica)

- [ ] **T-01 (`SEC-01`) — Eliminar contraseña en texto plano de `BiometricService`:**
  - Sustituir `localStorage['biometric_login_credentials']` (`{ email, password }` en claro) en `src/app/core/services/biometric.service.ts` por un token/credencial revocable almacenada en Keychain (iOS) / Keystore (Android) mediante plugin nativo seguro (`capacitor-secure-storage-plugin` o `@aparajita/capacitor-secure-storage`), limpiando la clave antigua al migrar o cerrar sesión.
- [ ] **T-02 (`FIN-01` + `NUEVO-01`) — Eliminar datos económicos ficticios de `Historial` y `Movimientos`:**
  - En `src/app/historial/historial.page.ts` (`cargarHistorialDesdeLocalStorage`) y `src/app/movimientos/movimientos.page.ts` (`cargarMovimientos`): eliminar por completo las entradas de ejemplo (`25 €`, `150 €`, etc.).
  - Si falla la API, mostrar estado de error de conexión con botón *Reintentar* (o última caché real marcada con fecha, nunca datos inventados).

---

## Prioridad P1 — Altas (Privacidad, Fiabilidad, Flujos Clave y Regresiones)

- [ ] **T-03 (`SEC-04`) — Segregar cachés locales por usuario y limpiarlas al cerrar sesión:**
  - Claves `'historial'` y `'movimientos'` deben incluir `_${userId}` (o limpiarse en `AuthService.clearSession()` junto a `token`, `user`, etc.) para evitar fugas entre cuentas en un mismo dispositivo.
- [ ] **T-04 (`REL-05` — Regresión nuestra) — Añadir paginación / "Cargar más" en *Mi Cartera*:**
  - Al haber eliminado `<app-participation-list-filters>`, `cartera.page.ts` solo pide `page: 1, per_page: 20` (últimos 3 meses). Añadir `ion-infinite-scroll` o botón *"Cargar más participaciones"* cuando `listMeta.has_more` sea `true` (y verificar que las participaciones vigentes >3 meses no queden ocultas).
- [ ] **T-05 (`REL-01` y `REL-02`) — No mostrar listas vacías falsas ante error de red en *Cartera* y *Resultados*:**
  - En `cartera.page.ts` y `resultados.page.ts`: separar estado `errorCarga` de `listaVaciaReal`. Mostrar mensaje claro (*"No hemos podido conectar. Reintentar"*) y opcionalmente la última copia válida cacheada por usuario con marca de actualización.
- [ ] **T-06 (`FIN-09` backend) — Bloquear en servidor el regalo de participaciones físicas:**
  - Ya está bloqueado en UI (`puedeRegalar` con `is_digital === false`). Verificar y reforzar en `ParticipationController::apiGift` (`partilot-panel`) que el servidor rechace con `422` cualquier intento de regalar una participación física.
- [ ] **T-07 (`ACC-01`) — Verificar y unificar enlace de recuperación de contraseña:**
  - Comprobar que el enlace enviado por `CommunicationEmailService` (`webapp_url/restablecer-contrasena?token=...&email=...`) funciona extremo a extremo o soporta deep link / query params hacia `/recuperar-contrasena` en la app para no obligar al usuario a copiar el token manualmente.
- [ ] **T-08 (`NOT-03`) — Visibilizar errores al sincronizar/desactivar Push (`PushNotificationsService`):**
  - Hacer que `syncTokenWithBackend()` y `unregisterFromBackend()` devuelvan el resultado real al llamador (`perfil.page.ts`) para informar si falla el registro del dispositivo en vez de silenciarlo con `EMPTY` / `of(null)`.
- [ ] **T-09 (`SEC-02`) — Revisar almacenamiento seguro y ciclo de vida del `token` de sesión:**
  - Evaluar migración de `token` de `localStorage` a almacenamiento seguro nativo y verificar en `partilot-panel` (`AuthenticateApiToken`) caducidad, rotación y revocación tras cambio de contraseña o logout.
- [ ] **T-10 (`SEC-03`) — Mejorar validación territorial y respaldo en servidor:**
  - Sustituir las 2 bounding boxes rectangulares de `spain-location.service.ts` por verificación precisa (p. ej. polígono / GeoIP en servidor en endpoints sensibles como cobros) y revalidar antes de operaciones restringidas en lugar de depender solo de `geoCheckedOnce`.
- [ ] **T-11 (`FIN-03` y `FIN-07`) — Limpiar fallback de métodos de pago en `partilot-panel` y revisar numeración de `Set`:**
  - Revisar `apiGetMySales` (`ParticipationController.php`) para no atribuir `'efectivo'` por defecto a registros legados sin método, y auditar que el *observer* de `Set` genere siempre `tickets.n` consistente con `ticketNumberBase()`.

---

## Prioridad P2 — Medias (UX, Rendimiento, Unificación Visual y Limpieza)

- [ ] **T-12 (`NUEVO-03`) — Unificar flujo y diseño de la pestaña *Escáner* (`escaner.page.*`):**
  - Aplicar en `escaner` el mismo diseño limpio de detalle (`Digitalizar` único + popup *"No volver a mostrar"* + toast temporal) que en `digitalizar-participacion`.
- [ ] **T-13 (`REL-03` y `REL-04`) — Consumir caché de `AppWarmupService` y deduplicar peticiones:**
  - Aprovechar `getCachedParticipations()` / `getCachedResults()` en el primer render y evitar llamadas dobles entre `ngOnInit` e `ionViewWillEnter`.
- [ ] **T-14 (`NOT-02`) — Refrescar bandeja/contador y mostrar aviso al recibir push en primer plano:**
  - Actualizar `NotificationsBadgeService` / listado y mostrar toast/banner cuando llegue una notificación con la app abierta (`onForegroundNotification`), evitando volcar datos de notificación en `console.info`.
- [ ] **T-15 (`REL-06`) — Optimizar consulta/paginación de cartera en backend (`apiGetWalletParticipations`):**
  - Evitar cargar y formatear todas las participaciones en memoria antes de paginar.
- [ ] **T-16 (Rediseño restante + `NUEVO-04`) — Completar rediseño de pantallas pendientes y tutoriales:**
  - Rediseñar según Figma las pantallas aún pendientes: **Historial**, **Sorteos (`Resultados`)**, **Escáner**, **Notificaciones** y modales secundarios de **Cobrar / Gestionar** (IBAN, Donar, Confirmación).
  - Resolver los `// TODO: Navegar a tutoriales` en `tab3.page.ts`, `vendedor.page.ts` y `gestor-home.page.ts` (o retirar los accesos si no aplican).

---

## Verificación E2E Final Antes de Producción

- [ ] **T-17:** Probar extremo a extremo en dispositivo real (Android e iOS): biometría, cambio de cuenta A/B, cartera sin red, flujo completo de cobro IBAN y donación/código de recarga, venta QR vs manual en modos Colaborador y Gestor, y notificaciones push reales.
- [ ] **T-18:** Sincronizar cambios de `partilot-panel` (`UserController`, `ParticipationController`, migración `notification_preferences`, `routes/api.php`) al repositorio principal con permiso de escritura y ejecutar `php artisan migrate` en staging/producción.
