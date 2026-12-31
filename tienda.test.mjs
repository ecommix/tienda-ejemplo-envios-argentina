// Pruebas contra una API simulada: no necesitan clave ni gastan consultas.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { createServer } from "node:http";
import { after, before, beforeEach, test } from "node:test";

const PEDIDOS = new URL("./pedidos.json", import.meta.url);
const OPCIONES = [
  { opcion: "correo_clasico_sucursal", nombre: "Correo Argentino Clásico a sucursal", transportista: "correo", entrega: "sucursal", precio: 7860, plazo_texto: "2 a 5 días hábiles" },
  { opcion: "andreani_domicilio", nombre: "Andreani a domicilio", transportista: "andreani", entrega: "domicilio", precio: 11900, plazo_texto: null },
];
let recibidos = [];
let falla = null;
let tienda;
let base;

const api = createServer(async (req, res) => {
  let texto = "";
  for await (const parte of req) texto += parte;
  recibidos.push({ ruta: `${req.method} ${req.url}`, clave: req.headers.authorization, datos: texto && JSON.parse(texto) });
  const contestar = (estado, cuerpo) => res.writeHead(estado, { "Content-Type": "application/json" }).end(JSON.stringify(cuerpo));
  if (falla && req.url.startsWith(falla.ruta)) return contestar(falla.estado, falla.cuerpo);
  if (req.url === "/cotizaciones") return contestar(200, { opciones: OPCIONES });
  if (req.url.startsWith("/sucursales")) return contestar(200, { sucursales: [{ codigo: "M0000" }] });
  contestar(201, { resultado: "nuevo", avisos: [] });
});

const escuchar = (servidor) =>
  new Promise((listo) => servidor.listen(0, "127.0.0.1", () => listo(`http://127.0.0.1:${servidor.address().port}`)));
const comprar = (datos) =>
  fetch(`${base}/api/pedidos`, { method: "POST", body: JSON.stringify({ items: [{ id: "yerba", cantidad: 2 }], destinatario: { nombre: "Ana" }, domicilio: { cp: "5500", calle: "San Martín", altura: "1", ciudad: "Mendoza" }, ...datos }) });

before(async () => {
  process.env.ESCALA_API_URL = await escuchar(api);
  process.env.ESCALA_API_KEY = "clave-de-prueba";
  tienda = (await import("./servidor.mjs")).servidor;
  base = await escuchar(tienda);
});
beforeEach(async () => { recibidos = []; falla = null; await rm(PEDIDOS, { force: true }); });
after(async () => { tienda.close(); api.close(); await rm(PEDIDOS, { force: true }); });

test("cotiza con el peso y el precio del servidor, no con los del navegador", async () => {
  const r = await fetch(`${base}/api/envios`, { method: "POST", body: JSON.stringify({ cp: "5500", items: [{ id: "yerba", cantidad: 2, precio: 1, peso_g: 1 }] }) });
  assert.equal(r.status, 200);
  assert.deepEqual(recibidos[0].datos, { cp_destino: "5500", peso_g: 2100, valor_declarado: 13000 });
  assert.equal(recibidos[0].clave, "Bearer clave-de-prueba");
});

test("un pedido a domicilio manda la dirección; uno a sucursal, sólo su código", async () => {
  assert.equal((await (await comprar({ opcion: "andreani_domicilio" })).json()).numero, 1001);
  assert.equal(recibidos.at(-1).datos.domicilio.calle, "San Martín");
  assert.equal((await (await comprar({ opcion: "correo_clasico_sucursal", sucursal: "M0000" })).json()).numero, 1002);
  assert.equal(recibidos.at(-1).datos.sucursal, "M0000");
  assert.ok(!("domicilio" in recibidos.at(-1).datos));
});

test("rechaza lo que no se puede cotizar o comprar", async () => {
  assert.equal((await comprar({ opcion: "inventada" })).status, 422);
  assert.equal((await comprar({ opcion: "correo_clasico_sucursal" })).status, 422);
  assert.equal((await comprar({ opcion: "andreani_domicilio", items: [] })).status, 422);
});

test("si el panel no recibe el pedido, la compra igual queda hecha", async () => {
  falla = { ruta: "/pedidos", estado: 502, cuerpo: { error: "transportista_sin_respuesta", mensaje: "Probá de nuevo." } };
  const r = await comprar({ opcion: "andreani_domicilio" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).avisos.length, 1);
});

test("un problema con la clave no se le cuenta al comprador", async () => {
  falla = { ruta: "/cotizaciones", estado: 401, cuerpo: { error: "clave_invalida", mensaje: "La clave no existe." } };
  const r = await fetch(`${base}/api/envios`, { method: "POST", body: JSON.stringify({ cp: "5500", items: [{ id: "mate", cantidad: 1 }] }) });
  assert.equal(r.status, 502);
  assert.equal((await r.json()).mensaje, "Ahora no podemos calcular el envío.");
});
