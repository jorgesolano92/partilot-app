# Partilot — Informe Funcional y Técnico Completo (Auditoría Contrastada)

**Fecha:** 26 de noviembre de 2026  
**Alcance contrastado:**
- **Versión original del proveedor:** `partilot-app` (rama `cobro`, commit `eb71546`, v1.0.16).
- **Copia de trabajo actual:** `partilot-app-work` + API/Panel local `partilot-panel` (snapshot `Calle24/Partilot@92891eb` + auditoría `d613c60`).
- **Base documental revisada:** `.docx` interno (*26-11-2026*), `AUDITORIA_TECNICA_VERIFICACION_IA.md`, `CAMBIOS_TECNICOS_FUNCIONALES.md` (apartados 1–32) y `correcciones qr.md`.

> **Objetivo:** verificar con código real qué puntos del informe anterior están fundamentados, delimitar qué fallos **ya venían en la app original (`eb71546`)**, qué mejoras/correcciones **ya están aplicadas en nuestra versión**, qué **regresiones** hemos introducido al rediseñar y qué **nuevos hallazgos** hemos descubierto al auditar `partilot-app` completa.

---

## 1. Resumen Ejecutivo y Atribución Real (Original vs. Nuestra Versión)

1. **Veredicto general sobre el `.docx` y `AUDITORIA_TECNICA_VERIFICACION_IA.md`:**  
   **Prácticamente todo lo señalado está sólidamente fundamentado en código.** Al contrastarlo directamente contra el árbol original `eb71546` (que la auditoría previa no había podido comparar), se confirma que los fallos más graves de seguridad, integridad económica, geolocalización, caché/red, perfil y recuperación de contraseña **ya existían en la app original del proveedor**.
2. **Matices importantes de atribución (para no atribuir errores impropios en reunión):**
   - **Paginación/filtros de Cartera (`REL-05`):** En `eb71546` **sí existía** `<app-participation-list-filters>` (`cartera.page.html:65-73`). Es una **regresión nuestra** al retirarlo durante el rediseño visual sin dejar paginación alternativa para carteras de >20 participaciones.
   - **Botón `Cobrar` tapado (`FIN-05`):** En `eb71546`, `.footer-actions` tenía `bottom: 0` porque la barra de tabs no flotaba encima del contenido. Fue una **regresión temporal de nuestro rediseño flotante**, ya corregida en `partilot-app-work`.
   - **Digitalización QR desde Escáner (`FIN-02`):** En `eb71546` (`escaner.page.ts:646`), `digitalizar()` **ya llamaba** a `carteraService.linkToWallet(referencia)` (aunque `correcciones qr.md` seguía con la tarea 4 sin marcar).
3. **Nuevos hallazgos descubiertos al auditar `partilot-app` (`eb71546`) no incluidos en el `.docx`:**
   - **NUEVO-01 (`movimientos.page.ts`):** igual que `historial`, `MovimientosPage` (`src/app/movimientos/movimientos.page.ts:29-62`) inventa 3 movimientos ficticios (`+150,00 €`, `-5,00 €`, `+10,00 €`) y los persiste en la clave global `localStorage['movimientos']` (compartida entre cuentas).
   - **NUEVO-02 (`perfil.page.ts` original):** además de no tener edición ni API, en `eb71546` (`línea 38`) buscaba `localStorage.getItem('usuario')`, clave errónea porque `AuthService` guarda `'user'`.
   - **NUEVO-03 (`escaner` vs `digitalizar-participacion`):** en `partilot-app-work`, la pestaña `Escaner` aún no adopta el nuevo flujo simplificado de *Digitalizar* con popup *"No volver a mostrar"* y toast temporal.
   - **NUEVO-04 (Enlaces a Tutoriales sin implementar):** `tab3.page.ts:21`, `vendedor.page.ts:38` y `gestor-home.page.ts:38` tienen `// TODO: Navegar a tutoriales`.

---

## 2. Verificación Detallada por Área (Original `eb71546` vs. `partilot-app-work`)

### Bloque A — Seguridad y Acceso

