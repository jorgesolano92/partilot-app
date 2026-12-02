# Documentación Técnica y Funcional — `partilot-app-work`

**Base de partida:** rama `cobro` de `jorgesolano92/partilot-app.git` (commit `eb71546`, versión `1.0.16`).  
**Alcance de este documento:** recoge exclusivamente los cambios **técnicos, de arquitectura, flujos, rutas, servicios, rendimiento, permisos y compilación** realizados en las fases de Acceso, Registro, Biometría, Recuperación de Contraseña, Condiciones Legales, Hidratación, Navegación por Tabs, Notificaciones y Arquitectura de Vistas Compartidas. *(Se omiten ajustes puramente estéticos/CSS).*

---

## 1. Hidratación y Precarga en Memoria (`AppWarmupService` + `SplashPage`)

- **Archivo nuevo:** `src/app/core/services/app-warmup.service.ts`
- **Archivo modificado:** `src/app/splash/splash.page.ts`
- **Comportamiento anterior:** `SplashPage` esperaba un `setTimeout(..., 3000)` ciego sin precargar recursos ni datos.
- **Comportamiento actual:**
  - `AppWarmupService.waitForHydration(isLoggedIn)` ejecuta en paralelo durante el splash:
    1. **Decodificación de imágenes críticas (`preloadImages`):** precarga y llama a `img.decode()` sobre los SVGs/PNGs principales (`logo.svg`, `logo_menu.svg`, `lottery.svg`, `shapes.svg`, `face_id.svg`, iconos de `assets/menu/*` y `assets/images/*`).
    2. **Textos legales en memoria (`preloadLegalDocs`):** hace `fetch()` de los 3 HTML locales en `assets/legal/` y los almacena en `cachedLegalHtml` (`Record<string, string>`).
    3. **Precarga de módulos lazy (`preloadRouteModules`):** pre-importa por `import()` los módulos según estado de sesión (`tabs`, `cartera`, `resultados`, `escaner`, `historial`, `notificaciones` si está logueado; `login`, `registro`, `tabs` si no).
    4. **Precalentamiento HTTP (`preloadInitialData`):** ejecuta `LotteryService.getResults()` (y `CarteraService.getParticipations()` si hay sesión) con `timeout(1800)` y `catchError(() => of(null))` para no bloquear nunca el arranque.
  - `SplashPage.ngOnInit()` coordina la espera mediante:
    - `minSplashDelay` (`2200 ms`) + `Promise.race([hydrationPromise, safetyTimeout(3000 ms)])`.
    - Mantiene intacta la gestión de *deep links* en frío (`tryHandleColdStartDeepLink()`).

---

## 2. Flujo de Bienvenida sin Redirección Automática a Login

- **Archivos modificados:** `src/app/splash/splash.page.ts`, `src/app/splash/splash.page.html`
- **Comportamiento anterior:** si `!authService.isLoggedIn()`, tras 3s redirigía automáticamente a `/login` (`replaceUrl: true`).
- **Comportamiento actual:**
  - Si el usuario **sí** tiene sesión: mantiene el flujo original (`BiometricService.mustShowBiometricGate()` → `/biometric-unlock`, o `authService.navigateToDefaultHome()`).
  - Si el usuario **no** tiene sesión: permanece en `/` (`SplashPage`), oculta el spinner y habilita los botones de navegación explícita `goToLogin()` (`/login`) y `goToRegister()` (`/registro`) mediante `NavController.navigateForward(...)`.

---

## 3. Diferimiento de Geolocalización ("Acceso solo desde España")

- **Archivos modificados:** `src/app/app.component.ts`, `src/app/app.component.html`
- **Problema detectado:** `AppComponent.ngOnInit()` ejecutaba `spainLocation.ensureSpainAccess()` al arranque en frío y `geoBlockVisible` mostraba el overlay bloqueante incluso encima del Splash, Bienvenida, Login y Registro (pidiendo permisos de ubicación antes de que el usuario tuviera cuenta o sesión).
- **Solución técnica:**
  - Añadido método `esRutaExentaUbicacion(path: string)` que exime a: `''`, `'/'`, `'/login'`, `'/registro'`, `'/recuperar-contrasena'`, `'/condiciones-legales'`, `'/documento-legal'`, `'/biometric-unlock'`, `'/biometric-setup'`, `'/aceptacion-rol'` y `'/juego-responsable'`.
  - Añadido `evaluarUbicacionSiCorresponde()` ejecutado en `ngOnInit()` y en cada `NavigationEnd`: solo dispara `reintentarUbicacion()` (una vez, controlado por `geoCheckedOnce`) cuando `authService.isLoggedIn()` es `true` **y** la ruta actual no está exenta.
  - `geoBlockVisible` devuelve `false` siempre que no haya sesión o la ruta esté exenta.
  - En `app.component.html` se eliminaron los enlaces/badges de `+18` y `Juego responsable` del overlay de ubicación.

---

## 4. Detección Global de Teclado Nativo y Web

- **Archivo modificado:** `src/app/app.component.ts`
- **Implementación:**
  - Método `registrarListenersTeclado()` en `ngOnInit()` (limpiado en `ngOnDestroy()`).
  - En plataforma nativa (`Capacitor.isNativePlatform()`), escucha `keyboardWillShow`, `keyboardDidShow`, `keyboardWillHide` y `keyboardDidHide` de `@capacitor/keyboard`.
  - Como respaldo multiplataforma (Android WebView `adjustResize` / navegador móvil), escucha `window.visualViewport` (`resize`), comparando contra `initialViewportHeight` (`< 78%` → abierto, `>= 90%` → cerrado).
  - Alterna la clase `body.keyboard-open` para permitir adaptación reactiva en las vistas de formulario (`login`, `registro`, `recuperar-contrasena`).

---

## 5. Login: Validación Contextual, Estado del Botón y Eliminación de Alertas Bloqueantes

- **Archivos modificados:** `src/app/login/login.page.ts`, `src/app/login/login.page.html`
- **Cambios funcionales:**
  - El botón de envío ya no usa `[disabled]="!email || !password"` (que bloqueaba el evento `submit`), sino `[disabled]="loading"` junto a `[class.is-incomplete]="!email.trim() || !password"` para seguir permitiendo el clic y mostrar feedback contextual.
  - `onSubmit()` valida secuencialmente y asigna `errorMessage` inline (en lugar de `AlertController`):
    - Falta email y contraseña → `'Introduce el usuario y la contraseña'`
    - Falta email → `'Introduce el usuario'`
    - Falta contraseña → `'Introduce la contraseña'`
    - Error de API / credenciales (cuando no es `deletion_reactivable`) → `triggerError(...)` con el mensaje del servidor o `'Email o contraseña incorrectos.'`.
  - `clearError()` limpia `errorMessage` en `(ionInput)`.
  - Eliminado de la vista el componente `<app-age-responsible-badge>` y el toggle de biometría inline (la biometría se configura ahora tras el registro o mediante el botón Face ID/biometría).
  - `recordarPassword()` deja de mostrar una alerta estática y navega a `/recuperar-contrasena` pasando `email` en `router` `state`.

---

## 6. Registro: Simplificación de Campos, Validaciones Inline y Enlace Único Legal

- **Archivos modificados:** `src/app/registro/registro.page.ts`, `src/app/registro/registro.page.html`
- **Cambios funcionales:**
  - Eliminado el campo duplicado `passwordConfirm` de la vista y de la validación (el endpoint `authService.register(email, password, fechaNacimiento)` no lo requiere).
  - `canSubmit` comprueba `aceptarCondiciones`, `email.trim()`, `password` y `fechaNacimiento`; el botón usa `[class.is-incomplete]="!canSubmit"` y `[disabled]="loading"` para emitir validaciones contextuales inline (`errorMessage`) al pulsar:
    - Email vacío, contraseña vacía, longitud `< 8`, fecha vacía, menor de `MIN_GAMBLING_AGE` (18 años via `isAtLeastAge`), o condiciones sin marcar.
  - Sustituida la triple botonera legal (`Términos · Privacidad · Marco legal`) y la dependencia bloqueante `[disabled]="!legalConfigLoaded"` del checkbox por un enlace directo `verCondiciones($event)` hacia `/condiciones-legales` (donde residen las 3 pestañas).
  - Al completarse el registro con éxito (`response.success && response.token`), en lugar de ir directo a `/tabs/tab3`, redirige a `/biometric-setup` pasando `{ email, password }` en `router` `state`.

---

## 7. Nueva Pantalla de Activación Biométrica (`/biometric-setup`)

- **Archivos nuevos:**
  - `src/app/biometric-setup/biometric-setup.module.ts`
  - `src/app/biometric-setup/biometric-setup.page.ts`
  - `src/app/biometric-setup/biometric-setup.page.html`
  - `src/app/biometric-setup/biometric-setup.page.scss`
