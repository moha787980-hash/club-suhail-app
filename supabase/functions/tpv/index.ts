// =====================================================================
// API del TPV · Club Suhail (Supabase Edge Function, Deno)
// La caja (Caja Suhail u otro TPV) llama aquí con su ID y su clave secreta.
// La clave service_role solo vive en el servidor; la caja nunca la ve.
//
// POST https://<proyecto>.supabase.co/functions/v1/tpv
// Cabeceras: x-caja-id, x-caja-clave, Content-Type: application/json
// Cuerpo: { "accion": "identificar" | "compra" | "alta" | "entregar" | "premios" | "reglas" | "reglas_guardar" | "devolver" | "cupon", ... }
//
// OJO: la función que está funcionando de verdad NO es igual que esta. Antes de desplegar, descarga la real
// y añádele solo "devolver" y "cupon". No la cambies por esta.
// =====================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-caja-id, x-caja-clave",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function sha256(t: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);

  // 1) ¿Caja autorizada?
  const id = req.headers.get("x-caja-id") ?? "";
  const clave = req.headers.get("x-caja-clave") ?? "";
  const { data: caja } = await db.from("cajas").select("*").eq("id", id).eq("activa", true).maybeSingle();
  if (!caja || caja.clave_hash !== (await sha256(clave))) return json({ error: "caja no autorizada" }, 401);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "JSON no válido" }, 400); }
  const neg = caja.negocio as string;

  // 2) Acciones
  const llamar = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(fn, args);
    if (error) return json({ error: error.message }, 400);
    return json(data);
  };
  switch (b.accion) {
    case "identificar":
      return llamar("caja_identificar", { p_codigo: String(b.codigo ?? ""), p_negocio: neg });
    case "compra":
      // importe en céntimos; ticket = número único del ticket de esa caja
      return llamar("caja_compra", {
        p_codigo: String(b.codigo ?? ""),
        p_importe_cent: Math.round(Number(b.importe_cent)),
        p_ticket: `${id}:${b.ticket}`,
        p_usar_puntos: Math.max(0, Math.round(Number(b.usar_puntos ?? 0))),
        p_negocio: neg,
        // céntimos gastados en productos de doble puntos (opcional)
        p_extra_cent: Math.max(0, Math.round(Number(b.extra_cent ?? 0))),
      });
    case "alta":
      return llamar("caja_alta", {
        p_codigo: String(b.codigo ?? ""), p_nombre: String(b.nombre ?? ""), p_apellidos: String(b.apellidos ?? ""),
        p_telefono: String(b.telefono ?? ""), p_acepta_datos: b.acepta_datos === true,
        p_acepta_ofertas: b.acepta_ofertas === true, p_negocio: neg,
      });
    case "entregar":
      return llamar("caja_entregar_canje", { p_codigo: String(b.codigo ?? ""), p_negocio: neg });
    case "devolver":
      // ticket = el de la compra; importe_cent = lo devuelto (sin él, todo); ref = número del ticket de devolución
      return llamar("caja_devolver", {
        p_ticket: `${id}:${b.ticket}`, p_importe_cent: b.importe_cent == null ? null : Math.round(Number(b.importe_cent)),
        p_ref: b.ref == null ? null : `${id}:${b.ref}`, p_negocio: neg,
      });
    case "cupon":
      return llamar("caja_usar_cupon", { p_codigo: String(b.codigo ?? ""), p_oferta: Number(b.oferta), p_negocio: neg });
    case "premios": {
      // regalos por puntos para el visor del cliente
      const hoy = new Date().toISOString().slice(0, 10);
      const { data, error } = await db.from("recompensas").select("nombre,categoria,puntos,stock,desde,hasta")
        .eq("negocio", neg).eq("activa", true).gt("stock", 0).order("orden");
      if (error) return json({ error: error.message }, 400);
      return json({ premios: (data ?? []).filter((r) => (!r.desde || r.desde <= hoy) && (!r.hasta || r.hasta >= hoy)) });
    }
    case "reglas": {
      const { data, error } = await db.from("reglas").select("*").eq("negocio", neg).maybeSingle();
      if (error || !data) return json({ error: error?.message ?? "sin normas" }, 400);
      return json({ reglas: data });
    }
    case "reglas_guardar": {
      // solo la caja del encargado (cajas.puede_reglas) y con valores con sentido
      if (!caja.puede_reglas) return json({ error: "esta caja no puede cambiar las normas" }, 403);
      const n = (k: string, min: number, max: number) => {
        const v = Number((b.reglas as Record<string, unknown> | undefined)?.[k]);
        if (!Number.isFinite(v) || v < min || v > max) throw new Error("valor no válido: " + k);
        return v;
      };
      let upd: Record<string, unknown>;
      try {
        upd = {
          centimos_por_tramo: Math.round(n("centimos_por_tramo", 1, 100000)),
          puntos_por_tramo: Math.round(n("puntos_por_tramo", 0, 1000)),
          valor_punto_centimos: Math.round(n("valor_punto_centimos", 0.001, 10000) * 1000) / 1000,
          minimo_compra_cent: Math.round(n("minimo_compra_cent", 0, 1000000)),
          minimo_canje_puntos: Math.round(n("minimo_canje_puntos", 1, 100000)),
          paso_canje_puntos: Math.round(n("paso_canje_puntos", 1, 100000)),
          puntos_bienvenida: Math.round(n("puntos_bienvenida", 0, 100000)),
          caducidad_meses: Math.round(n("caducidad_meses", 0, 120)),
          actualizado: new Date().toISOString(),
        };
      } catch (e) { return json({ error: (e as Error).message }, 400); }
      const { data, error } = await db.from("reglas").update(upd).eq("negocio", neg).select("*").maybeSingle();
      if (error) return json({ error: error.message }, 400);
      await db.from("auditoria").insert({ accion: "reglas_desde_caja", detalle: { caja: id, ...upd } });
      return json({ reglas: data });
    }
    default:
      return json({ error: "acción desconocida" }, 400);
  }
});
