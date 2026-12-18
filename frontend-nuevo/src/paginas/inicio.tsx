import { useSesion } from '@/nucleo/sesion'

/** Inicio provisional: confirma que la sesión y la API funcionan mientras se construye la nueva versión. */
export function Inicio() {
  const { usuario } = useSesion()

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-bold tracking-tight">Hola, {usuario.nombre}</h1>
      <p className="mt-1 text-sm text-pretty text-muted-foreground">
        Nueva versión de Nexus en construcción. Las reglas están en docs/guia-nueva-version.md.
      </p>
    </main>
  )
}
