import { useState } from 'react'
import { urlApi } from '@/nucleo/api'
import { useLogoDeEmpresa } from './logo-empresa'

/** La portada del perfil: la carta náutica del ingreso con el logo de su empresa (o su nombre, si no tiene) */
export function Portada({ empresa }: { empresa: string | null | undefined }) {
  const logo = useLogoDeEmpresa(empresa)
  const [fallo, setFallo] = useState<string | null>(null)
  // Los que vienen con el sistema tienen fondo transparente y van en blanco; uno registrado puede no tenerlo
  const propio = logo?.startsWith('/images/')
  return (
    <div data-portada className="portada grid h-24 shrink-0 place-items-center px-14">
      {logo && logo !== fallo ? (
        <img
          src={propio ? logo : urlApi(logo)}
          alt={empresa ?? ''}
          onError={() => setFallo(logo)}
          className={
            propio
              ? 'h-11 max-w-40 object-contain brightness-0 invert'
              : 'h-11 max-w-40 rounded-lg bg-white object-contain p-2'
          }
        />
      ) : (
        empresa && (
          <p className="text-center text-lg font-semibold text-balance text-white">{empresa}</p>
        )
      )}
    </div>
  )
}