- **Ruta añadida:** `/biometric-setup` en `src/app/app-routing.module.ts`.
- **Funcionamiento técnico:**
  - Lee `{ email, password }` desde `router.getCurrentNavigation()?.extras?.state`.
  - En nativo (`Capacitor.isNativePlatform()`):
    - Consulta `BiometricService.isBiometryAvailable()`. Si no hay biometría disponible en el dispositivo, salta automáticamente a `authService.navigateToDefaultHome('/tabs/tab3')`.
    - Consulta `BiometricService.getBiometryType()`: asigna `'FACE_ID'` para `BiometryType.faceId` / `BiometryType.faceAuthentication`, y `'TOUCH_ID'` para el resto (huella/Touch ID/Android Biometric).
  - En navegador web: muestra `'FACE_ID'` por defecto y permite alternar a `'TOUCH_ID'` tocando el icono (`toggleBiometryTypeForDev()`).
  - **Aceptar (`enableBiometrics()`):** ejecuta `BiometricService.authenticate()` en nativo; si pasa, llama a `setBiometricEnabled(true)`, guarda credenciales con `saveLoginCredentials(email, password)`, marca la sesión biométrica como desbloqueada (`markBiometricUnlockSessionOk()`) y navega a `navigateToDefaultHome('/tabs/tab3')`.
  - **Cancelar (`skipSetup()`):** llama a `setBiometricEnabled(false)` y navega a `navigateToDefaultHome('/tabs/tab3')`.

---

## 8. Nueva Pantalla de Recuperación y Sustitución de Contraseña (`/recuperar-contrasena`)

- **Archivos nuevos:**
  - `src/app/recuperar-contrasena/recuperar-contrasena.module.ts`
  - `src/app/recuperar-contrasena/recuperar-contrasena.page.ts`
  - `src/app/recuperar-contrasena/recuperar-contrasena.page.html`
  - `src/app/recuperar-contrasena/recuperar-contrasena.page.scss`
- **Ruta añadida:** `/recuperar-contrasena` en `src/app/app-routing.module.ts`.
- **Integración con el backend (`partilot-panel/routes/api.php` → `AppPasswordResetController`):**
  - **Paso 1 (`step = 'solicitar'`):** envía `POST ${environment.apiUrl}/auth/password/forgot` con `{ email }`. Al responder `200`, avanza al Paso 2 mostrando `infoMessage`. Permite también saltar manualmente al Paso 2 (*"Ya tengo un código de recuperación"*).
  - **Paso 2 (`step = 'restablecer'`):** valida `token` no vacío, `password.length >= 8` y `password === passwordConfirm`; envía `POST ${environment.apiUrl}/auth/password/reset` con `{ email, token, password, password_confirmation }`. Si tiene éxito, muestra alerta de confirmación y redirige a `/login` (`replaceUrl: true`).

---

## 9. Condiciones Legales Offline en Memoria y Eliminación de Duplicados

- **Archivos nuevos:**
  - `src/assets/legal/terminos-y-condiciones.html`
  - `src/assets/legal/politica-de-privacidad.html`
  - `src/assets/legal/aviso-legal.html`
  *(Extraídos de `partilot-panel/resources/views/legal/*.blade.php` limpiando directivas Blade).*
- **Archivos modificados:** `src/app/condiciones-legales/condiciones-legales.page.ts`, `src/app/condiciones-legales/condiciones-legales.page.html`
- **Comportamiento anterior:** en `ngOnInit()` consultaba `LegalService.getClientConfig()` en cada entrada; si el servidor no respondía mostraba error, y si respondía incluía tanto `terminos-y-condiciones` como `marco-legal` (que en `LegalAcceptanceService.php` del panel apuntan al mismo contenido) y `politica-de-cookies`.
- **Comportamiento actual:**
  - Trabaja directamente con los 3 documentos únicos (`terminos-y-condiciones`, `politica-de-privacidad`, `aviso-legal`) sin peticiones de red bloqueantes.
  - Lee el HTML precargado en memoria desde `AppWarmupService.getLegalHtml(slug)` y lo renderiza instantáneamente vía `[attr.srcdoc]="safeHtml"` (con fallback al archivo local `[src]="safeUrl"` si aún no estuviera en memoria).
  - Añadido método `goBack()` usando `NavController.back()`.

---

## 10. Configuración Global, Dependencias, Fuentes y Compilación Android

- **`src/index.html`:**
  - Cambiado `<html lang="en">` a `<html lang="es" translate="no" class="notranslate">` + `<meta name="google" content="notranslate" />` para evitar la traducción automática del navegador (que alteraba textos como `"Accede"` → `"Acceder a"`).
  - Añadida carga de Google Fonts `Instrument Sans` (`400, 500, 600, 700`).
- **`src/assets/fonts/MaterialSymbolsRounded.woff2` + `src/global.scss`:**
  - Incorporada localmente la fuente variable `Material Symbols Rounded` (`FILL 0..1`, 532 KB) registrada con `@font-face` y clase `.material-symbols-rounded` (`FILL 0`) para funcionamiento offline en Capacitor.
- **`src/app/app.component.ts`:**
  - Actualizado `StatusBar.setBackgroundColor({ color: '#f5f5f5' })` en nativo para unificar la barra de estado con el fondo de las pantallas.
- **`tsconfig.json`:**
  - Añadido `"skipLibCheck": true` en `compilerOptions`.
- **`package.json` / `package-lock.json`:**
  - Añadida dependencia `animejs` (`^4.5.0` instalada durante pruebas iniciales de splash; actualmente no importada en el bundle).
- **`android/gradle.properties` y `android/gradlew`:**
  - Comentada la ruta fija de Windows `org.gradle.java.home=C:/Program Files/Microsoft/jdk-21.0.10.7-hotspot` para permitir compilación en macOS/Linux usando el JDK 21 del sistema.
  - Añadido permiso de ejecución (`+x`) a `android/gradlew`.

---

## 11. Notas Técnicas para Mantenimiento / Producción

1. **Actualización de textos legales:** al estar embebidos en `src/assets/legal/*.html` y cacheados en memoria, cuando cambie la versión legal de la app habrá que regenerar esos 3 HTML desde `partilot-panel/resources/views/legal/` antes de compilar la nueva versión.
2. **Dependencia `animejs`:** si no se va a usar en futuras pantallas, se puede desinstalar con `npm uninstall animejs` para mantener limpias las dependencias.
3. **Entorno API (`src/environments/environment.ts`):** actualmente sigue apuntando a `http://127.0.0.1:8000/api` para desarrollo local (en emulador Android físico/AVD recordar que `127.0.0.1` apunta al propio dispositivo salvo `adb reverse tcp:8000 tcp:8000` o apuntar a `https://panel.partilot.es/api`).

---

## 12. Barra de Navegación Inferior: Indicador Deslizante, Persistencia en Subrutas y Fondo Continuo (`TabsPage`)

- **Archivos modificados:** `src/app/tabs/tabs.page.ts`, `src/app/tabs/tabs.page.html`, `src/global.scss`
- **Indicador deslizante único (`.tab-active-pill`):**
  - Sustituido el fondo blanco estático por botón (`.tab-selected`) por un único elemento `.tab-active-pill` dentro de cada `<ion-tab-bar class="tab-box">` (Usuario, Vendedor y Gestor) y botones transparentes.
  - `updateActivePill()` y `schedulePillUpdate()` calculan `offsetLeft + offsetWidth / 2 - 32` y desplazan el indicador mediante `translate3d(...)` en `(ionTabsDidChange)`, `NavigationEnd`, `ngAfterViewInit()`, `ionViewWillEnter()` y `resize`.
- **Persistencia en subrutas (`/tabs/notificaciones`, `/tabs/notificacion-detalle`, etc.):**
  - `TabsPage` registra `lastActiveTab` cada vez que hay un `ion-tab-button.tab-selected`.
  - Al navegar a rutas hijas de `/tabs/` que no pertenecen a los 5 botones principales, aplica la clase `.tab-pill-active` al último tab activo (o al Home del rol actual como fallback) para mantener visible tanto el indicador blanco como el icono/texto en `#212529`.
- **Extensión de fondo blanco por detrás del menú flotante (`.white-sheet-bottom`):**
  - `updateWhiteSheetRoute()` activa `isWhiteSheetRoute` en todas las rutas `/tabs/*` excepto las 3 vistas Home (`/tabs/tab3`, `/tabs/vendedor-tab3`, `/tabs/gestor-tab3`).
  - `<ion-tabs [class.white-sheet-bottom]="isWhiteSheetRoute">` junto a `ion-tabs.white-sheet-bottom::after` en `src/global.scss` rellena en `#ffffff` la franja inferior bajo el tab bar flotante.