| ID | Problema | En Original (`eb71546`) | En Nuestra Versión (`partilot-app-work`) | Estado |
|---|---|---|---|---|
| **SEC-01** | Contraseña guardada en texto plano en `localStorage` (`biometric_login_credentials`) al activar huella/Face ID (`biometric.service.ts:86-95`). | **Confirmado** | **Sigue presente** (solo añadida UI `/biometric-setup`) | **Pendiente P0** |
| **SEC-02** | Token de sesión (`token`) guardado en `localStorage` de la WebView sin almacenamiento seguro nativo (`auth.service.ts`). | **Confirmado** | **Sigue presente** | **Pendiente P1** |
| **SEC-03** | España validada con 2 rectángulos (`lat 35.9..43.85`, `lon -9.6..4.4`) que incluyen parte de Portugal/Francia + `geoCheckedOnce` (`spain-location.service.ts:87-96`). | **Confirmado** | **Sigue presente** (solo diferido tras login) | **Pendiente P1** |
| **SEC-04** | Clave global `'historial'` en `localStorage` compartida entre cuentas y no borrada en `clearSession()` (`historial.page.ts`, `auth.service.ts`). | **Confirmado** | **Sigue presente** | **Pendiente P1** |
| **ACC-01** | `recordarPassword()` mostraba alerta estática (`login.page.ts:60-62`). | **Confirmado (no existía)** | **Pantalla `/recuperar-contrasena` creada**; falta verificar enlace de correo (`webapp_url/restablecer-contrasena`) | **Parcial P1** |
| **ACC-02** | Perfil sin edición ni conexión servidor; en original leía clave errónea `'usuario'` (`perfil.page.ts:38`). | **Confirmado (incompleto)** | **Implementado** en app + `partilot-panel` (`/api/profile`, `/api/profile/avatar`) | **Hecho (probar E2E)** |
| **ACC-03** | Validación NIF/NIE/CIF y bloqueo de fecha/DNI tras validación. | **No existía** | **Implementado** en app y `UserController.php` | **Hecho (probar E2E)** |
| **ACC-04** | Selector de fecha de nacimiento oculto (`opacity: 0.01`) y botones deshabilitados sin feedback. | **Confirmado** | **Corregido** (`ion-datetime` modal + validaciones inline) | **Hecho** |
| **ACC-05** | Overlay territorial bloqueando bienvenida/login/registro antes de autenticarse. | **Confirmado** | **Corregido** (rutas exentas + diferido tras sesión) | **Hecho** |
| **ACC-06** | Documentos legales dependientes de red y duplicados. | **Confirmado** | **Corregido** (`assets/legal/` offline + precarga); vigilar sincronía de versiones | **Hecho** |
| **ACC-07** | Sin pantalla dedicada de activación biométrica tras registro. | **Confirmado** | **Implementado** (`/biometric-setup`) | **Hecho** |

### Bloque B — Integridad Económica, Cartera y Cobros

