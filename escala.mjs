// Los tres pedidos que una tienda le hace a la API de Escala Envíos.
// Va sólo en el servidor: la clave no puede llegar al navegador.
// Documentación: https://api.escalaenvios.com.ar/v1/docs

const API = process.env.ESCALA_API_URL ?? "https://api.escalaenvios.com.ar/v1";

/** Un error de la API. `mensaje` se le puede mostrar a una persona; `codigo` no cambia. */
export class ErrorDeEnvios extends Error {
  constructor(estado, { error, mensaje, campos } = {}) {
    super(mensaje ?? "No pudimos consultar los envíos. Probá de nuevo.");
    this.estado = estado;
    this.codigo = error;
    this.campos = campos ?? [];
    // Con estos se puede repetir igual; con los demás hay que corregir algo.
    this.sePuedeRepetir = !estado || estado === 429 || estado >= 500;
  }
}

async function escala(ruta, datos) {
  let respuesta;
  try {
    respuesta = await fetch(API + ruta, {
      method: datos ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${process.env.ESCALA_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: datos && JSON.stringify(datos),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ErrorDeEnvios(0);
  }
  const cuerpo = await respuesta.json().catch(() => undefined);
  if (!respuesta.ok || !cuerpo) throw new ErrorDeEnvios(respuesta.status, cuerpo);
  return cuerpo;
}

/** En el checkout, cuando el comprador ya escribió su código postal. */
export async function opcionesDeEnvio(cp, items) {
  const sumar = (campo) => items.reduce((total, item) => total + item[campo] * item.cantidad, 0);
  const { opciones } = await escala("/cotizaciones", {
    cp_destino: cp,
    peso_g: sumar("peso_g"),
    valor_declarado: sumar("precio"),
  });
  return opciones;
}

/** Cuando elige retirar: las más cercanas a su código postal van primero. */
export async function sucursalesCerca(cp, transportista) {
  const consulta = new URLSearchParams({ cp, transportista, limite: "10" });
  const { sucursales } = await escala(`/sucursales?${consulta}`);
  return sucursales;
}

/** Cuando se acredita el pago. Repetirlo no lo duplica: se reconoce por su número. */
export async function mandarPedido({ numero, opcion, sucursal, destinatario, domicilio, items }) {
  const sumar = (campo) => items.reduce((total, item) => total + item[campo] * item.cantidad, 0);
  return escala("/pedidos", {
    referencia: String(numero),
    opcion,
    ...(sucursal ? { sucursal } : { domicilio }),
    destinatario,
    paquete: { peso_g: sumar("peso_g") },
    valor_declarado: sumar("precio"),
  });
}
