# Plaza Las Palmeras

Demo local de una landing pública y una agenda privada para el paquete Lavado + Corte.

## Inicio

Requiere Node.js 22.16 o posterior. Desde esta carpeta ejecutá `npm start` o abrí `Iniciar-demo.cmd` en Windows.

- Landing: http://127.0.0.1:4840/
- Panel: http://127.0.0.1:4840/panel
- Acceso local de prueba: usuario `admin` y contraseña `palmeras-demo`. Se pueden configurar con `PALMERAS_USUARIO` y `PALMERAS_CLAVE`.

Enviá una solicitud con datos ficticios. Abrí el panel y confirmá ambos cupos. Podés enviar dos solicitudes para la misma franja y confirmar una para probar cómo el panel permite reubicar la otra. WhatsApp prepara el mensaje y requiere envío manual.

La base SQLite se guarda en `data/reservas.sqlite`. La demo usa cupos y horarios de ejemplo, con un cupo por servicio y hora. El servidor escucha solo en el equipo local. Para publicar el flujo completo hace falta alojamiento con servidor y persistencia. GitHub Pages por sí solo puede alojar la interfaz estática.

## Despliegue en Sites

El Worker de `hosting/` sirve la misma interfaz y guarda las solicitudes en D1. La migración está en `drizzle/`. Configurá `PALMERAS_CLAVE` como secreto de hosting. El usuario es `admin` de forma predeterminada y se puede configurar con `PALMERAS_USUARIO`. Para generar el artefacto ejecutá `node hosting/build.mjs`.

En un entorno de demostración con datos ficticios, `PALMERAS_MOSTRAR_ACCESO=1` hace visibles las credenciales del panel. Desactivá esa opción y rotá la contraseña antes de usarlo con reservas reales.