---

## 13. Home de Usuario (`Tab3Page`): Carga Estática en Memoria

- **Archivos revisados:** `src/app/tab3/tab3.page.ts`, `src/app/tab3/tab3.page.html`, `src/app/tabs/tabs-routing.module.ts`
- **Comportamiento verificado:**
  - `Tab3Page` no realiza llamadas HTTP al inicializar ni al entrar a la vista; el selector de rol consulta el estado ya cargado en memoria/`localStorage` (`AuthService.showRoleSelector()`, `canCliente()`, `canViewVendedor()`, `canManager()`).
  - Tras la primera carga *lazy* del módulo, `<ion-tabs>` mantiene la vista montada en memoria al cambiar entre pestañas.

---

## 14. Notificaciones, Detalle y Gestión Directa de Invitaciones de Rol

- **Archivos modificados:**
  - `src/app/notificaciones/notificaciones.page.ts`, `notificaciones.page.html`, `notificaciones.page.scss`
  - `src/app/notificacion-detalle/notificacion-detalle.page.ts`, `notificacion-detalle.page.html`, `notificacion-detalle.page.scss`
- **Cambios funcionales:**
  - Eliminada la tarjeta superior de resumen y la acción masiva *"Marcar todas como leídas"*; el estado de lectura se actualiza individualmente al abrir cada notificación (`abrirDetalle(n)`).
  - Resolución de avatar del remitente mediante `getImageUrl(entity_image)`: muestra logo de la entidad si existe, círculo neutro si la entidad no tiene logo, o `/assets/logo.svg` cuando el remitente es Partilot (`!entidadNombre && !entity_image`).
  - Añadidos `volver()` (`Location.back()` con fallback) y `abrirMenu()` (`MenuController.open('main-menu')`) en ambas vistas.
  - En `NotificacionDetallePage`, el botón **Gestionar** de invitaciones a vendedor ya no redirige fuera de la pantalla, sino que abre un modal integrado (`modalGestionAbierto`) que ejecuta `LegalService.respondRoleInvitation(key, 'accept' | 'reject')`, refresca el token (`AuthService.refreshToken()`), activa modo vendedor si procede y redirige tras completar la respuesta.

---

## 15. Arquitectura Compartida de Cabecera y Cuerpo Blanco (`AppSheetHeaderComponent`)

- **Archivo nuevo:** `src/app/shared/app-sheet-header/app-sheet-header.component.ts` (componente *standalone* con entradas `[showBack]`, `[defaultBackHref]`, `[customBack]` y salida `(backClick)`).
- **Estilos globales añadidos en `src/global.scss`:** `.app-sheet-header`, `.app-sheet-toolbar`, `.app-sheet-header-row`, `.app-back-circle-btn`, `.app-header-actions`, `.app-header-icon-btn`, `.app-sheet-content`, `.app-sheet-container` y `.app-sheet-panel`.
- **Vistas migradas a la estructura común (cabecera `#f5f5f5` + panel blanco redondeado a altura completa, excluyendo las 3 Home):**
  - Tabs principales: `cartera`, `historial`, `resultados`, `escaner`, `venta`, `gestor-participaciones`, `gestor-vendedores`, `gestor-devolucion`, `gestor-pago`.
  - Vistas secundarias y del menú: `cobrar-gestionar`, `digitalizar-participacion`, `gestor-asignacion`, `comprobar-numero`, `comprobar-participacion`, `loteria-social`, `perfil` (con sus correspondientes `*.module.ts` y `*.page.html`).
- **Verificación de compilación:** comprobado sin errores con `npx ngc -p tsconfig.app.json --noEmit` y `ng serve`.

---

## 16. Punto de Continuación (24/11/2026)

- **Completado hasta el momento:**
  - Ajustes de cabecera, espaciado y tarjetas en la Home de Usuario (`tab3`).
  - Animación deslizante del indicador blanco en la barra inferior (`TabsPage`), persistencia de la pestaña activa en subrutas y fondo blanco continuo por detrás del menú.
  - Rediseño completo de **Notificaciones** (`/tabs/notificaciones`) y **Detalle de Notificación** (`/tabs/notificacion-detalle`), incluyendo avatares por remitente y modal integrado para aceptar/rechazar invitaciones de vendedor.
  - Creación de `AppSheetHeaderComponent` y estilos globales `.app-sheet-*` aplicados como base a todas las pestañas y vistas principales (excepto las 3 Home).
- **Siguiente paso para retomar:**
  1. Rediseñar el contenido interno de las secciones ya envueltas en `.app-sheet-panel` siguiendo los diseños de Figma (Cartera, Historial, Resultados/Sorteos, Escáner, etc.).
  2. Valorar si se aplica también `AppSheetHeaderComponent` + `.app-sheet-*` a las pantallas auxiliares restantes (`config-venta`, `cuenta-cobro`, `movimientos`, `preguntas-frecuentes`, `juego-responsable`, `condiciones-legales`, `documento-legal`, `regalar-participacion`, `venta-manual`, `venta-qr`, `eliminar-cuenta`).
  3. Probar visualmente los flujos completos en los tres perfiles (Usuario, Colaborador y Gestor).

---

## 17. Regla Estructural de Scroll Fijo y Menú Inferior Flotante (25/11/2026)

- **Comportamiento fijo del contenedor (patrón Búho Lotero aplicado a todas las secciones excepto las 3 Home):**
  - `ion-content.app-sheet-content` en `src/global.scss` usa `--overflow: hidden` (el `ion-content` no hace scroll).
  - `.app-sheet-container` usa `height: 100%; min-height: 0; overflow: hidden; display: flex; flex-direction: column;` para mantener fijos la cabecera gris (`#f5f5f5`) y los bordes superiores redondeados (`28px`) del cuerpo blanco.
  - `.app-sheet-panel` (y sus equivalentes `.lista-panel` en `notificaciones.page.scss` y `.detalle-panel` en `notificacion-detalle.page.scss`) usa `flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior-y: contain;` para que **solo haga scroll el contenido interior**.
- **Menú inferior verdaderamente flotante (`ion-tab-bar.tab-box` en `src/global.scss`):**
  - Cambiado de `position: relative` a `position: absolute !important` (`left: 5%; bottom: calc(24px + env(safe-area-inset-bottom, 0px)); width: 90%; margin: 0; --border: 0;`), fuera del flujo flex de `<ion-tabs>`.
  - Eliminada la franja opaca `ion-tabs.white-sheet-bottom::after` para que `<ion-content>` ocupe el **100 % del alto** de pantalla y el contenido en scroll pase por detrás de la píldora flotante sin cortes.

---

## 18. Registro: Selector Modal de Fecha de Nacimiento

- **Archivos modificados:** `src/app/registro/registro.page.ts`, `src/app/registro/registro.page.html`, `src/app/registro/registro.page.scss`
- **Problema anterior:** `<ion-input type="date">` oculto con `opacity: 0.01` impedía abrir/escribir cómodamente la fecha en navegador web.
- **Implementación actual:**
  - Sustituido por un botón `.input-wrap-date` que abre un `<ion-modal class="datetime-popup-modal">` con `<ion-datetime presentation="date" [preferWheel]="true" locale="es-ES" [max]="maxBirthDate" [value]="fechaNacimiento || defaultBirthDate">` (`defaultBirthDate = '1995-01-01'`), botones `Cancelar` / `Aceptar`, y visualización formateada `dd/mm/aaaa` (`fechaNacimientoLabel`) manteniendo el valor ISO `YYYY-MM-DD` para `isAtLeastAge(...)` y `AuthService.register(...)`.

---

## 19. Rediseño del Menú Lateral (`AppComponent`)

