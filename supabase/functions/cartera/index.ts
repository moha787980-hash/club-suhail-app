// La tarjeta, en la cartera del móvil. La abre un enlace de la app (web/js/cartera.js), que no puede mandar cabeceras: por eso va sin «Verify JWT».
//   GET /functions/v1/cartera?en=apple&n=<13 cifras>&de=<nombre>     contesta el pase, y Safari lo abre con «Añadir»
//   GET /functions/v1/cartera?en=google&n=<13 cifras>&de=<nombre>    lleva a Google Wallet con la tarjeta firmada
// No mira la base ni guarda ni apunta nada, tampoco en el registro: el número ya lo tiene el cliente, y la tarjeta no dice más que ese número y su nombre.
// Está apagada: hasta que haya cuentas y se pongan sus secretos contesta que todavía no se puede. Qué hacer ese día, en LEEME.md
import { pase } from "./apple.ts";
import { Apagada, TIENDAS } from "./comun.ts";
import { enlace } from "./google.ts";

// Una página corta, y en texto: desde su dirección Supabase no deja servir HTML y enseñaría las etiquetas
const di = (estado: number, ...parrafos: string[]) => new Response(parrafos.join("\n\n") + "\n", { status: estado, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...(estado === 405 ? { Allow: "GET, HEAD" } : {}) } });
const OTRA_VEZ = "Vuelve a la app y toca otra vez el botón.", SIGUE = "Vuelve atrás: la tienes en la app y vale igual.";

// Cada cosa, una sola vez: si un enlace trae dos números no se adivina cuál es el bueno
const uno = (q: URLSearchParams, k: string) => (q.getAll(k).length > 1 ? null : (q.get(k) ?? "").trim());
// 13 cifras, de una de las dos tiendas y con su cifra de control (EAN-13): las de los sitios pares cuentan por tres
const numero = (n: string) => /^96[23]\d{10}$/.test(n) && [...n].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0;
// Letras de cualquier idioma, espacios, guiones y apóstrofos, y el punto de una abreviatura (Fco. Javier, M.ª Carmen) pero no el de una dirección de internet. Hasta 60, como en el alta
const nombre = (s: string) => [...s].length <= 60 && /^[\p{L}\p{M} .'’‘´`-]*$/u.test(s) && !/\.\p{L}{2}/u.test(s) && (!s || /\p{L}/u.test(s));

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return di(405, "Esta dirección solo sirve para guardar la tarjeta.");
  const q = new URL(req.url).searchParams, en = uno(q, "en"), n = uno(q, "n"), de = uno(q, "de")?.normalize("NFC").replace(/\s+/g, " ") ?? null;
  if (n === null || de === null || (en !== "apple" && en !== "google")) return di(400, "Este enlace no está bien.", OTRA_VEZ);
  if (!numero(n)) return di(400, "Ese número de tarjeta no está bien.", OTRA_VEZ);
  if (!nombre(de)) return di(400, "Ese nombre no se puede poner en la tarjeta: solo letras, y 60 como mucho.", "Cámbialo en la app, en tu cuenta, y prueba otra vez.");
  const t = TIENDAS[n.slice(0, 3)];
  try {
    if (en === "google") return new Response(null, { status: 302, headers: { Location: await enlace(t, n, de), "Cache-Control": "no-store" } });
    return new Response(await pase(t, n, de), { headers: { "Content-Type": "application/vnd.apple.pkpass", "Content-Disposition": `attachment; filename="tarjeta-${t.ref}.pkpass"`, "Cache-Control": "private, no-cache" } });
  } catch (e) {
    if (e instanceof Apagada) { console.warn(`cartera: ${en} está apagada, falta ${e.message}`); return di(503, "Todavía no se puede guardar la tarjeta en la cartera del móvil.", SIGUE); }
    console.error(`cartera: ${en}.`, (e as Error).message); return di(500, "Ahora no se puede guardar la tarjeta en la cartera del móvil.", SIGUE);
  }
});
