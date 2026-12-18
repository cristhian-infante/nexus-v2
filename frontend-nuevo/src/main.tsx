import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { cargarConfiguracion } from '@/nucleo/api'
import { aplicarApariencia } from '@/nucleo/apariencia'
import { queryClient, router } from '@/rutas'
import './index.css'

/** El tema elegido, antes de pintar nada (sin parpadeo). Antes de arrancar se lee config.json: dice dónde está la API. */
aplicarApariencia()
cargarConfiguracion()
  .then(() =>
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </StrictMode>,
    ),
  )
  .catch((error) => console.error(error))
