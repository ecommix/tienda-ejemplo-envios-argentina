# Tienda de ejemplo: Andreani y Correo Argentino en tu checkout

Una tienda mínima en Node.js que muestra precios y sucursales de **Andreani** y **Correo
Argentino** con la [API de Escala Envíos](https://escalaenvios.com.ar/api-de-envios/), y manda
cada compra al [panel](https://escalaenvios.com.ar/api-de-envios/), de donde salen los archivos
para MiCorreo y Andreani Pymes. Sin dependencias.

*Sample Node.js store that shows live rates and pickup points for Argentina's two main carriers,
Andreani and Correo Argentino.*

![Checkout de la tienda de ejemplo, con las opciones de envío y la lista de sucursales](docs/checkout.jpg)

*La captura usa precios inventados.*

## Probarla

Necesitás Node.js 20.6 o más nuevo y una clave. La clave se crea en el
[panel](https://api.escalaenvios.com.ar/panel), en **Claves**, y pide el plan activo: $49.990 por
mes, con 7 días gratis (precio de diciembre de 2026).

```bash
git clone https://github.com/ecommix/tienda-ejemplo-envios-argentina
cd tienda-ejemplo-envios-argentina
cp .env.example .env   # y completá ESCALA_API_KEY
npm start
```

Abrí http://localhost:3000. En el panel cargá también desde qué código postal despachás.

Las pruebas usan una API simulada, así que andan sin clave: `npm test`.

## Qué mirar

| Archivo | Qué tiene |
| --- | --- |
| [`escala.mjs`](escala.mjs) | Los tres pedidos a la API: cotizar, buscar sucursales y mandar la compra. Es lo que te llevás a tu tienda. |
| [`servidor.mjs`](servidor.mjs) | Cuándo se llama a cada uno, y qué hacer si falla. |
| [`publico/index.html`](publico/index.html) | El checkout. |
| [`productos.mjs`](productos.mjs) | El catálogo. Cada producto lleva su peso: sin peso no hay cotización. |

Tres decisiones que conviene copiar:

- **La clave vive en el servidor.** El navegador nunca la ve.
- **El precio del envío se vuelve a pedir al comprar.** El que manda el navegador se puede cambiar.
- **Si no se puede mandar el pedido al panel, la compra no se frena.** Queda guardada y se reintenta.

No tiene cobro ni base de datos: guarda las compras en `pedidos.json`. En una tienda de verdad,
el pedido se manda cuando el medio de pago avisa que se acreditó.

## Más

- [Documentación de la API](https://api.escalaenvios.com.ar/v1/docs) y [OpenAPI 3.1](https://api.escalaenvios.com.ar/v1/openapi.json)
- [Conector MCP para Claude y ChatGPT](https://escalaenvios.com.ar/envios-desde-claude-y-chatgpt/): sucursales y seguimiento, gratis y sin cuenta, en `https://api.escalaenvios.com.ar/mcp/publico`

Andreani y Correo Argentino son marcas de sus titulares. Escala Envíos no está asociada,
patrocinada ni respaldada por ninguna de ellas.
