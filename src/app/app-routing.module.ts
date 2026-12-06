import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { loggedInGuard } from './core/guards/logged-in.guard';
import { roleAcceptanceGuard } from './core/guards/role-acceptance.guard';

const routes: Routes = [
  {
    path: 'login',
    loadChildren: () => import('./login/login.module').then(m => m.LoginPageModule)
  },
  {
    path: 'biometric-unlock',
    loadChildren: () =>
      import('./biometric-unlock/biometric-unlock.module').then(m => m.BiometricUnlockPageModule),
  },
  {
    path: 'registro',
    loadChildren: () => import('./registro/registro.module').then(m => m.RegistroPageModule)
  },
  {
    path: '',
    loadChildren: () => import('./splash/splash.module').then(m => m.SplashPageModule)
  },
  {
    path: 'tabs',
    loadChildren: () => import('./tabs/tabs.module').then(m => m.TabsPageModule),
    canActivate: [loggedInGuard, roleAcceptanceGuard]
  },
  {
    path: 'digitalizar-participacion',
    redirectTo: '/tabs/digitalizar-participacion',
    pathMatch: 'full'
  },
  {
    path: 'regalar-participacion',
    loadChildren: () => import('./regalar-participacion/regalar-participacion.module').then( m => m.RegalarParticipacionPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'movimientos',
    loadChildren: () => import('./movimientos/movimientos.module').then( m => m.MovimientosPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'notificaciones',
    redirectTo: '/tabs/notificaciones',
    pathMatch: 'full'
  },
  {
    path: 'notificacion-detalle',
    loadChildren: () => import('./notificacion-detalle/notificacion-detalle.module').then( m => m.NotificacionDetallePageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'preguntas-frecuentes',
    loadChildren: () => import('./preguntas-frecuentes/preguntas-frecuentes.module').then( m => m.PreguntasFrecuentesPageModule)
  },
  {
    path: 'condiciones-legales',
    loadChildren: () => import('./condiciones-legales/condiciones-legales.module').then( m => m.CondicionesLegalesPageModule)
  },
  {
    path: 'juego-responsable',
    loadChildren: () => import('./juego-responsable/juego-responsable.module').then( m => m.JuegoResponsablePageModule)
  },
  {
    path: 'eliminar-cuenta',
    loadChildren: () => import('./eliminar-cuenta/eliminar-cuenta.module').then(m => m.EliminarCuentaPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'documento-legal',
    loadChildren: () => import('./documento-legal/documento-legal.module').then(m => m.DocumentoLegalPageModule)
  },
  {
    path: 'aceptacion-rol',
    loadChildren: () => import('./aceptacion-rol/aceptacion-rol.module').then(m => m.AceptacionRolPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'vendedor',
    loadChildren: () => import('./vendedor/vendedor.module').then( m => m.VendedorPageModule),
    canActivate: [authGuard]
  },
  {
    path: 'venta',
    loadChildren: () => import('./venta/venta.module').then( m => m.VentaPageModule),
    canActivate: [authGuard]
  },
  {
    path: 'venta-qr',
    loadChildren: () => import('./venta-qr/venta-qr.module').then( m => m.VentaQrPageModule),
    canActivate: [authGuard]
  },
  {
    path: 'venta-manual',
    loadChildren: () => import('./venta-manual/venta-manual.module').then( m => m.VentaManualPageModule),
    canActivate: [authGuard]
  },
      {
        path: 'gestor-participaciones',
        loadChildren: () => import('./gestor-participaciones/gestor-participaciones.module').then( m => m.GestorParticipacionesPageModule),
        canActivate: [loggedInGuard]
      },
      {
        path: 'gestor-home',
        loadChildren: () => import('./gestor-home/gestor-home.module').then( m => m.GestorHomePageModule),
        canActivate: [loggedInGuard]
      },
      {
        path: 'gestor-vendedores',
        loadChildren: () => import('./gestor-vendedores/gestor-vendedores.module').then( m => m.GestorVendedoresPageModule),
        canActivate: [loggedInGuard]
      },
      {
        path: 'gestor-devolucion',
        loadChildren: () => import('./gestor-devolucion/gestor-devolucion.module').then( m => m.GestorDevolucionPageModule),
        canActivate: [loggedInGuard]
      },
      {
        path: 'gestor-pago',
        loadChildren: () => import('./gestor-pago/gestor-pago.module').then( m => m.GestorPagoPageModule),
        canActivate: [loggedInGuard]
      },
  {
    path: 'config-venta',
    loadChildren: () => import('./config-venta/config-venta.module').then( m => m.ConfigVentaPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'cuenta-cobro',
    loadChildren: () => import('./cuenta-cobro/cuenta-cobro.module').then( m => m.CuentaCobroPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'perfil',
    loadChildren: () => import('./perfil/perfil.module').then( m => m.PerfilPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'cartera',
    loadChildren: () => import('./cartera/cartera.module').then( m => m.CarteraPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'escaner',
    loadChildren: () => import('./escaner/escaner.module').then( m => m.EscanerPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'resultados',
    loadChildren: () => import('./resultados/resultados.module').then( m => m.ResultadosPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'comprobar-numero',
    redirectTo: '/tabs/comprobar-numero',
    pathMatch: 'full'
  },
  {
    path: 'comprobar-participacion',
    redirectTo: '/tabs/comprobar-participacion',
    pathMatch: 'full'
  },
  {
    path: 'loteria-social',
    loadChildren: () => import('./loteria-social/loteria-social.module').then( m => m.LoteriaSocialPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'entidad-detalle',
    loadChildren: () => import('./entidad-detalle/entidad-detalle.module').then( m => m.EntidadDetallePageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'historial',
    loadChildren: () => import('./historial/historial.module').then( m => m.HistorialPageModule),
    canActivate: [loggedInGuard]
  },
  {
    path: 'cobrar-gestionar',
    redirectTo: '/tabs/cobrar-gestionar',
    pathMatch: 'full'
  }
];
@NgModule({
  imports: [
    RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })
  ],
  exports: [RouterModule]
})
export class AppRoutingModule {}
