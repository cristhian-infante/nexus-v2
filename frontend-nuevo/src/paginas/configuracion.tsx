import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Building2,
  ChevronRight,
  DatabaseBackup,
  Library,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react'
import { catalogosVisibles } from '@/modulos/configuracion/catalogos/definiciones'
import { PESTANAS_DATOS } from '@/modulos/configuracion/datos/modelo'
import { PESTANAS } from '@/modulos/configuracion/seguridad/modelo'
import { aparienciaGuardada, guardarApariencia, type Apariencia } from '@/nucleo/apariencia'
import { useTituloDePantalla } from '@/nucleo/camino'
import { useSesion } from '@/nucleo/sesion'
import { cn } from '@/lib/utils'
import { nombreApp } from '@/nucleo/marca'

const OPCIONES: { valor: Apariencia; titulo: string; detalle: string; icono: typeof Sun }[] = [
  { valor: 'light', titulo: 'Claro', detalle: 'Fondo claro siempre', icono: Sun },
  { valor: 'dark', titulo: 'Oscuro', detalle: 'Fondo oscuro siempre', icono: Moon },
  {
    valor: 'system',
    titulo: 'Según el sistema',
    detalle: 'Cambia con tu computadora o celular',
    icono: Monitor,
  },
]

/** Configuración: el tema (personal, se recuerda en este navegador) y, para quien puede, la de la empresa */
export function Configuracion() {
  useTituloDePantalla('Configuración', { raiz: true })
  const [apariencia, setApariencia] = useState(aparienciaGuardada)
  const { puede } = useSesion()
  const catalogos = catalogosVisibles(puede)
  const seguridad = PESTANAS.filter((p) => puede(p.permiso))
  const datos = PESTANAS_DATOS.filter((p) => puede(p.permiso))

  const elegir = (valor: Apariencia) => {
    setApariencia(valor)
    guardarApariencia(valor)
  }

  return (
    <div className="w-full max-w-[120rem]">
      <h1 className="text-2xl font-semibold tracking-tight">Configuración</h1>
      <div className="mt-6 grid items-start gap-4 2xl:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Tema</h2>
          <p className="mt-1 text-sm text-pretty text-muted-foreground">
            Cómo se ve {nombreApp()} en este navegador.
          </p>
          <div role="radiogroup" aria-label="Tema" className="mt-4 grid gap-3 sm:grid-cols-3">
            {OPCIONES.map(({ valor, titulo, detalle, icono: Icono }) => (
              <button
                key={valor}
                type="button"
                role="radio"
                aria-checked={apariencia === valor}
                onClick={() => elegir(valor)}
                className={cn(
                  'flex flex-col items-start gap-2 rounded-lg border p-4 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring',
                  apariencia === valor && 'border-primary bg-accent/60 ring-1 ring-primary',
                )}
              >
                <Icono className="size-5 text-muted-foreground" aria-hidden />
                <span className="text-sm font-medium">{titulo}</span>
                <span className="text-xs text-pretty text-muted-foreground">{detalle}</span>
              </button>
            ))}
          </div>
        </section>

        {(puede('soporte.solicitudes.configurar') ||
          catalogos.length > 0 ||
          seguridad.length > 0 ||
          datos.length > 0) && (
          <section className="rounded-xl border bg-card p-5">
            <h2 className="font-semibold">Administración</h2>
            <p className="mt-1 text-sm text-pretty text-muted-foreground">
              Lo que se configura para toda la empresa.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {puede('soporte.solicitudes.configurar') && (
                <Link
                  to="/configuracion/areas"
                  className="flex items-center gap-3 rounded-lg border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Building2 className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">Áreas y aprobadores</span>
                    <span className="block text-xs text-pretty text-muted-foreground">
                      Quién aprueba las solicitudes de cada área: filtro, jefe y gerente.
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              )}
              {catalogos.length > 0 && (
                <Link
                  to="/configuracion/catalogos"
                  className="flex items-center gap-3 rounded-lg border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Library className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">Catálogos</span>
                    <span className="block text-xs text-pretty text-muted-foreground">
                      {catalogos.map((c) => c.titulo).join(', ')}.
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              )}
              {seguridad.length > 0 && (
                <Link
                  to="/configuracion/seguridad"
                  className="flex items-center gap-3 rounded-lg border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <ShieldCheck className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">Seguridad</span>
                    <span className="block text-xs text-pretty text-muted-foreground">
                      Roles y permisos, usuarios desde Microsoft y auditoría.
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              )}
              {datos.length > 0 && (
                <Link
                  to="/configuracion/datos"
                  className="flex items-center gap-3 rounded-lg border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <DatabaseBackup className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">Datos</span>
                    <span className="block text-xs text-pretty text-muted-foreground">
                      {datos.map((p) => p.titulo).join(', ')}.
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