- **Archivos modificados:** `src/app/app.component.html`, `src/app/app.component.scss`, `src/app/app.component.ts`
- **Estructura y navegación:**
  - Sustituido `<ion-header>/<ion-toolbar>` y el logo HTML antiguo por `.menu-top-bar` con `/assets/logo_menu.svg` y botón de cierre (`close`).
  - Anchura `292px` (`--max-width: 85vw`), esquinas izquierdas redondeadas `10px` (`border-top-left-radius: 10px; border-bottom-left-radius: 10px;`) y tipografía `Poppins` (`16.5px`, `font-weight: 500`, `letter-spacing: -0.1px`).
  - **Agrupación de opciones (Usuario):**
    1. Bloque principal: `Home` (`/tabs/tab3`), `Cartera` (`/tabs/tab1`), `Historial` (`/tabs/tab2`), `Sorteo` (`/tabs/tab4`), `Loteria social` (`/loteria-social`), `Escaner` (`/tabs/tab5`), `Notificaciones` (`/tabs/notificaciones`, con badge naranja `#f49200`). Retirados *Comprobar participación* y *Comprobar número*.
    2. Bloque legal/ayuda (`.menu-section-gap`): `FAQ` (`/preguntas-frecuentes`), `Juego Responsable` (`/juego-responsable`), `Condiciones Legales` (`/condiciones-legales`).
    3. Bloque de cuenta (`.menu-section-gap`): `Perfil` (`/tabs/perfil`).
  - Aplicado `routerLinkActive="active"` para resaltar la ruta actual con píldora `#212529` y filtros CSS (`brightness(0) invert(0.13)` en reposo / `none` en activo) para adaptar los SVG blancos de `/assets/menu/*.svg`.
  - Tarjeta inferior `.user-info` flotante (`border-radius: 14px`) y **solo informativa** (eliminado `button` y `routerLink="/perfil"`; solo actúa el botón de cerrar sesión).
  - En `obtenerNombreCompleto(user)`, si el backend autogeneró `user.name` con el prefijo del email y no hay apellidos, se muestra `'Usuario'` hasta que el usuario rellene sus datos reales.

---

## 20. Perfil / Mis Datos, Preferencias y Editor Circular de Avatar

- **Rutas actualizadas:**
  - `src/app/tabs/tabs-routing.module.ts`: añadida ruta hija `perfil` (`/tabs/perfil`) para mostrar la barra inferior flotante.
  - `src/app/app-routing.module.ts`: `/perfil` redirige a `/tabs/perfil`.
- **Servicio (`src/app/core/services/auth.service.ts`):**
  - Añadidos `getProfile()` (`GET /api/profile`), `updateProfile(data)` (`PUT /api/profile`) y `uploadAvatar(file)` (`POST /api/profile/avatar`), actualizando `localStorage` (`'user'`) en cada respuesta exitosa.
- **Vista (`src/app/perfil/perfil.page.ts`, `perfil.page.html`, `perfil.page.scss`):**
  - **Cabecera:** avatar circular (`78px`) con icono `add_a_photo` o foto actual, nombre calculado (`'Usuario'` si no tiene nombre real/apellidos) y correo.
  - **Tarjeta `General`:** botón `Editar` → `Cancelar` / `Guardar` con 7 campos editables (`name`, `last_name`, `last_name2`, `email`, `phone`, `birthday` mediante selector modal `datetime-popup-modal`, `nif_cif`).
  - **Tarjeta `Notificaciones`:** interruptores `.partilot-switch` (`44px × 24px`, `#d1d5db` apagado / `#212529` encendido) para `Notificaciones Push`, `Campañas Promocionales` (persistidos en `localStorage`) y `Acceso Biométrico` (si `biometricReady`).
  - **Bloque `Cerrar Cuenta`:** botón `Eliminar` que navega a `/eliminar-cuenta`.
  - **Editor / recortador circular de foto de perfil (`.avatar-cropper-overlay`):** visor `260px` con máscara circular `220px`, arrastre táctil/ratón (`onCropPointerDown/Move/Up`), controles de zoom (`-` / slider / `+` de `1x` a `3x`), botón *"Elegir otra foto de la galería"* y exportación en `<canvas>` (`400×400` JPEG) subida automáticamente a `POST /api/profile/avatar`.

---

## 21. Endpoints de Perfil en API Local (`partilot-panel`) y Estado Git

- **Archivos modificados en `partilot-panel` (rama `feat/entity-billing-switches`):**
  - `routes/api.php`: registradas dentro de `Route::prefix('profile')` las rutas `GET /api/profile`, `PUT /api/profile` y `POST /api/profile/avatar` bajo `auth.api`.
  - `app/Http/Controllers/UserController.php`: implementados `apiGetProfile`, `apiUpdateProfile` (validación de `name`, `last_name`, `last_name2`, `email` único, `phone`, `birthday`, `nif_cif` + sincronización vía `updateLinkedSellers`) y `apiUploadAvatar` (almacenamiento en disco `public/users`).
  - Ejecutado `php artisan storage:link` en `partilot-panel` para servir imágenes subidas desde `/storage/users/...`.
- **Estado de despliegue / Git:**
  - Los cambios del backend están en local (`partilot-panel` → BD `partilot_audit_local`); la cuenta GitHub activa (`Calle24`) solo tiene permiso de lectura en `jorgesolano92/partilot.git` (`HTTP 403` en push), por lo que quedan listos en local para subirlos de golpe cuando se disponga de acceso de escritura o vía Pull Request.
- **Verificación:** `php -l` en `UserController.php` y `routes/api.php` sin errores; `npx ngc -p tsconfig.app.json --noEmit` sin errores; `ng serve` compilando correctamente (`✔ Compiled successfully.`).

---

## 22. Persistencia y Lógica Real de Preferencias de Notificaciones y Campañas Promocionales

- **Migración nueva (`partilot-panel`):** `database/migrations/2026_11_25_000001_add_notification_preferences_to_users_table.php` (ejecutada en `partilot_audit_local`), añadiendo a `users`:
  - `push_notifications` (`boolean`, por defecto `true`).
  - `promo_campaigns` (`boolean`, por defecto `false` para cumplimiento RGPD/LSSI *opt-in*).
- **Modelo y Controlador (`partilot-panel`):**
  - `app/Models/User.php`: `shouldExcludeFromOperationalPushRecipients()` excluye automáticamente a los usuarios con `push_notifications` en `false`/`0` en todos los envíos push (`NotificationController`, `ParticipationObserver`, `AppInboxNotificationService`). Añadidos además `wantsPromoCampaigns()` y `scopePromoOptIn()`.
  - `app/Http/Controllers/UserController.php`: `apiUpdateProfile()` valida y persiste `push_notifications` y `promo_campaigns`.
- **App (`partilot-app-work`):**
  - `src/app/core/services/auth.service.ts`: `updateProfile()` acepta `push_notifications?: boolean` y `promo_campaigns?: boolean`.
  - `src/app/perfil/perfil.page.ts`: sincroniza ambos interruptores desde/hacia `/api/profile`, y `onPushToggle()` ejecuta `PushNotificationsService.syncTokenWithBackend()` al activar o `unregisterFromBackend()` al desactivar (con reversión visual y toast si falla la red).
- **Verificación:** `php artisan migrate`, `php -l` (`User.php`, `UserController.php`), `npx ngc -p tsconfig.app.json --noEmit` y `ng serve` sin errores.

---

## 23. Perfil: Toast Rediseñado, Inmutabilidad de Fecha/DNI y Validación Oficial de NIF/NIE/CIF

- **Aviso de guardado (`perfil.page.ts` + `src/global.scss`):**
  - Sustituido el toast verde estándar por un `ion-toast` con clase personalizada `partilot-toast` (fondo oscuro `#212529`, texto blanco, acento naranja `#f49200` e icono `checkmark-circle`, flotando centrado sobre la barra inferior de tabs).
- **Bloqueo tras introducción (`perfil.page.ts`, `perfil.page.html`, `UserController.php`):**
  - La **fecha de nacimiento (`birthday`)** no se permite modificar en edición una vez registrada.
  - El **DNI/NIF/NIE (`nif_cif`)**, una vez introducido y guardado con formato válido, queda bloqueado para futuras modificaciones tanto en la UI como en el backend (`apiUpdateProfile()`).
- **Reglas de construcción de NIF/DNI/NIE/CIF (sincronizadas con el panel de control):**
  - Implementada la validación completa en cliente (`perfil.page.ts`) y servidor (`UserController.php` en `partilot-panel`):
    - **DNI:** 8 dígitos + letra de control (`TRWAGMYFPDXBNJZSQVHLCKE`).
    - **NIE:** prefijo `X`/`Y`/`Z` convertido a `0`/`1`/`2` + 7 dígitos + letra de control.
    - **CIF:** letra de organización + 7 dígitos + dígito/letra de control.
  - Si no cumple la norma de construcción, la app avisa antes de guardar y no persiste el dato erróneo.

---

## 24. Rediseño de Mi Cartera (`/tabs/tab1`)

