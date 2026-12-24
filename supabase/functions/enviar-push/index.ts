// Envía un mensaje de la gestión como aviso al móvil (solo el administrador).
// POST /functions/v1/enviar-push { mensaje: <id> }   — con la sesión del administrador
// Secretos necesarios: VAPID_PUBLIC, VAPID_PRIVATE, VAPID_EMAIL (supabase secrets set ...)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
webpush.setVapidDetails("mailto:" + (Deno.env.get("VAPID_EMAIL") ?? "moha787980@gmail.com"), Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const { data: u } = await db.auth.getUser((req.headers.get("authorization") ?? "").replace("Bearer ", ""));
  if (!u?.user) return json({ error: "inicia sesión" }, 401);
  const { data: yo } = await db.from("staff").select("rol,activo").eq("user_id", u.user.id).maybeSingle();
  if (!yo?.activo || yo.rol !== "admin") return json({ error: "solo administrador" }, 403);
  const { mensaje, avisos } = await req.json().catch(() => ({}));
  if (avisos) { // avisos personales: puntos que caducan y cumpleaños
    const { data, error } = await db.rpc("avisos_push");
    if (error) return json({ error: error.message }, 400);
    let n = 0; const hechos = new Set<number>();
    for (const a of data ?? []) {
      const url = a.negocio === "kebab" ? "./kebab.html" : "./index.html";
      try { await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify({ title: a.titulo, body: a.texto, url, tienda: a.negocio })); n++; hechos.add(a.aviso); }
      catch (e) { if ([404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) await db.from("push_subs").delete().eq("endpoint", a.endpoint); }
    }
    if (hechos.size) await db.from("avisos").update({ enviado: new Date().toISOString() }).in("id", [...hechos]);
    return json({ enviados: n });
  }
  const { data: m } = await db.from("mensajes").select("*").eq("id", mensaje).maybeSingle();
  if (!m) return json({ error: "mensaje no encontrado" }, 404);
  const { data: subs, error } = await db.rpc("destinatarios_push", { p_mensaje: m.id });
  if (error) return json({ error: error.message }, 400);
  const payload = JSON.stringify({ title: m.titulo, body: m.texto, url: m.negocio === "kebab" ? "./kebab.html#inicio" : "./index.html#inicio", tienda: m.negocio });
  let ok = 0, caducadas = 0;
  for (const s of subs ?? []) {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); ok++; }
    catch (e) { if ((e as { statusCode?: number }).statusCode === 404 || (e as { statusCode?: number }).statusCode === 410) { await db.from("push_subs").delete().eq("endpoint", s.endpoint); caducadas++; } }
  }
  await db.from("mensajes").update({ enviados: ok }).eq("id", m.id);
  await db.from("auditoria").insert({ usuario: u.user.id, accion: "enviar_push", detalle: { mensaje: m.id, enviados: ok, caducadas } });
  return json({ enviados: ok, total: (subs ?? []).length });
});
