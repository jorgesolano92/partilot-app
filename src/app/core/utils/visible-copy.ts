/** Textos visibles: el rol interno sigue siendo vendedor/venta. */
export function toVisibleCopy(value: string | null | undefined): string {
  if (!value) {
    return value ?? '';
  }
  return value
    .replace(/Vendedores/g, 'Colaboradores')
    .replace(/vendedores/g, 'colaboradores')
    .replace(/Vendedor/g, 'Colaborador')
    .replace(/vendedor/g, 'colaborador')
    .replace(/Vendidas/g, 'Entregadas')
    .replace(/vendidas/g, 'entregadas')
    .replace(/Vendida/g, 'Entregada')
    .replace(/vendida/g, 'entregada')
    .replace(/Ventas/g, 'Entregas')
    .replace(/ventas/g, 'entregas')
    .replace(/Venta/g, 'Entrega')
    .replace(/venta/g, 'entrega')
    .replace(/Vender/g, 'Entregar')
    .replace(/vender/g, 'entregar');
}