- **Archivos modificados:** `src/app/cartera/cartera.page.html`, `src/app/cartera/cartera.page.scss`
- **Cambios visuales y funcionales:**
  - **Cabecera limpia:** icono `account_balance_wallet` (`material-symbols-rounded`), título **Mi Cartera** y subtítulo *Gestiona tus participaciones*.
  - **Eliminación de filtros:** retirado `<app-participation-list-filters>` de la vista de Cartera.
  - **Botones de acción principales (2 píldoras):** **Digitalizar / Vincular** (navega a `/tabs/digitalizar-participacion`) y **Cobrar / Gestionar** (navega a `/tabs/cobrar-gestionar`).
  - **Tarjetas de participación:** diseño compacto con miniatura de la participación, nombre de entidad, fecha de sorteo con icono de calendario, badge de estado (`Pagada`, `Caducada`, etc.), número en negrita, importe del premio, icono circular `>` y borde azul resaltado (`.is-highlighted`) cuando es cobrable con premio.
  - **Estado vacío (`.empty-state`):** utiliza el mismo icono `account_balance_wallet`, elimina el botón central y muestra únicamente el aviso informativo para digitalizar o vincular la primera participación desde las opciones superiores.

---

## 25. "Vincular con código" integrado en Digitalizar / Vincular (`/tabs/digitalizar-participacion`)

- **Archivos modificados:** `src/app/digitalizar-participacion/digitalizar-participacion.page.html`, `src/app/digitalizar-participacion/digitalizar-participacion.page.ts`
- **Flujo unificado en 3 opciones (`paso === 'elegir'`):**
  1. **Escanear código** (escáner QR nativo).
  2. **Añadir manualmente (solo referencia)** (`paso === 'manual'`).
  3. **Vincular con código** (`paso === 'vincular'`): nuevo paso dedicado para introducir el código alfanumérico de venta digital proporcionado por el vendedor (sin `0`, `o` ni `O`), conectado a `CarteraService.claimPendingDigitalByCode(code)`. Al vincular con éxito, notifica el cambio de cartera y redirige a `/tabs/tab1`.

---

## 26. Punto de Reanudación (25/11/2026)

- **Estado de compilación:** `npx ngc -p tsconfig.app.json --noEmit` (exit 0) y `ng serve` (`✔ Compiled successfully.`).
- **Servidores locales activos durante la sesión:**
  - App Angular/Ionic: `http://localhost:4200/` (`partilot/partilot-app-work`).
  - API Laravel local: `http://localhost:8000/` (`partilot/partilot-panel`, BD `partilot_audit_local`).
- **Completado hasta ahora:** Splash/Bienvenida, Login, Registro, Biometría, Recuperar contraseña, Condiciones legales, Scroll fijo + tab bar flotante, Menú lateral, Perfil/Mis datos (con avatar, preferencias push/promo, bloqueo fecha/DNI y validación NIF/NIE/CIF), Mi Cartera (`/tabs/tab1`) y Digitalizar / Vincular (`/tabs/digitalizar-participacion`).
- **Siguiente paso sugerido al retomar:** Revisar y rediseñar las siguientes secciones del flujo de usuario (p. ej. **Cobrar / Gestionar**, **Historial**, **Sorteos** o **Escáner**) y realizar prueba visual en navegador/dispositivo de **Mi Cartera** + **Digitalizar / Vincular**.

---

## 27. Corrección de Centrado del Menú Inferior Flotante (`src/global.scss`)

- **Archivo modificado:** `src/global.scss`
- **Problema detectado:** `width: 90%; left: 5%;` combinado con `min-width: 58px; margin: 0 6px;` en `ion-tab-button` desplazaba visualmente la píldora inferior hacia la izquierda en pantallas móviles estrechas.
- **Solución:** `.tab-box` pasa a `left: 16px; right: 16px; width: auto; max-width: 440px; margin: 0 auto;` y `ion-tab-button` ajusta `min-width: 54px; margin: 0 3px;` para garantizar centrado simétrico en cualquier resolución.

---

## 28. Simplificación de Digitalizar Participación, Aviso con *"No volver a mostrar"* y Consulta de Terceros

- **Archivos modificados:**
  - App: `src/app/digitalizar-participacion/digitalizar-participacion.page.html`, `digitalizar-participacion.page.ts`, `digitalizar-participacion.page.scss`
  - API local (`partilot-panel`): `app/Http/Controllers/ParticipationController.php`
- **Cambios funcionales y visuales:**
  - **Menú inicial y entradas:** rediseñados los 3 botones de `Digitalizar / Vincular` como píldoras limpias sin flecha (`Escanear código`, `Añadir manualmente`, `Vincular con código`), eliminando la doble tarjeta blanca y las etiquetas `ion-label position="floating"` que pisaban el placeholder (sustituidas por `.field-group` / `.input-wrap` con borde negro al enfocar y botón de cabecera único para volver).
  - **Detalle unificado con único botón `Digitalizar`:** eliminados los dos bloques legales con checkboxes y los botones *Guardar en almacén* y *Volver*. Muestra entidad centrada, imagen, número en grande, caja gris con importes, línea en cursiva `Nº - Nº Referencia` y el botón píldora **Digitalizar**.
  - **Popup de aviso (`partilot_skip_digitalize_warning`):** al pulsar **Digitalizar**, avisa de que el valor sigue estando en el papel físico (no tirarlo ni eliminarlo, no se puede regalar) con `Cancelar`, `Aceptar` y casilla `No volver a mostrar` persistida en `localStorage`.
  - **Toast temporal sin clic extra:** al completarse la digitalización, muestra `partilot-toast` durante `2400 ms` y redirige automáticamente a `/tabs/tab1`.
  - **Bloqueo único con consulta de terceros:** `ParticipationController::apiCheckByReference()` devuelve `200` con `status = 'already_other'` y los datos de la participación cuando ya está digitalizada por otro usuario, permitiendo consultar si tiene premio pero ocultando el botón **Digitalizar**.

---

## 29. Mi Cartera: Detalle Diferenciado (Digital vs. Física) y Estado *"En gestión"*

- **Archivos modificados:** `src/app/cartera/cartera.page.html`, `src/app/cartera/cartera.page.ts`, `src/app/cartera/cartera.page.scss`, `src/app/cobrar-gestionar/cobrar-gestionar.page.html`, `src/app/cobrar-gestionar/cobrar-gestionar.page.scss`
- **Diferenciación visual y de negocio (`is_digital`):**
  - `puedeRegalar()` en `cartera.page.ts` comprueba `participacion.is_digital === false` para impedir regalar participaciones físicas digitalizadas desde papel.
  - **Digitales (`is_digital: true`):** caja gris en detalle con botón **Regalar** (`send`) y etiqueta inferior **`Participación digital`** (`.digital-pill`).
  - **Físicas digitalizadas (`is_digital: false`):** caja gris con **borde azul** (`.is-physical`), sin botón *Regalar* y con línea inferior en cursiva `Nº - Nº Referencia`.
  - Retirado el borde azul de `.participacion-card` (`.is-highlighted`) y las filas redundantes de `Premio:` / `Cobro:` en el desplegable.
- **Estado *"En gestión"* para premios pendientes de fondos (`block_reason === 'funds_pending'`):**
  - Sustituido el badge rojo *Bloqueado* por el badge ámbar clicable **`En gestión`** (`.premio-en-gestion`).
  - Al tocar **`En gestión`** en *Mi Cartera*, se abre un modal enriquecido (`premioEnGestionModal`) con icono de celebración, importe destacado e información sobre la coordinación de fondos con la entidad.
  - En *Cobrar / Gestionar*, actualizada la sección a **Premios en gestión** con el mismo aviso explicativo.

---

## 30. Rediseño de *Cobrar / Gestionar* y Menú Flotante de Resumen

- **Archivos modificados:** `src/app/cobrar-gestionar/cobrar-gestionar.page.html`, `src/app/cobrar-gestionar/cobrar-gestionar.page.scss`
- **Cambios visuales:**
  - Cabecera unificada (`confirmation_number` + **Cobrar / Gestionar** + *Gestiona tus participaciones*).
  - Botones superiores de modo en píldora (`#212529` en el modo activo con texto blanco; `#f3f4f6` en el inactivo).
  - Tarjetas limpias de participaciones cobrables/donables que pasan a **fondo oscuro (`#1f2428`)** con texto blanco y premio en verde al seleccionarse.
  - Barra flotante de resumen (`.footer-actions`) reposicionada a `bottom: calc(108px + env(safe-area-inset-bottom, 0px))` para quedar visible justo encima del menú inferior flotante, con `Importe total` en píldora blanca y botón naranja **Cobrar** / **Donar / Generar**.

---

## 31. Datos Ficticios en BD Local (`partilot_audit_local`) y Estado Actual (25/11/2026)

