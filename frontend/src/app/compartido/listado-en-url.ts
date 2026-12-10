import { DestroyRef, effect, inject, untracked } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Params, Router } from '@angular/router';
import { PARAMETROS_DE_LISTADO } from '../nucleo/conservar-listados';
import { ListadoServidor, enCelular } from './listado';

/** Un filtro de la pantalla: una señal de texto ("PENDIENTE", "" = todos) o de varios valores (["1", "4"]) */
export interface FiltroEnUrl {
  (): string | string[];
  set(valor: never): void;
}

/**
 * Guarda en la dirección cómo se está mirando el listado: búsqueda, página, orden y los filtros que se le
 * pasen (?busqueda=lenovo&pagina=3&sedeId=1,4). Al recargar, al abrir el enlace en otra pestaña o al
 * compartirlo, la tabla aparece igual. La URL se reemplaza (no se apila): Atrás vuelve a la pantalla
 * anterior, no a cada letra escrita. Un filtro en su valor inicial no se escribe, para que la dirección
 * quede limpia. Se llama en el constructor de la pantalla, antes de la primera carga.
 *
 * @param filtros nombre del parámetro → la señal del filtro (el nombre es el que usa la API, si se puede)
 */
export function conservarEnUrl(
  listado: ListadoServidor<unknown>,
  filtros: Record<string, FiltroEnUrl> = {},
): void {
  const router = inject(Router);
  const ruta = inject(ActivatedRoute);
  const parametros = ruta.snapshot.queryParamMap;
  const camino =
    '/' +
    ruta.snapshot.pathFromRoot.flatMap((r) => r.url.map((segmento) => segmento.path)).join('/');
  const iniciales = new Map<string, string>();

  // Lo que trae el enlace
  for (const [nombre, filtro] of Object.entries(filtros)) {
    PARAMETROS_DE_LISTADO.add(nombre);
    iniciales.set(nombre, comoTexto(filtro()));
    const valor = parametros.get(nombre);
    if (valor !== null) {
      const poner = filtro.set as (valor: string | string[]) => void;
      poner(
        Array.isArray(filtro())
          ? valor
              .split(',')
              .map((v) => v.trim())
              .filter((v) => v)
          : valor,
      );
    }
  }
  const busqueda = parametros.get('busqueda');
  if (busqueda) {
    listado.busqueda.set(busqueda);
  }
  const orden = parametros.get('orden');
  if (orden) {
    listado.orden.set(orden);
  }
  const pagina = Number(parametros.get('pagina'));
  if (Number.isInteger(pagina) && pagina > 1) {
    listado.restaurarPagina(pagina);
  }

  /** Los parámetros que corresponden a lo que se ve ahora (null = no va en la URL) */
  const deseados = (): Params => {
    const consulta: Params = {
      busqueda: listado.busqueda().trim() || null,
      // En el celular las páginas se suman al bajar: la página suelta no reproduciría lo que se ve
      pagina: !enCelular() && listado.pagina() > 1 ? String(listado.pagina()) : null,
      orden: listado.orden() || null,
    };
    for (const [nombre, filtro] of Object.entries(filtros)) {
      const texto = comoTexto(filtro());
      consulta[nombre] = texto === iniciales.get(nombre) ? null : texto;
    }

    return consulta;
  };

  const escribir = (): void => {
    // Solo en su propia pantalla (guardada por ConservarListados sigue viva mientras se mira otra) y
    // cuando ya mostró datos (la navegación que la abrió terminó)
    if (router.url.split(/[?#]/)[0] !== camino || !listado.yaCargo()) {
      return;
    }
    const consulta = deseados();
    const actuales = router.parseUrl(router.url).queryParams;
    const cambia = Object.entries(consulta).some(
      ([nombre, valor]) => (valor ?? undefined) !== actuales[nombre],
    );
    if (cambia) {
      void router.navigate([], {
        relativeTo: ruta,
        queryParams: consulta,
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  };

  effect(() => {
    deseados();
    listado.yaCargo();
    untracked(escribir);
  });
  // Al volver con "Volver" (sin parámetros) la tabla guardada se reengancha: la URL vuelve a decir lo que se ve
  const suscripcion = router.events.subscribe((evento) => {
    if (evento instanceof NavigationEnd) {
      escribir();
    }
  });
  inject(DestroyRef).onDestroy(() => suscripcion.unsubscribe());
}

function comoTexto(valor: string | string[]): string {
  return Array.isArray(valor) ? valor.join(',') : (valor ?? '');
}
