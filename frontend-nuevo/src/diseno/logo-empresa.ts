import { useQuery } from '@tanstack/react-query'
import { api } from '@/nucleo/api'

/** Los logos que vienen con el sistema, por una palabra de la razón social (como LogoDeEmpresa en el servidor) */
const POR_RAZON_SOCIAL: [string, string][] = [
  ['OCEANO CORPORATION', 'oceanocorp.png'],
  ['SEAFOOD', 'osf.svg'],
  ['ALTAIR', 'pesquera_altair.png'],
  ['CHIPE', 'colinas_del_chipe.png'],
  ['OCEANO FISHING', 'oceanofishing.png'],
  ['PLX LOGISTICS', 'plx.png'],
  ['PORT LOGISTICS', 'plx.png'],
  ['BLUEFISH', 'BLUEFISH-logo.png'],
]

export interface EmpresaConLogo {
  nombre: string
  logo: string
}

/** El que TI registró para el ingreso o, si no, el que viene con el sistema; null: esa empresa no tiene */
export function logoDeEmpresa(empresa: string, registrados: EmpresaConLogo[]): string | null {
  const registrado = registrados.find((e) => e.nombre === empresa)
  if (registrado) return registrado.logo
  const razon = empresa.toUpperCase()
  const archivo = POR_RAZON_SOCIAL.find(([palabra]) => razon.includes(palabra))?.[1]
  return archivo ? `/images/logos/${archivo}` : null
}

export function useLogoDeEmpresa(empresa: string | null | undefined): string | null {
  const { data } = useQuery({
    queryKey: ['empresas-del-inicio'],
    queryFn: () => api.get<EmpresaConLogo[]>('/api/publico/empresas'),
    staleTime: Infinity,
    enabled: !!empresa,
  })
  return empresa ? logoDeEmpresa(empresa, Array.isArray(data) ? data : []) : null
}
