/*
 * Service worker de Nexus: hace que la aplicación se instale en el celular, abra rápido y, sin red, muestre la
 * aplicación (y lo que el técnico guardó en el dispositivo) en vez de la página de error del navegador.
 * También muestra las notificaciones push.
 *
 * Caché:
 *  - La página (index.html y las rutas de la aplicación), config.json y el manifest: siempre de la red; la copia
 *    guardada solo se usa si no hay conexión.
 *  - Los .js/.css/fuentes con hash en el nombre (nunca cambian): de la caché; si no están, de la red.
 *  - Íconos e imágenes de la aplicación: de la caché, y se renuevan en segundo plano.
 *  - NUNCA la API, el login ni nada del servidor (/api, /oauth2, /auth, /actuator): la sesión va en cookie y los
 *    datos tienen sus propios permisos. Lo que funciona sin conexión lo guarda la aplicación en IndexedDB.
 *
 * Al cambiar este archivo, sube VERSION: el navegador instala el nuevo y borra las cachés de versiones anteriores.
 */
const VERSION = 'v4';
const CACHE_PAGINA = `nexus-pagina-${VERSION}`;
const CACHE_ARCHIVOS = `nexus-archivos-${VERSION}`;
/** Los archivos con hash de builds anteriores se van acumulando: se guardan como mucho estos */
const MAXIMO_ARCHIVOS = 400;

const DEL_SERVIDOR = ['/api/', '/oauth2/', '/auth/', '/actuator/', '/login', '/logout'];
const PAGINA = ['/', '/index.html', '/config.json'];
/** assets/index-BTGQ5X7B.js, assets/index-XLAQ23SE.css, assets/fuente-AB12cd34.woff2: un guion y 8 caracteres de hash */
const CON_HASH = /-[A-Za-z0-9_-]{8}\.(?:js|mjs|css|woff2?|ttf)$/;

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    (async () => {
      const pagina = await caches.open(CACHE_PAGINA);
      await pagina.addAll(PAGINA);
      // Los archivos que pide la página al arrancar, para que funcione sin red desde la primera instalación
      const html = await (await pagina.match('/index.html')).text();
      const archivos = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((ruta) => CON_HASH.test(ruta));
      const cache = await caches.open(CACHE_ARCHIVOS);
      await Promise.all(archivos.map((ruta) => cache.add(new URL(ruta, self.registration.scope)).catch(() => undefined)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      const vigentes = [CACHE_PAGINA, CACHE_ARCHIVOS];
      for (const nombre of await caches.keys()) {
        if (nombre.startsWith('nexus-') && !vigentes.includes(nombre)) {
          await caches.delete(nombre);
        }
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') {
    return;
  }
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin || DEL_SERVIDOR.some((ruta) => url.pathname.startsWith(ruta)) || url.pathname === '/sw.js') {
    return;
  }

  if (pedido.mode === 'navigate') {
    evento.respondWith(deLaRed(pedido, '/index.html'));
  } else if (PAGINA.includes(url.pathname)) {
    evento.respondWith(deLaRed(pedido, url.pathname));
  } else if (CON_HASH.test(url.pathname)) {
    evento.respondWith(deLaCache(pedido));
  } else if (/\.(?:png|svg|ico|jpe?g|webp|woff2?)$/.test(url.pathname)) {
    evento.respondWith(deLaCacheYRenovar(pedido));
  }
});

/** De la red (y se guarda la copia); sin conexión, la copia guardada */
async function deLaRed(pedido, clave) {
  const cache = await caches.open(CACHE_PAGINA);
  try {
    const respuesta = await fetch(pedido);
    // En plena actualización (el proxy responde 502/503/504) se abre la copia guardada y la app muestra el aviso
    if (respuesta.status >= 502 && respuesta.status <= 504) {
      const guardada = (await cache.match(clave)) ?? (clave !== '/index.html' ? undefined : await cache.match('/'));
      if (guardada) {
        return guardada;
      }
    }
    // Solo se guarda la página de verdad (no una redirección al login ni un error del servidor)
    if (respuesta.ok && respuesta.type === 'basic' && !respuesta.redirected) {
      await cache.put(clave, respuesta.clone());
    }
    return respuesta;
  } catch (error) {
    const guardada = (await cache.match(clave)) ?? (clave !== '/index.html' ? undefined : await cache.match('/'));
    if (guardada) {
      return guardada;
    }
    throw error;
  }
}

async function deLaCache(pedido) {
  const cache = await caches.open(CACHE_ARCHIVOS);
  const guardada = await cache.match(pedido);
  if (guardada) {
    return guardada;
  }
  const respuesta = await fetch(pedido);
  if (respuesta.ok && respuesta.type === 'basic') {
    await cache.put(pedido, respuesta.clone());
    recortar(cache);
  }
  return respuesta;
}

async function deLaCacheYRenovar(pedido) {
  const cache = await caches.open(CACHE_ARCHIVOS);
  const guardada = await cache.match(pedido);
  const deRed = fetch(pedido)
    .then(async (respuesta) => {
      if (respuesta.ok && respuesta.type === 'basic') {
        await cache.put(pedido, respuesta.clone());
      }
      return respuesta;
    })
    .catch(() => undefined);
  return guardada ?? (await deRed) ?? Response.error();
}

/** Borra los archivos más antiguos cuando hay demasiados (las claves salen en orden de llegada) */
async function recortar(cache) {
  const claves = await cache.keys();
  for (const clave of claves.slice(0, Math.max(0, claves.length - MAXIMO_ARCHIVOS))) {
    await cache.delete(clave);
  }
}

// ── Notificaciones push: {titulo, mensaje, url} (PushWeb del backend)

self.addEventListener('push', (evento) => {
  let aviso = {};
  try {
    aviso = evento.data ? evento.data.json() : {};
  } catch {
    aviso = { mensaje: evento.data ? evento.data.text() : '' };
  }
  evento.waitUntil(
    self.registration.showNotification(aviso.titulo || 'Aviso nuevo', {
      body: aviso.mensaje || '',
      icon: '/icons/icon-192.png?v=orvex',
      badge: '/icons/icon-192.png?v=orvex',
      lang: 'es-PE',
      data: { url: aviso.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  // El aviso puede traer la URL completa (con el dominio del frontend) o solo la ruta: se abre siempre la
  // pantalla en este mismo Nexus
  const destino = new URL(evento.notification.data?.url || '/', self.location.origin);
  const url = self.location.origin + destino.pathname + destino.search + destino.hash;
  evento.waitUntil(
    (async () => {
      const abiertas = await self.clients.matchAll({ type: 'window' });
      const nexus = abiertas.find((cliente) => new URL(cliente.url).origin === self.location.origin);
      if (nexus) {
        try {
          await nexus.focus();
          return await nexus.navigate(url);
        } catch {
          // Si la pestaña no se deja llevar, se abre una nueva
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
