import { Routes } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';
import { Diseno } from './diseno/diseno';
import { rutasDelMenu } from './diseno/menu';
import { conPermiso, conUsuario } from './nucleo/guardias';
import { EnConstruccion } from './paginas/en-construccion/en-construccion';
import { Inicio } from './paginas/inicio/inicio';

export const routes: Routes = [
  {
    path: '',
    component: Diseno,
    canActivate: [MsalGuard, conUsuario],
    children: [
      { path: '', component: Inicio, title: 'Dashboard · Nexus' },
      // Cada módulo reemplaza su ruta provisional a medida que se migra
      ...rutasDelMenu().map(({ ruta, titulo, permiso }) => ({
        path: ruta,
        component: EnConstruccion,
        canActivate: [conPermiso],
        data: { permiso, titulo },
        title: `${titulo} · Nexus`,
      })),
    ],
  },
  { path: '**', redirectTo: '' },
];