- **Entidad ficticia creada:** `Club Taurino Logroñés` (`entity_id = 5`, `reserve_id = 28`, nº `62119`, sorteo `102/26` del `22/12/2026`, `4,50 € + 0,50 € = 5,00 €`), con `100` participaciones físicas (`set_id = 27`) y `100` participaciones digitales (`set_id = 28`) e imagen en `public/uploads/design_snapshots/club_taurino_digital.jpg`.
- **Pruebas de cobro habilitadas:** `4` participaciones premiadas (`20,00 €` c/u = `80,00 €`, `set_id = 2`, nº `77777`) asignadas al usuario de prueba (`user_id = 224`) con `funds_status = 'confirmed'` en `entity_lottery_prize_settings` y `draw_date` de `lottery_id = 78` actualizado a `2026-11-14`.
- **Verificación:** `ng serve` compilando sin errores (`✔ Compiled successfully.`) y `php -l` sin errores.
- **Siguiente paso sugerido:** Probar el flujo completo de cobro/donación dentro de **Cobrar / Gestionar** (modales de datos personales, IBAN, confirmación y código de recarga) y continuar con **Historial**, **Sorteos** y **Escáner**.

---

## 32. Bloqueos Funcionales y Fallos Detectados en Flujos Previos

Resumen de incidencias reales detectadas al auditar y probar los flujos originales de la aplicación:

1. **Barra de acción de *Cobrar / Gestionar* oculta tras el tab bar:** `.footer-actions` usaba `position: fixed; bottom: 0;`, quedando tapada por la barra de pestañas flotante e impidiendo ver el `Importe total` o pulsar **Cobrar** tras seleccionar participaciones. Corregido posicionándola en `bottom: calc(108px + env(safe-area-inset-bottom, 0px))`.
2. **Etiqueta alarmante *"Bloqueado"* por falta de fondos:** cuando `block_reason === 'funds_pending'` (la entidad aún está tramitando el ingreso), la tarjeta mostraba un badge rojo de *"Bloqueado"* sin explicación contextual. Sustituido por **`En gestión`** en ámbar con modal explicativo y sección dedicada en *Cobrar / Gestionar*.
3. **Regalo habilitado sobre participaciones físicas (`puedeRegalar`):** la regla anterior solo comprobaba `is_storage` y `can_gift`, permitiendo mostrar *Regalar* en participaciones físicas digitalizadas. Corregido comprobando `participacion.is_digital === false`.
4. **Input de fecha de nacimiento inaccesible en Registro:** `<ion-input type="date">` oculto con `opacity: 0.01` impedía abrir o escribir la fecha en navegador web. Sustituido por selector modal `<ion-datetime>`.
5. **Etiqueta flotante superpuesta en entradas manuales:** `<ion-label position="floating">` con `placeholder` pisaba el texto en *Número de referencia* y *Código de vinculación*. Sustituido por `.field-group` + `.input-wrap`.
6. **Desfase de numeración de `tickets` y estados en datos semilla locales (`partilot_audit_local`):** el `set_id = 1` tenía `tickets.n` basado en `7321` en lugar de `1` (provocando *No encontrada* en `Set::participationNumberForReference()`), el sorteo `78` figuraba en `2025-12-22` (ocultando premios en *Cartera* como caducados) y `entity_lottery_prize_settings` tenía `funds_status = 'pending'` por 20 € de diferencia.
7. **Terceros bloqueados sin consulta en papeletas digitalizadas:** `apiCheckByReference` devolvía `422` sin datos cuando una papeleta física ya tenía dueño (`already_other`). Ajustado a `200` con datos y premio de solo consulta, sin permitir añadirla a otra cartera.
8. **Modal *Datos Necesarios* mostrado siempre aunque el perfil ya estuviera completo (`cobrar-gestionar.page.ts`):** `abrirModalDatos()` abría `mostrarModalDatos = true` incondicionalmente, obligando al usuario a confirmar nombre, apellidos y NIF incluso teniéndolos ya guardados en su perfil (y su botón `Guardar` quedaba además tapado por el tab bar flotante). Corregido con `tieneDatosPersonalesCompletos()` para saltar directamente al modal de cuenta bancaria (`mostrarModalCuenta = true`) cuando los 3 campos ya existen, y rediseñado el modal en píldora con margen inferior suficiente.

---

## 33. Corrección P0 (`T-01` / `SEC-01`): Biometría Segura sin Contraseña en Texto Plano (26/11/2026)

- **Dependencia añadida:** `@aparajita/capacitor-secure-storage@^7.0.0` (almacenamiento cifrado en Keychain en iOS y Android Keystore).
- **Archivos modificados:**
  - `src/app/core/services/biometric.service.ts`
  - `src/app/core/services/auth.service.ts`
  - `src/app/biometric-setup/biometric-setup.page.ts`
  - `src/app/login/login.page.ts`
  - `src/app/perfil/perfil.page.ts`
- **Cambios realizados:**
  - **Eliminada la persistencia de contraseña:** suprimida la interfaz `StoredBiometricCredentials` y los métodos `saveLoginCredentials` / `getStoredLoginCredentials`.
  - **Migración y limpieza automática:** `BiometricService` purga automáticamente cualquier clave heredada `biometric_login_credentials` en `localStorage` al inicializar, al guardar y al limpiar sesión (`purgeLegacyPlaintextCredentials()`).
  - **Token revocable en almacén seguro nativo:** `saveBiometricToken(token)`, `getBiometricToken()` y `clearBiometricToken()` almacenan exclusivamente el token de sesión en `SecureStorage` en dispositivos nativos (sin guardar contraseñas en web ni `localStorage`).
  - **Autenticación y rotación de token:** `AuthService.loginWithBiometricToken(token)` valida y rota el token contra `POST /api/auth/refresh`, actualizando el token en `SecureStorage` tras cada acceso biométrico y limpiándolo si el servidor responde `401` o al cerrar sesión.
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores y búsqueda global sin referencias residuales a `saveLoginCredentials` / `getStoredLoginCredentials`.

---

## 34. Corrección P0 (`T-02` / `FIN-01` + `SEC-04`): Historial Real sin Datos Ficticios y Segregado por Usuario (26/11/2026)

- **Archivos modificados:**
  - `src/app/core/services/auth.service.ts`
  - `src/app/historial/historial.page.ts`, `src/app/historial/historial.page.html`
  - `src/app/escaner/escaner.page.ts`, `src/app/venta-qr/venta-qr.page.ts`, `src/app/venta-manual/venta-manual.page.ts`, `src/app/venta/venta.page.ts`
- **Cambios realizados:**
  - **Eliminados los 7 movimientos ficticios:** suprimido en `HistorialPage.cargarHistorialDesdeLocalStorage()` el bloque de datos de ejemplo (que generaba y persistía venta, digitalización, regalos, cobro de `25,00 €`, donación de `25,00 €` y código de recarga de `25,00 €`).
  - **Segregación por cuenta y rol (`AuthService`):** añadidos `getHistorialStorageKey()`, `getLocalHistorial()`, `setLocalHistorial()`, `appendLocalHistorial()` y `clearLocalHistorialCaches()` usando la clave `historial_u${userId}_${rol}`.
  - **Limpieza al cerrar sesión y purga heredada:** cualquier lectura/escritura elimina la clave global `'historial'`, y `AuthService.clearSession()` borra todas las claves `historial_*` al salir.
  - **Visibilidad de errores de red (`historial.page.html`):** muestra estado de error si no hay datos previos, y un banner de aviso si hay error de red sobre una copia real anterior.
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores y búsqueda global sin referencias a `localStorage` con clave `'historial'`.

---

## 35. Corrección P1 (`T-03` / `REL-05`): Carga Progresiva y Ventana de 12 Meses en Mi Cartera (26/11/2026)

- **Archivos modificados:** `src/app/cartera/cartera.page.ts`, `src/app/cartera/cartera.page.html`, `src/app/cartera/cartera.page.scss`
- **Cambios realizados:**
  - **Ventana temporal ampliada (`buildWalletListQuery()`):** amplía `date_from` a 12 meses atrás (el servidor ya excluye automáticamente las participaciones caducadas mediante `applyWalletValidityToWalletItem`), evitando ocultar participaciones de sorteos anuales compradas con más de 3 meses de antelación.
  - **Paginación progresiva sin filtros visuales:** añadidos `hasMorePages`, `cargarMasParticipaciones()` (concatena páginas siguientes deduplicando por `id`) y `onPanelScroll()` sobre `.app-sheet-panel`, junto con el botón píldora *"Cargar más (X de Y)"* al final de la lista.
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 36. Corrección P1 (`T-04` / `REL-01` + `REL-02`): Caché Segura y Errores de Red en Cartera y Resultados (26/11/2026)

- **Archivos modificados:**
  - `src/app/core/services/auth.service.ts`
  - `src/app/cartera/cartera.page.ts`, `cartera.page.html`, `cartera.page.scss`
  - `src/app/resultados/resultados.page.ts`, `resultados.page.html`
