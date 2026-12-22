import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { useSesion } from '@/nucleo/sesion'
import type { ItemMenu } from './menu'
import { menuVisible } from './navegacion'
import { nombreApp } from '@/nucleo/marca'

/** Menú lateral oscuro (identidad de ORVEX). En computadora se contrae a íconos; en el celular es una hoja. */
export function MenuLateral({ activa }: { activa: string | undefined }) {
  const { puede } = useSesion()
  const { setOpenMobile } = useSidebar()

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          to="/"
          className="flex items-center gap-2 px-1 py-1.5"
          onClick={() => setOpenMobile(false)}
        >
          {/* Contraído, solo el símbolo */}
          <img
            src="/images/marca/logo-horizontal-blanco.png"
            alt={nombreApp()}
            className="h-7 w-auto group-data-[collapsible=icon]:hidden"
          />
          <img
            src="/favicon-96x96.png"
            alt={nombreApp()}
            className="hidden size-7 shrink-0 rounded-md group-data-[collapsible=icon]:block"
          />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {menuVisible(puede).map((grupo, posicion) => (
          <SidebarGroup key={grupo.titulo ?? posicion}>
            {grupo.titulo && <SidebarGroupLabel>{grupo.titulo}</SidebarGroupLabel>}
            <SidebarMenu>
              {grupo.items.map((item) =>
                item.hijos ? (
                  <Submenu key={item.titulo} item={item} activa={activa} />
                ) : (
                  <SidebarMenuItem key={item.ruta}>
                    <SidebarMenuButton
                      asChild
                      isActive={item.ruta === activa}
                      tooltip={item.titulo}
                    >
                      <Link to={item.ruta} onClick={() => setOpenMobile(false)}>
                        {item.icono && <item.icono aria-hidden />}
                        <span>{item.titulo}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ),
              )}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}

function Submenu({ item, activa }: { item: ItemMenu; activa: string | undefined }) {
  const contieneActiva = !!item.hijos?.some((hijo) => hijo.ruta === activa)
  const [abierto, setAbierto] = useState(contieneActiva)
  const { state, setOpen, setOpenMobile } = useSidebar()

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={item.titulo}
        isActive={contieneActiva && !abierto}
        aria-expanded={abierto}
        onClick={() => {
          // Contraído a íconos: se abre el menú para mostrar las opciones
          if (state === 'collapsed') {
            setOpen(true)
            setAbierto(true)
          } else {
            setAbierto(!abierto)
          }
        }}
      >
        {item.icono && <item.icono aria-hidden />}
        <span>{item.titulo}</span>
        <ChevronRight
          className={`ml-auto transition-transform duration-200 ${abierto ? 'rotate-90' : ''}`}
          aria-hidden
        />
      </SidebarMenuButton>
      {abierto && (
        <SidebarMenuSub>
          {item.hijos!.map((hijo) => (
            <SidebarMenuSubItem key={hijo.ruta}>
              <SidebarMenuSubButton asChild isActive={hijo.ruta === activa}>
                <Link to={hijo.ruta} onClick={() => setOpenMobile(false)}>
                  <span>{hijo.titulo}</span>
                </Link>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  )
}
