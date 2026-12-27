// CLUB SUHAIL - función "tpv": la usan las cajas (Caja Suhail en el súper; en el Kebab, la que se dé de alta en la tabla cajas).
// La caja manda x-caja-id y x-caja-clave. La clave se compara con cajas.clave_hash (sha256 hex).
// Acciones: identificar, alta, compra, devolucion, entregar, premios, reglas, reglas_guardar.
// Desde la 008 y la 009: socios, codigo_app, ticket, ofertas, oferta_foto, copia. Una caja antigua sigue funcionando igual: no las usa.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-caja-id, x-caja-clave, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
class HttpError extends Error { status: number; constructor(s: number, m: string) { super(m); this.status = s; } }
const MOTIVO: Record<string, string> = {
  caducado: "el código ha caducado, que lo pida otra vez en la app",
  anulado: "el cliente lo canceló",
  sin_puntos: "al cliente no le quedan puntos para este premio",
  agotado: "este premio está agotado",
};
const entero = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : 0; };
// Un importe son céntimos enteros, como los manda la caja. Si falta o viene otra cosa se contesta que no: antes se apuntaba una compra de 0 €. Uno negativo cuenta como 0: el redondeo de una oferta puede dejar el total de la caja en −1 céntimo, y esa venta es buena
const centimos = (v: unknown) => {
  const n = typeof v === "string" && /^-?\d+$/.test(v) ? Number(v) : v;
  if (typeof n !== "number" || !Number.isSafeInteger(n)) throw new HttpError(400, "El importe tiene que venir en céntimos, sin decimales");
  return Math.max(0, n);
};

async function sha256hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function iguales(a: string, b: string) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

// deno-lint-ignore no-explicit-any
type Fila = Record<string, any>;