- **Cambios realizados:**
  - **Caché por usuario (`AuthService`):** añadidos `getUserCache<T>(prefix)`, `setUserCache<T>(prefix, items)` y `clearUserCachesByPrefix(prefix)`. `clearSession()` limpia `cartera_u*` al cerrar sesión.
  - **Mi Cartera (`cartera.page.*`):** ante error de red no borra ni muestra *"No tienes participaciones aún"*; si hay copia válida previa la muestra con banner `.network-banner`, hora de actualización y botón **Reintentar**; si no hay copia previa, muestra estado de error `cloud_off` con **Reintentar**.
  - **Resultados (`resultados.page.*`):** persiste última respuesta válida en `partilot_resultados_cache` con marca horaria; ante error de red diferencia entre respaldo en caché (banner + **Reintentar**) y error sin respaldo, evitando mostrar falsamente *"No hay resultados disponibles"*.
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 37. Corrección P1 (`T-05` / `FIN-09` Servidor): Bloqueo de Regalo de Participaciones Físicas en Backend (26/11/2026)

- **Archivo modificado (`partilot-panel`):** `app/Services/ParticipationGiftService.php`
- **Cambios realizados:**
  - En `assertGiftableBeforeDraw()`, se comprueba `LotteryDigitalizationService::isPhysicalParticipation($participation)`. Si es física, lanza `InvalidArgumentException('Las participaciones físicas digitalizadas no se pueden regalar.')`, lo que bloquea automáticamente `POST /api/participations/gift` (`422`), `createGift()` y fuerza `can_gift = false` en `formatParticipationForWallet()`.
  - **Regla de cobro presencial verificada:** en `EntityLotteryPrizePaymentService::evaluateOnlineCollection()`, si la entidad está en modo `presencial`, las participaciones físicas digitalizadas reciben `cobrable = false` (`block_reason = 'mode_presencial'`), mostrando el premio solo a título informativo hasta que la entidad registre el pago del papel físico (`Pagada`).
- **Verificación:** `php -l` sin errores en `ParticipationGiftService.php`.

---

## 38. Corrección P1 (`T-06` / `ACC-01`): Alineación del Enlace de Recuperación de Contraseña (26/11/2026)

- **Archivos modificados:**
  - `partilot-panel/app/Services/CommunicationEmailService.php`
  - `partilot-app-work/src/app/app-routing.module.ts`
  - `partilot-app-work/src/app/app.component.ts`
  - `partilot-app-work/src/app/recuperar-contrasena/recuperar-contrasena.page.ts`
- **Cambios realizados:**
  - **Enlace de correo (`CommunicationEmailService.php`):** `AppPasswordResetMail` ahora genera `${webapp_url}/recuperar-contrasena?token=...&email=...`.
  - **Compatibilidad retroactiva (`app-routing.module.ts` y `app.component.ts`):** se mantiene registrada la ruta `/restablecer-contrasena` apuntando a `RecuperarContrasenaPageModule` y exenta en `esRutaExentaUbicacion()`, de modo que los correos enviados previamente sigan funcionando.
  - **Pre-relleno automático (`recuperar-contrasena.page.ts`):** `ngOnInit()` lee `email` y `token` desde `ActivatedRoute.queryParams`, los asigna automáticamente y pasa a `step = 'restablecer'` cuando llega `token`, validando además que `email` no esté vacío antes de enviar `/auth/password/reset`.
- **Verificación:** `php -l` en `CommunicationEmailService.php` y `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 39. Corrección P1 (`T-07` / `SEC-02`): Caducidad, Revocación y Almacenamiento Seguro de Tokens (26/11/2026)

- **Archivos modificados / creados:**
  - `partilot-panel/app/Http/Controllers/AuthController.php`
  - `partilot-panel/app/Http/Middleware/AuthenticateApiToken.php`
  - `partilot-app-work/src/app/core/services/session-token.service.ts` *(nuevo)*
  - `partilot-app-work/src/app/app.module.ts`
  - `partilot-app-work/src/app/core/interceptors/auth.interceptor.ts`
  - `partilot-app-work/src/app/core/services/auth.service.ts`
  - `partilot-app-work/src/app/core/services/biometric.service.ts`
  - `partilot-app-work/src/app/core/services/push-notifications.service.ts`
- **Cambios realizados:**
  - **Emisión unificada y TTL (`AuthController::issueApiToken`):** TTL confirmado de **30 días** (`now()->addDays(30)`), renovable mediante `POST /api/auth/refresh`. Cada token incluye ahora `jti` (UUID único), `iat` y `pwd_fp` (huella de 16 caracteres del hash de contraseña).
  - **Revocación real en `logout` y cambio de contraseña (`AuthenticateApiToken` + `apiLogout`):** `apiLogout()` registra `revoked_api_token:<jti>` en `Cache` hasta la expiración del token; `AuthenticateApiToken` rechaza con HTTP `401` cualquier token cuyo `jti` esté revocado o cuya huella `pwd_fp` no coincida con la contraseña actual del usuario.
  - **Almacenamiento seguro nativo (`SessionTokenService`):** en plataformas nativas (Android/iOS), el token se guarda en `@aparajita/capacitor-secure-storage` (`partilot_session_token`), se migra automáticamente cualquier `token` legado de `localStorage` y se elimina de `localStorage`, manteniendo caché síncrona en memoria hidratada en el arranque (`provideAppInitializer`) para interceptores y guards.
- **Verificación:** `php -l` en `AuthenticateApiToken.php` y `AuthController.php`, y `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 40. Corrección P1 (`T-08` / `NOT-03`): Propagación de Errores al Sincronizar Token FCM (26/11/2026)

- **Archivos modificados:**
  - `src/app/core/services/push-notifications.service.ts`
  - `src/app/perfil/perfil.page.ts`
  - `src/app/core/services/auth.service.ts`
  - `src/app/app.component.ts`
- **Cambios realizados:**
  - **Resultado explícito (`push-notifications.service.ts`):** `syncTokenWithBackend()` y `unregisterFromBackend()` pasan a devolver `Observable<boolean>`: emiten `true` cuando la petición HTTP al servidor tiene éxito (o en web/cuando el endpoint no está configurado) y `false` si falla la red/servidor o falta el token en plataforma nativa.
  - **Reversión en Perfil (`perfil.page.ts`):** `onPushToggle()` se suscribe al `Observable<boolean>` tras guardar la preferencia; si la sincronización con el servidor devuelve `false`, revierte `pushNotificationsEnabled`, restaura `localStorage`, revierte `push_notifications` en `/profile` y muestra un toast de error.
  - **Llamadores en segundo plano:** actualizados `auth.service.ts` y `app.component.ts` para suscribirse a `syncTokenWithBackend()`.
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 41. Corrección P1 (`T-09` / `FIN-03`): Eliminación del Fallback a `'efectivo'` en Historial de Ventas (26/11/2026)

- **Archivos modificados:**
  - `partilot-panel/app/Http/Controllers/ParticipationController.php` (`apiGetMySales`)
  - `partilot-app-work/src/app/historial/historial.page.html`
  - `partilot-app-work/src/app/historial/historial.page.ts`
- **Cambios realizados:**
  - **Backend (`apiGetMySales`):** si `$p->payment_method` está vacío o es `null`, devuelve `null` en lugar de asumir `'efectivo'` o copiar el `payment_method` del primer pago de `SellerSettlement`.
  - **App (`historial.page.html` y `getFormaPagoTexto`):** eliminado `item.formaPago || 'efectivo'` y el retorno por defecto `'Efectivo'` cuando falta `formaPago`, mostrando `'No especificado'` (y añadiendo soporte para `'otro'` y `'desconocido'`).
