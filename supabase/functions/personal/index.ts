// Alta de trabajadores (solo el administrador). Crea el usuario con contraseña y su rol.
// POST /functions/v1/personal  { email, password, nombre, rol: 'cajero'|'admin' }  (con la sesión del administrador)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const URL_ = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const jwt = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  const { data: u } = await admin.auth.getUser(jwt);
  if (!u?.user) return json({ error: "inicia sesión" }, 401);
  const { data: yo } = await admin.from("staff").select("*").eq("user_id", u.user.id).eq("activo", true).maybeSingle();
  if (!yo || yo.rol !== "admin") return json({ error: "solo administrador" }, 403);
  const b = await req.json().catch(() => ({}));
  if (!b.email || !b.password || String(b.password).length < 8 || !b.nombre) return json({ error: "faltan datos (contraseña de 8 o más)" }, 400);
  const rol = b.rol === "admin" ? "admin" : "cajero";
  const { data: nuevo, error } = await admin.auth.admin.createUser({ email: b.email, password: b.password, email_confirm: true });
  if (error) return json({ error: error.message }, 400);
  const { error: e2 } = await admin.from("staff").insert({ user_id: nuevo.user.id, nombre: b.nombre, rol, negocio: b.negocio ?? "supermercado" });
  if (e2) return json({ error: e2.message }, 400);
  await admin.from("auditoria").insert({ usuario: u.user.id, accion: "alta_personal", detalle: { email: b.email, rol } });
  return json({ ok: true, user_id: nuevo.user.id });
});
