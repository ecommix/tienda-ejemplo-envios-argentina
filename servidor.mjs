// Una tienda mínima, sin dependencias: catálogo, checkout con envío y pedido.
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { ErrorDeEnvios, mandarPedido, opcionesDeEnvio, sucursalesCerca } from "./escala.mjs";
import { PRODUCTOS } from "./productos.mjs";

const PEDIDOS = new URL("./pedidos.json", import.meta.url);
const PAGINA = new URL("./publico/index.html", import.meta.url);

class Invalido extends Error {}

/** Lo que manda el navegador trae sólo id y cantidad: el precio y el peso salen de acá. */
function leerItems(items) {
  if (!Array.isArray(items) || !items.length) throw new Invalido("El carrito está vacío.");
  return items.map(({ id, cantidad }) => {
    const producto = PRODUCTOS.find((p) => p.id === id);
    if (!producto || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50)
      throw new Invalido("Hay un producto que no es válido.");
    return { ...producto, cantidad };
  });
}

function leerCp(cp) {
  if (!/^\d{4}$/.test(cp ?? "")) throw new Invalido("El código postal lleva 4 números.");
  return cp;
}

async function guardar(pedido) {
  const pedidos = JSON.parse(await readFile(PEDIDOS, "utf8").catch(() => "[]"));
  const numero = 1001 + pedidos.length;
  pedidos.push({ numero, ...pedido });
  await writeFile(PEDIDOS, JSON.stringify(pedidos, null, 2));
  return numero;
}

const RUTAS = {
  "GET /api/productos": () => ({ productos: PRODUCTOS }),

  "POST /api/envios": async ({ cuerpo }) => ({
    opciones: await opcionesDeEnvio(leerCp(cuerpo.cp), leerItems(cuerpo.items)),
  }),

  "GET /api/sucursales": async ({ consulta }) => ({
    sucursales: await sucursalesCerca(leerCp(consulta.get("cp")), consulta.get("transportista") ?? ""),
  }),

  // En una tienda de verdad esto corre cuando el medio de pago avisa que se acreditó.
  "POST /api/pedidos": async ({ cuerpo }) => {
    const items = leerItems(cuerpo.items);
    const cp = leerCp(cuerpo.domicilio?.cp);
    // El precio del envío se vuelve a pedir: el que manda el navegador se puede cambiar.
    const elegida = (await opcionesDeEnvio(cp, items)).find((o) => o.opcion === cuerpo.opcion);
    if (!elegida) throw new Invalido("Esa opción de envío ya no está. Elegí otra.");
    const pedido = {
      opcion: elegida.opcion,
      envio: elegida.precio,
      sucursal: elegida.entrega === "sucursal" ? cuerpo.sucursal : null,
      destinatario: cuerpo.destinatario,
      domicilio: cuerpo.domicilio,
      items,
    };
    if (elegida.entrega === "sucursal" && !pedido.sucursal) throw new Invalido("Elegí una sucursal.");
    const numero = await guardar(pedido);
    try {
      const { avisos } = await mandarPedido({ numero, ...pedido });
      return { numero, envio: elegida.precio, avisos };
    } catch (error) {
      // La compra ya está hecha: que falle esto no la frena. Una tienda de verdad reintenta
      // si `sePuedeRepetir`, y si no le muestra el mensaje a quien la administra.
      console.error("pedido sin mandar", numero, error.codigo ?? error.message, error.campos ?? "");
      return { numero, envio: elegida.precio, avisos: ["El pedido quedó guardado, pero falta mandarlo al panel."] };
    }
  },
};

async function leerCuerpo(req) {
  let texto = "";
  for await (const parte of req) {
    texto += parte;
    if (texto.length > 20_000) throw new Invalido("El pedido es demasiado grande.");
  }
  try {
    return JSON.parse(texto || "{}") ?? {};
  } catch {
    throw new Invalido("No se entendió el pedido.");
  }
}

export const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, "http://tienda");
  const contestar = (estado, cuerpo) => {
    res.writeHead(estado, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(cuerpo));
  };
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(await readFile(PAGINA));
  }
  const ruta = RUTAS[`${req.method} ${url.pathname}`];
  if (!ruta) return contestar(404, { mensaje: "No existe." });
  try {
    const cuerpo = req.method === "POST" ? await leerCuerpo(req) : {};
    contestar(200, await ruta({ cuerpo, consulta: url.searchParams }));
  } catch (error) {
    if (error instanceof Invalido) return contestar(422, { mensaje: error.message });
    if (error instanceof ErrorDeEnvios) {
      console.error("escala", error.estado, error.codigo, error.message);
      // Un problema de la cuenta (clave o plan) lo ve quien administra, en el registro.
      const deLaCuenta = [401, 402, 403].includes(error.estado);
      return contestar(502, { mensaje: deLaCuenta ? "Ahora no podemos calcular el envío." : error.message });
    }
    console.error(error);
    contestar(500, { mensaje: "Algo falló. Probá de nuevo." });
  }
});

if (process.argv[1] && import.meta.url.endsWith("/servidor.mjs") && process.argv[1].endsWith("servidor.mjs")) {
  if (!process.env.ESCALA_API_KEY) console.warn("Falta ESCALA_API_KEY: copiá .env.example como .env y completala.");
  const puerto = Number(process.env.PORT) || 3000;
  servidor.listen(puerto, () => console.log(`Tienda de ejemplo en http://localhost:${puerto}`));
}
