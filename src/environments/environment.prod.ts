export const environment = {
  production: true,
  apiUrl: 'https://panel.partilot.es/api',
  /** Web de usuario (Lotería Social → «Juega aquí» abre el navegador externo). */
  loteriaSocialWebUrl: 'https://partilot.es',
  /**
   * Fallback si el API no responde. El valor operativo lo marca producción
   * con PARTILOT_SPAIN_LOCATION_GATE (default false = acceso global).
   */
  spainLocationGate: false,
  fcmDeviceRegisterPath: 'notifications/register-token' as string | null,
  fcmDeviceUnregisterPath: 'notifications/unregister-token' as string | null,
};