| ID | Problema | En Original (`eb71546`) | En Nuestra Versión (`partilot-app-work`) | Estado |
|---|---|---|---|---|
| **FIN-01** | Si falla la API en *Historial* (o en modo Gestor), genera **7 operaciones ficticias** (cobro/donación/recarga de 25 €) y las guarda en `localStorage` (`historial.page.ts:192-307`). | **Confirmado** | **Sigue presente** | **Pendiente P0** |
| **NUEVO-01** | `MovimientosPage` (`movimientos.page.ts:29-62`) genera **3 movimientos ficticios** (`+150 €`, `-5 €`, `+10 €`) en `localStorage['movimientos']` compartido entre cuentas. | **Confirmado** | **Sigue presente** | **Pendiente P0** |
| **FIN-02** | Digitalización QR desde Escáner sin persistir en servidor. | **Refutado en `eb71546`** (`escaner.page.ts:646` ya llamaba a `linkToWallet`) | **Llama a `linkToWallet`**, falta unificar UX con `digitalizar-participacion` (`NUEVO-03`) | **Parcial P2** |
| **FIN-03** | Método de pago que alteraba ventas previas + fallback residual en `apiGetMySales` asignando efectivo/primer método de liquidación (`ParticipationController.php:1230-1246`). | **Confirmado (fallback en panel)** | **Fallback residual sigue en `partilot-panel`** | **Pendiente P1** |
| **FIN-04** | Flujo QR de vendedor inconsistente con venta manual. | **Documentado en `correcciones qr.md`** | Corregido en UI; **falta prueba integral E2E** | **Validar P1** |
| **FIN-05** | Barra `.footer-actions` (importe + Cobrar) tapada detrás del menú flotante. | No aplicaba (tab bar no flotaba) | **Corregido** (`bottom: calc(108px + safe-area)`) | **Hecho** |
| **FIN-06** | Premio pendiente de fondos (`funds_pending`) mostrado como badge rojo *"Bloqueado"*. | **Confirmado** | **Corregido** (badge ámbar **`En gestión`**, modal enriquecido y sección en *Cobrar/Gestionar*) | **Hecho** |
| **FIN-07** | Premios ocultos/desfases en `partilot_audit_local` (`set 1` `tickets.n=7321`, sorteo `78` en 2025, `funds_status=pending`). | Datos semilla locales | **Corregido en BD local** para pruebas; auditar `Set` observer en producción | **Validar P1** |
| **FIN-08** | Formulario *Datos Necesarios* salía siempre aunque el perfil estuviera completo. | **Confirmado** | **Corregido** (`tieneDatosPersonalesCompletos()` salta a IBAN) | **Hecho** |
| **FIN-09** | Opción *Regalar* visible en participaciones físicas digitalizadas. | **Confirmado** | **Corregido en UI** (`is_digital === false`); **verificar rechazo en API** | **Parcial P1** |
| **FIN-10** | Terceros no podían consultar si una papeleta física ya digitalizada tenía premio (`422` sin datos). | **Confirmado** | **Corregido en `partilot-panel`** (`200` `already_other` solo lectura) | **Hecho** |

### Bloque C — Fiabilidad, Caché, Rendimiento y Notificaciones

| ID | Problema | En Original (`eb71546`) | En Nuestra Versión (`partilot-app-work`) | Estado |
|---|---|---|---|---|
| **REL-01** | Si falla la red al cargar *Cartera*, vacía el array y muestra *"No tienes participaciones aún"* (`cartera.page.ts:133-138`). | **Confirmado** | **Sigue presente** | **Pendiente P1** |
| **REL-02** | Si falla la red al cargar *Resultados*, vacía el array y muestra *"No hay resultados disponibles"* (`resultados.page.ts:175-179`). | **Confirmado** | **Sigue presente** | **Pendiente P1** |
| **REL-03** | Espera ciega de `3000 ms` en Splash y `AppWarmupService` sin consumir en *Cartera* / *Resultados*. | **Confirmado (`3000 ms` ciego)** | `AppWarmupService` creado, pero *Cartera* y *Resultados* aún no consumen sus getters | **Parcial P2** |
| **REL-04** | `ngOnInit` + `ionViewWillEnter` duplican llamadas HTTP al entrar en *Cartera*, *Resultados* e *Historial*. | **Confirmado** | **Sigue presente** | **Pendiente P2** |
| **REL-05** | Paginación a 20 elementos / 3 meses sin controles visibles en *Cartera* (al quitar `<app-participation-list-filters>`). | **No existía (tenía filtros)** | **Regresión nuestra:** falta paginación / "Cargar más" si >20 participaciones | **Pendiente P1** |
| **REL-06** | `apiGetWalletParticipations` carga toda la cartera en PHP antes de paginar el array. | **Confirmado en panel** | **Sigue presente** | **Pendiente P2** |
| **NOT-01** | Preferencias de notificaciones y campañas sin persistencia real en servidor. | **Confirmado** | **Implementado** (migración + `User` + `UserController`); falta probar envíos reales | **Hecho (probar E2E)** |
| **NOT-02** | `onForegroundNotification()` solo escribe `console.info`, no refresca bandeja/badge ni muestra aviso (`push-notifications.service.ts:139-144`). | **Confirmado** | **Sigue presente** | **Pendiente P2** |
| **NOT-03** | `syncTokenWithBackend` y `unregisterFromBackend` silencian errores (`EMPTY`/`of(null)`). | **Confirmado** | **Sigue presente** | **Pendiente P1** |
| **NOT-04** | Flujo de invitaciones a vendedor fragmentado. | **Confirmado** | **Mejorado** en notificaciones | **Hecho (probar E2E)** |
