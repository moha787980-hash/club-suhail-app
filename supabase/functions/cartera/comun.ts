// Lo que usan las dos carteras: qué lleva la tarjeta de cada tienda, los secretos y la firma. Sin paquetes de fuera: firma el propio Deno.
export type Bytes = Uint8Array<ArrayBuffer>;
export const texto = (s: string) => new TextEncoder().encode(s) as Bytes;

const WEB = "https://clubsuhail.com/";
export type Tienda = { ref: "kebab" | "super"; nombre: string; tarjeta: string; uso: string; fondo: string; letra: string; app: string; legal: string[]; icono: string; tono: string };
// La tienda sale del número: lo que empieza por 963 es del Kebab y por 962, del súper. Colores: los de la tarjeta en cada app (web/kebab.html y web/index.html).
// En Google el logo va dentro de un círculo: el color del Kebab es el de su icono (img/icon-kebab-512.png), y así el círculo no se nota
export const TIENDAS: Record<string, Tienda> = {
  963: { ref: "kebab", nombre: "Kebab Suhail", tarjeta: "Tarjeta del Kebab", uso: "Pásala por el lector del kiosco", fondo: "rgb(248, 208, 86)", letra: "rgb(22, 24, 29)", app: WEB + "kebab.html", legal: [WEB + "condiciones-kebab.html", WEB + "privacidad-kebab.html"], icono: WEB + "img/icon-kebab-512.png", tono: "#fbbf1e" },
  962: { ref: "super", nombre: "Supermercado Suhail", tarjeta: "Tarjeta del súper", uso: "Enséñala al pagar", fondo: "rgb(30, 79, 168)", letra: "rgb(255, 255, 255)", app: WEB + "#super", legal: [WEB + "condiciones-supermercado.html", WEB + "privacidad-supermercado.html"], icono: WEB + "img/icon-512.png", tono: "#1e4fa8" },
};
// El número, partido como en la app y en la foto de la tarjeta: así se copia sin perderse
export const partido = (n: string) => `${n[0]} ${n.slice(1, 7)} ${n.slice(7)}`;
// Safari olvida la cuenta a los 7 días sin abrir la app: la tarjeta guardada dice cómo volver a entrar, igual que la foto. Con las cifras solo entra quien tiene una dada por la app o del Kebab (app_vincular)
export const ENTRAR = "Para volver a entrar en la app";
export const entrar = (n: string) => /^(962[5-9]|963)/.test(n) ? "Si tienes cuenta: con tu teléfono y las 4 últimas cifras de este número." : "Pide un código en caja.";

// Sin alguno de sus secretos esa cartera está apagada: no es un fallo, es que todavía no hay cuenta
export class Apagada extends Error {}
export const secreto = (nombre: string) => { const v = (Deno.env.get(nombre) ?? "").trim(); if (!v) throw new Apagada(nombre); return v; };

// Los secretos se pegan a mano en Supabase: vale el archivo entero, con sus líneas o todo en una, y también solo lo de dentro.
// Si uno no se entiende se dice cuál es y nada más: el error de quien lo lee puede traer un trozo de la clave, y acabaría escrito en el registro
export function abre(nombre: string, pegado = secreto(nombre)): Bytes {
  try { return Uint8Array.from(atob((/-----BEGIN[^-]+-----([^-]+)/.exec(pegado)?.[1] ?? pegado).replace(/\\[nr]|\s/g, "")), (c) => c.charCodeAt(0)); }
  catch { throw new Error(`${nombre} no está bien pegado`); }
}

export const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
export async function firma(nombre: string, clave: Bytes, datos: Bytes): Promise<Bytes> {
  const k = await crypto.subtle.importKey("pkcs8", clave, RSA, false, ["sign"]).catch(() => { throw new Error(`${nombre} no es una clave RSA sin contraseña (PKCS#8)`); });
  return new Uint8Array(await crypto.subtle.sign(RSA, k, datos));
}
