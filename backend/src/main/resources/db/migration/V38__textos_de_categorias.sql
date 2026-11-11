-- Descripciones más precisas de las categorías de tickets (las ve quien reporta al elegir).
-- Solo cambian las que siguen con el texto de fábrica: si TI ya editó alguna en Catálogos de soporte, se respeta.
UPDATE ticket_categorias SET descripcion = 'El equipo físico falla: no enciende, pantalla, teclado, batería o cargador, o la impresora o el celular están dañados.'
 WHERE nombre = 'Hardware' AND descripcion = 'Equipos de cómputo, laptops, celulares, impresoras, etc.';

UPDATE ticket_categorias SET descripcion = 'No hay internet o está lento, el WiFi no conecta, la VPN falla o no llegas a carpetas o impresoras de la red.'
 WHERE nombre = 'Red' AND descripcion = 'Internet, WiFi, VPN y conectividad en general.';

UPDATE ticket_categorias SET descripcion = 'Outlook, Office, Teams, Windows u otro programa no abre, da error o necesitas que lo instalen.'
 WHERE nombre = 'Software' AND descripcion = 'Outlook, Office y programas de terceros.';

UPDATE ticket_categorias SET descripcion = 'Contraseña olvidada, cuenta bloqueada, problemas con tu línea móvil o algo que no encaja en las anteriores.'
 WHERE nombre = 'Otros' AND descripcion = 'Líneas móviles, contraseñas, bloqueos y lo que no encaje en las anteriores.';

UPDATE ticket_categorias SET descripcion = 'Un error, lentitud o reporte que no sale en un módulo del SIGA que ya usas. Para pedir un acceso nuevo, usa Solicitudes.'
 WHERE nombre = 'SIGA' AND descripcion = 'Problemas con el ERP SIGA: módulos, accesos, reportes y actualizaciones.';

UPDATE ticket_categorias SET descripcion = 'Una aplicación propia de la empresa, en la web o en el celular, da error, no carga o no guarda.'
 WHERE nombre = 'Aplicaciones Web y Móviles' AND descripcion = 'Fallas en las aplicaciones internas, en su versión web o móvil.';
