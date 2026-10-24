/** Iniciales para un avatar: "Ana Ruiz Pérez" → "AP" (primer y último nombre; sin lo que vaya entre paréntesis) */
export function iniciales(nombre: string | null | undefined): string {
  const partes = (nombre ?? '').replace(/\s*\(.*\)\s*$/, '').trim().split(/\s+/).filter(Boolean);

  return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase() || '?';
}