// La caja tira lo que se le contesta con un 400, y lo que se le contesta con un 503 lo guarda y lo repite sola. Un «no» de verdad es lo que la base dice de los datos que le llegan: sus propios avisos (P0001), o un valor que no vale (22), que choca con otro (23) o que no cabe (54).
// Lo demás es que ahora no puede: no contesta, va tarde, chocan dos a la vez, le falta algo o no reconoce a esta función. Con un 400 ahí, el cliente perdía para siempre los puntos de esa compra
async function rpc(fn: string, args: Fila) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) {
    const m = String(error.message || "error");
    if (!/^(P0001$|22|23|54)/.test(error.code || "") || m === "sin permiso") { console.error(fn, error); throw new HttpError(503, "El club no contesta ahora. Prueba en un momento"); }
    throw new HttpError(400, m.charAt(0).toUpperCase() + m.slice(1));
  }
  return data;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const cajaId = (req.headers.get("x-caja-id") ?? "").trim().slice(0, 40);
  const clave = req.headers.get("x-caja-clave") ?? "";
  if (!cajaId || !clave) return json({ error: "Falta la clave de la caja" }, 401);
  const { data: caja, error: roto } = await sb.from("cajas").select("*").eq("id", cajaId).maybeSingle();
  if (roto) { console.error(roto); return json({ error: "Error del servidor" }, 500); } // si la base no contesta, la clave no está mal: la caja lo repite luego
  if (!caja || !caja.activa || !iguales(await sha256hex(clave), String(caja.clave_hash || ""))) return json({ error: "Clave de la caja incorrecta" }, 401);
  const neg = caja.negocio || "supermercado";
  try {
    const b = (await req.json()) as Fila;
    const codigo = String(b.codigo ?? "").trim();
    switch (b.accion) {
      case "identificar": {
        const r = await rpc("caja_identificar", { p_codigo: codigo, p_negocio: neg });
        // Caja Suhail 13.9 dice «ya se entregó» con cualquier código que no valga: el motivo va junto al nombre del premio
        const motivo = r?.tipo === "canje" ? MOTIVO[r.estado] : null;
        return json(motivo ? { ...r, motivo, recompensa: `${r.recompensa}. OJO: ${motivo}` } : r);
      }
      case "alta": {
        const tel = String(b.telefono ?? "").replace(/\D/g, "");
        if (tel && tel.length !== 9) throw new HttpError(400, "El teléfono debe tener 9 cifras");
        return json(await rpc("caja_alta", { p_codigo: codigo, p_nombre: String(b.nombre ?? ""), p_apellidos: String(b.apellidos ?? ""), p_telefono: tel, p_acepta_datos: b.acepta_datos === true, p_acepta_ofertas: b.acepta_ofertas === true, p_negocio: neg }));
      }
      case "compra": {
        const ticket = String(b.ticket ?? "").trim();
        if (!ticket) throw new HttpError(400, "Falta el número de ticket");
        const r = await rpc("caja_compra", { p_codigo: codigo, p_importe_cent: centimos(b.importe_cent), p_ticket: cajaId + ":" + ticket, p_usar_puntos: Math.max(0, entero(b.usar_puntos)), p_negocio: neg, p_extra_cent: Math.max(0, entero(b.extra_cent)) });
        // el detalle va después y nunca estorba: si viene mal, la compra y los puntos ya están apuntados
        if (b.detalle) try { await rpc("caja_ticket", { p_ticket: cajaId + ":" + ticket, p_detalle: b.detalle, p_negocio: neg }); } catch (e) { console.error("detalle del ticket", (e as Error).message); }
        return json(r);
      }
      // El detalle de una compra ya apuntada (la que se cobró con un móvil, o la que se quedó sin él)
      case "ticket":
        return json(await rpc("caja_ticket", { p_ticket: cajaId + ":" + String(b.ticket ?? "").trim(), p_detalle: b.detalle ?? {}, p_negocio: neg }));
      // Los socios que han cambiado desde la última vez: los que se han dado de alta en la app, sus puntos y sus datos
      case "socios":
        return json(await rpc("caja_socios", { p_desde: b.desde ? String(b.desde).slice(0, 80) : null, p_negocio: neg }));
      // Código de 6 cifras para que un socio que ya tiene tarjeta entre en la app. Vale una vez y dura 15 minutos
      case "codigo_app":
        return json(await rpc("caja_codigo_app", { p_codigo: codigo, p_negocio: neg }));
      // La lista entera de ofertas de la caja. Contesta a cuáles les falta la foto
      case "ofertas":
        return json(await rpc("caja_ofertas", { p_ofertas: b.ofertas ?? null, p_negocio: neg }));
      // { ref, hash, foto: "data:image/jpeg;base64,…", llena: true si la foto llena el recuadro }
      case "oferta_foto": {
        const hash = String(b.hash ?? ""), m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.foto ?? ""));
        if (!/^[a-z0-9]{6,64}$/.test(hash) || !m || m[2].length > 2_000_000) throw new HttpError(400, "Esa foto no vale");
        const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
        const es = bytes[0] === 0xff && bytes[1] === 0xd8 ? "jpeg" : bytes[0] === 0x89 && bytes[1] === 0x50 ? "png" : bytes[0] === 0x52 && bytes[8] === 0x57 ? "webp" : "";
        if (es !== m[1]) throw new HttpError(400, "Esa foto no vale");
        const ruta = `caja/${hash}${b.llena ? "-ll" : ""}.${es === "jpeg" ? "jpg" : es}`;
        const { error } = await sb.storage.from("fotos").upload(ruta, bytes, { contentType: "image/" + es, cacheControl: "31536000", upsert: true });
        if (error) throw error;
        return json(await rpc("caja_oferta_foto", { p_ref: String(b.ref ?? ""), p_hash: hash, p_url: sb.storage.from("fotos").getPublicUrl(ruta).data.publicUrl, p_negocio: neg }));
      }
      // La copia de seguridad del día: la caja la guarda en su propio servidor. Solo la caja principal
      case "copia":
        if (!caja.puede_reglas) throw new HttpError(403, "Esta caja no puede llevarse la copia");
        return json(await rpc("caja_copia", { p_negocio: neg }));
      // { accion:"devolucion", ticket: el de la compra, referencia: el de la devolución, importe_cent: lo devuelto (sin él, todo) }
      case "devolucion": {
        const ticket = String(b.ticket ?? "").trim(), referencia = String(b.referencia ?? "").trim();
        if (!ticket || !referencia) throw new HttpError(400, "Falta el ticket o la referencia de la devolución");
        return json(await rpc("caja_devolucion", { p_ticket: cajaId + ":" + ticket, p_importe_cent: b.importe_cent == null ? null : centimos(b.importe_cent), p_referencia: cajaId + ":" + referencia, p_negocio: neg }));
      }
      case "entregar":
        return json(await rpc("caja_entregar_canje", { p_codigo: codigo, p_negocio: neg }));
      case "premios": {
        const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
        const { data, error } = await sb.from("recompensas").select("nombre, puntos, desde, hasta").eq("activa", true).eq("negocio", neg).order("puntos", { ascending: true });
        if (error) throw error;
        return json({ premios: (data || []).filter((x: Fila) => (!x.desde || x.desde <= hoy) && (!x.hasta || x.hasta >= hoy)).map((x: Fila) => ({ nombre: x.nombre, puntos: x.puntos })) });
      }
      case "reglas": {
        const { data, error } = await sb.from("reglas").select("*").eq("negocio", neg).maybeSingle();
        if (error) throw error;
        return json({ reglas: data, puede_reglas: !!caja.puede_reglas });
      }
      case "reglas_guardar": {
        if (!caja.puede_reglas) throw new HttpError(403, "Esta caja no puede cambiar las reglas");
        const g = (b.reglas ?? {}) as Fila;
        const n = { centimos_por_tramo: entero(g.centimos_por_tramo), puntos_por_tramo: entero(g.puntos_por_tramo), minimo_compra_cent: entero(g.minimo_compra_cent), valor_punto_centimos: Number(g.valor_punto_centimos), paso_canje_puntos: entero(g.paso_canje_puntos), minimo_canje_puntos: entero(g.minimo_canje_puntos), puntos_bienvenida: entero(g.puntos_bienvenida), caducidad_meses: entero(g.caducidad_meses), actualizado: new Date().toISOString() };
        if (n.centimos_por_tramo < 1 || n.paso_canje_puntos < 1 || !(n.valor_punto_centimos > 0) || n.puntos_por_tramo < 0 || n.minimo_compra_cent < 0 || n.minimo_canje_puntos < 0 || n.puntos_bienvenida < 0 || n.caducidad_meses < 0) throw new HttpError(400, "Revisa los números");
        const { data, error } = await sb.from("reglas").update(n).eq("negocio", neg).select("*").single();
        if (error) throw error;
        return json({ reglas: data });
      }
      default:
        return json({ error: "Acción desconocida" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Error del servidor" }, 500);
  }
});
