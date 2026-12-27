// Avisos al móvil. POST /functions/v1/enviar-push, con la sesión de quien lo manda:
//   { mensaje: <id> }  un mensaje de Gestión a los socios que toque (solo el administrador)
//   { comanda: <id> }  a un cliente, que su pedido se está preparando, ya está listo o no se puede hacer (quien lleva los pedidos de esa tienda)
// Secretos necesarios: VAPID_PUBLIC, VAPID_PRIVATE, VAPID_EMAIL (supabase secrets set ...)
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CLAVE = Deno.env.get("VAPID_PUBLIC");
type Movil = { endpoint: string; p256dh: string; auth: string };
const hora = (f: string) => new Date(f).toLocaleTimeString("es-ES", { timeZone: "Europe/Madrid", hour: "numeric", minute: "2-digit" });
const frase = (t: string) => (/[.!?]$/.test(t) ? t : t + ".");

// Con las mismas palabras que la pantalla del pedido (Pedir.dicho, en web/js/pedir.js)
// deno-lint-ignore no-explicit-any
const DICE: Record<string, (k: any) => [string, string]> = {
  preparando: (k) => [`Tu pedido ${k.numero} se está preparando`, k.lista_para ? `Listo sobre las ${hora(k.lista_para)}.${k.cobrado ? "" : " Pagas al recogerlo."}` : "Te avisamos cuando esté listo."],
  listo: (k) => [`Tu pedido ${k.numero} ya está listo`, `Recógelo en el mostrador${k.cobrado ? "" : " y paga allí"}.`],
  cancelado: (k) => [`No podemos hacer tu pedido ${k.numero}`, frase(k.motivo || "Pregunta en la tienda")],
};

// Si el servicio de avisos no contesta se sigue con los demás (el plazo que trae la librería no corta la espera en Deno)
const plazo = <T>(p: Promise<T>, ms = 8000) => { let t: ReturnType<typeof setTimeout>; return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error("no contesta")), ms); })]).finally(() => clearTimeout(t)); };

// Veinticinco a la vez: uno detrás de otro, con muchos socios, la página del encargado se cansaba de esperar. El móvil que ya no existe se borra.
async function manda(moviles: Movil[], aviso: Record<string, string>, como = {}) {
  webpush.setVapidDetails("mailto:" + (Deno.env.get("VAPID_EMAIL") ?? "club@clubsuhail.com"), CLAVE!, Deno.env.get("VAPID_PRIVATE")!);
  let enviados = 0, caducadas = 0; const texto = JSON.stringify(aviso), cola = [...moviles];
  await Promise.all(Array.from({ length: 25 }, async () => {
    for (let m; (m = cola.shift());) {
      try { await plazo(webpush.sendNotification({ endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } }, texto, como)); enviados++; }
      catch (e) {
        const { statusCode: n, message } = e as { statusCode?: number; message: string };
        if (n === 404 || n === 410) { await db.from("push_subs").delete().eq("endpoint", m.endpoint); caducadas++; } else console.error("aviso sin enviar", n ?? "", message);
      }
    }
  }));
  return { enviados, caducadas };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { data: u } = await db.auth.getUser((req.headers.get("authorization") ?? "").replace("Bearer ", ""));
    if (!u?.user) return json({ error: "inicia sesión" }, 401);
    if (!CLAVE) return json({ error: "los avisos al móvil todavía no están puestos en el servidor" }, 409);
    const { data: yo } = await db.from("staff").select("rol,activo,negocio,permisos").eq("user_id", u.user.id).maybeSingle();
    const { mensaje, comanda } = await req.json().catch(() => ({})), jefe = yo?.activo && yo.rol === "admin";
    if (comanda) {
      const { data: k } = await db.from("comandas").select("id,negocio,numero,estado,lista_para,cobrado,motivo").eq("id", comanda).maybeSingle();
      if (!k || !(jefe || (yo?.activo && (yo.negocio ?? "supermercado") === k.negocio && (!yo.permisos || yo.permisos.includes("pedidos"))))) return json({ error: "sin permiso" }, 403);
      const { data, error } = await db.rpc("destinatarios_comanda", { p_id: k.id }); if (error) throw error;
      const moviles = (data ?? []) as Movil[]; if (!moviles.length || !DICE[k.estado]) return json({ enviados: 0, total: 0 });
      const [title, body] = DICE[k.estado](k), tag = "comanda-" + k.id;
      // si el móvil estaba apagado le llega solo lo último, y pasada una hora ya no le sirve
      const { enviados } = await manda(moviles, { title, body, tag, url: (k.negocio === "kebab" ? "./kebab.html#" : "./index.html#") + tag }, { TTL: 3600, urgency: "high", topic: tag });
      return json({ enviados, total: moviles.length });
    }
    if (!jefe) return json({ error: "solo administrador" }, 403);
    const { data: m } = await db.from("mensajes").select("*").eq("id", mensaje ?? 0).maybeSingle(); if (!m) return json({ error: "ese mensaje ya no está" }, 404);
    const { data, error } = await db.rpc("destinatarios_push", { p_mensaje: m.id }); if (error) throw error;
    const moviles = (data ?? []) as Movil[], r = await manda(moviles, { title: m.titulo, body: m.texto, url: (m.negocio === "kebab" ? "./kebab.html" : "./index.html") + "#inicio" });
    await db.from("mensajes").update({ enviados: r.enviados }).eq("id", m.id);
    await db.from("auditoria").insert({ usuario: u.user.id, accion: "enviar_push", detalle: { mensaje: m.id, ...r } });
    return json({ enviados: r.enviados, total: moviles.length });
  } catch (e) { console.error("enviar-push", e); return json({ error: "Los avisos no funcionan ahora mismo" }, 500); }
});