- **Verificación:** `php -l` en `ParticipationController.php` y `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 42. Corrección P1 (`T-10` / `SEC-03`): Validación Geográfica por País/Polígonos y Revalidación en Acciones Sensibles (26/11/2026)

- **Archivos modificados:**
  - `src/app/core/services/spain-location.service.ts`
  - `src/app/app.component.ts`
  - `src/app/cobrar-gestionar/cobrar-gestionar.page.ts`
  - `src/app/venta/venta.page.ts`
  - `src/app/venta-qr/venta-qr.page.ts`
  - `src/app/venta-manual/venta-manual.page.ts`
  - `src/app/escaner/escaner.page.ts`
- **Cambios realizados:**
  - **Validación geográfica precisa (`spain-location.service.ts`):** siguiendo la referencia de *El Búho Lotero* (`GeolocationService`), valida primero mediante geocodificación inversa (`bigdatacloud.net`, comprobando `countryCode === 'ES'` con timeout de 4,5 s) y, como respaldo offline, sustituye los 2 rectángulos por `pointInPolygon` sobre polígonos reales de Península española, Baleares, Canarias, Ceuta y Melilla (excluyendo Portugal, Francia, Andorra, Gibraltar y Marruecos).
  - **Revalidación continua y antes de operaciones sensibles:** `app.component.ts` revalida al volver la app a primer plano (`appStateChange`) y si el estado previo no era `'allowed'`. Además, `requireSpainLocationForAction()` fuerza una lectura fresca (`maximumAge: 0`) con alerta explícita antes de `registrarCobro()` (`cobrar-gestionar.page.ts`) y antes de `registrarVenta()` / `registrarVentaDesdeModal()` (`venta`, `venta-qr`, `venta-manual`, `escaner`).
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 43. Corrección P2 (`T-11` / `REL-03` + `REL-04`): Consumo de `AppWarmupService`, Sin Dobles Peticiones y `switchMap` (26/11/2026)

- **Archivos modificados:**
  - `src/app/cartera/cartera.page.ts`
  - `src/app/resultados/resultados.page.ts`
  - `src/app/historial/historial.page.ts`
- **Cambios realizados:**
  - **Pintado inmediato desde `AppWarmupService`:** `cartera.page.ts` consume `getCachedParticipations()` y `resultados.page.ts` consume `getCachedResults()` (mediante `mapLotteriesToResultados()`) antes de esperar a la respuesta HTTP.
  - **Sin dobles peticiones iniciales:** eliminada la llamada directa a `loadParticipaciones()`, `loadResultados()` y `loadHistorial()` en `ngOnInit()`, dejando la carga inicial y de reentrada en `ionViewWillEnter()` (y en las suscripciones de cambios).
  - **Cancelación de respuestas obsoletas (`switchMap`):** las tres páginas canalizan las recargas a través de `loadTrigger$ (Subject)` con `switchMap` y `takeUntil(this.destroy$)`, evitando condiciones de carrera ante cambios rápidos de pestaña, filtros o *pull-to-refresh*.
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 44. Corrección P2 (`T-12` / `NOT-02`): Toast Clicable y Refresco de Bandeja en Push en Primer Plano (26/11/2026)

- **Archivos modificados:**
  - `src/app/core/services/push-notifications.service.ts`
  - `src/app/notificaciones/notificaciones.page.ts`
- **Cambios realizados:**
  - **Aviso en primer plano (`push-notifications.service.ts`):** `onForegroundNotification()` registra un log sin PII, emite el evento `foregroundNotification$`, actualiza el contador del menú (`notificaciones_unread_server`) consultando `unreadCount()` y muestra un `partilot-toast` superior con botón **Ver** (`openNotificationTarget()`).
  - **Refresco en vivo de la bandeja (`notificaciones.page.ts`):** `NotificacionesPage` se suscribe a `foregroundNotification$` (con `takeUntil(destroy$)`) para recargar la lista automáticamente si la bandeja está abierta al llegar un push.
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores.

---

## 45. Corrección P2 (`T-13` / `ACC-03`): Flujo de Rectificación de DNI y Fecha de Nacimiento en Perfil (26/11/2026)

- **Archivos modificados:**
  - `src/app/perfil/perfil.page.html`
  - `src/app/perfil/perfil.page.ts`
- **Cambios realizados:**
  - Al pulsar sobre el campo **Fecha de nacimiento** o sobre **DNI / NIF** (cuando `dniLocked === true`) estando en modo edición (`editMode === true`), `onLockedFieldTap()` abre un diálogo informativo (`presentRectificationAlert()`) indicando que el dato no se puede editar por seguridad desde la app y ofreciendo el botón **Contactar con soporte** (`mailto:soporte@partilot.es?subject=Solicitud%20de%20rectificaci%C3%B3n%20de%20datos%20personales`).
- **Verificación:** `npx ngc -p tsconfig.app.json --noEmit` sin errores.


---

## 46. Rediseño de Sorteos/Resultados, Escrutinio, Listas Oficiales SELAE y Comprobador Manual (26/11/2026)

- **Archivos modificados:**
  - App: `src/app/resultados/resultados.page.html`, `src/app/resultados/resultados.page.ts`, `src/app/resultados/resultados.page.scss`
  - App: `src/app/comprobar-numero/comprobar-numero.page.html`, `src/app/comprobar-numero/comprobar-numero.page.ts`, `src/app/comprobar-numero/comprobar-numero.page.scss`
  - App: `src/app/tabs/tabs.page.ts`, `src/app/cartera/cartera.page.html`, `src/app/historial/historial.page.html`
  - Backend: `app/Http/Controllers/LotteryController.php`
- **Cambios realizados:**
  - **Resultados:** cabecera estándar (`verified` `25x25`, `Instrument Sans`), logo oficial de Lotería Nacional (`#0b4ea2`), tarjetas limpias de 2 líneas (`Sorteo: XX/XX` + icono local `event` + fecha `Instrument Sans Medium 14px`; combinación ganadora `Instrument Sans Bold 18px`) y despliegue con únicamente los botones píldora **Escrutinio** y **Manual**.
  - **Escrutinio:** vista dedicada con imagen del décimo (`/uploads/...`), fila **Premios Repartidos** + **Listas Oficiales** (abre el PDF oficial de SELAE mediante `ExternalLinkService.open()`, tomando `official_list_base_url` configurable desde backend) y tarjetas diferenciadas según el tipo de sorteo (Navidad: 1º-5º + reintegro; El Niño: 1º-3º + reintegro; normales: 1º, 2º y reintegro).
  - **Comprobador Manual:** selector propio desplegable (sin `<select>` nativo) con sorteos de los últimos 3 meses preseleccionando `lotteryId`, selector de importe jugado (`-` / `+` con valor por defecto del décimo) y cálculo proporcional del premio. Al comprobar, muestra la ventana emergente inferior **Comprobación** elevada por encima del menú inferior flotante.
  - **Navegación y tab activo:** activado `[showBack]="true"` en Cartera, Historial y Resultados; en Comprobación Manual `<` vuelve a **Sorteos** (`/tabs/tab4`) manteniendo la pastilla blanca del menú inferior sobre **Sorteos**, y desde **Sorteos** `<` vuelve a **Home**.

---

## 47. Hidratación Incremental con `sync-status` y Almacenamiento en IndexedDB (26/11/2026)

- **Archivos añadidos / modificados:**
  - Backend: `app/Http/Controllers/AppSyncController.php`, `routes/api.php`, `app/Http/Controllers/LotteryController.php`, `app/Http/Controllers/ParticipationController.php`
  - App: `src/app/core/services/local-cache.service.ts`, `src/app/core/services/app-warmup.service.ts`, `src/app/core/services/lottery.service.ts`, `src/app/core/services/cartera.service.ts`, `src/app/core/services/auth.service.ts`, `src/app/historial/historial.page.ts`
- **Arquitectura implementada:**
  - **Endpoint ligero `GET /api/app/sync-status`:** calcula mediante `COUNT(*)` y `MAX(updated_at)` las firmas `results_version`, `wallet_version`, `historial_version` y `notifications_unread` (`< 1 KB`, sin cargar relaciones ni recalcular premios).
  - **Soporte delta `?since=<timestamp>`:**
    - `GET /api/lottery/results?months=6&since=...`: devuelve solo sorteos o resultados modificados desde `since`.
    - `GET /api/wallet/participations?since=...`: devuelve participaciones nuevas/modificadas más `active_ids` e `incremental: true` (si algún resultado de lotería cambió tras `since`, fuerza recálculo completo de premios).
    - `GET /api/wallet/historial?since=...`: devuelve únicamente movimientos nuevos posteriores a `since`.
  - **Almacenamiento por capas en la app:**
    - **IndexedDB (`partilot_app_db` en `LocalCacheService`):** persiste de forma asíncrona (sin bloquear el hilo principal) `cache_results_data`, `cache_wallet_data`, `cache_historial_data`, sus metadatos `{ version, since }` y `Blob`s de imágenes en el store `images`.
    - **RAM (`AppWarmupService`):** Fase 0 hidrata RAM desde IndexedDB en `< 10 ms` durante el splash; Fase 1 consulta `/api/app/sync-status` y solo descarga deltas cuando cambia la versión correspondiente.
    - **`localStorage`:** reservado únicamente a preferencias ligeras (`rolActual`, `esVendedor`, `user`, `seller`). **`SecureStorage` + `sessionStorage`:** intocados para biometría.
  - **Invalidación y limpieza:** `CarteraService.notifyParticipacionesChanged()` invalida `cache_wallet_meta` y `cache_historial_meta`; `AuthService.clearSession()` limpia los datos privados en IndexedDB conservando los resultados públicos.
- **Verificación:** `php -l` sin errores en los 4 archivos PHP, `curl http://127.0.0.1:8000/api/app/sync-status` devolviendo `200 OK` y `npx ngc -p tsconfig.app.json --noEmit` con código `0`.
