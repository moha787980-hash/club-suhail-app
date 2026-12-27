// Alta de trabajadores (solo el administrador). Crea el usuario con contraseña, su rol y su tienda.
// POST /functions/v1/personal  { email, password, nombre, rol: 'cajero'|'admin', negocio: 'supermercado'|'kebab' }  (con la sesión del administrador)
import { createClient } from "npm:@supabase/supabase-js@2";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const mal = (error: string, s = 400) => json({ error }, s);
  try {
    const { data: u } = await db.auth.getUser((req.headers.get("authorization") ?? "").replace("Bearer ", ""));
    if (!u?.user) return mal("inicia sesión", 401);
    const { data: yo } = await db.from("staff").select("rol,activo").eq("user_id", u.user.id).maybeSingle();
    if (!yo?.activo || yo.rol !== "admin") return mal("solo administrador", 403);
    const b = await req.json().catch(() => ({})), nombre = String(b.nombre ?? "").trim(), email = String(b.email ?? "").trim().toLowerCase(), password = String(b.password ?? "");
    if (!nombre) return mal("Escribe su nombre");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return mal("Ese correo no está bien escrito");
    if (password.length < 8) return mal("La contraseña tiene que tener 8 letras o números, o más");
    const rol = b.rol === "admin" ? "admin" : "cajero", negocio = b.negocio === "kebab" ? "kebab" : "supermercado";
    const { data: n, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) {   // Supabase contesta en inglés
      if (/already|exists/i.test(error.message)) return mal("Ese correo ya está en uso. Si ya trabajaba aquí, está en la lista de arriba. Si no, usa otro correo");
      if (/password/i.test(error.message)) return mal("Esa contraseña es demasiado fácil. Pon otra más larga");
      throw error;
    }
    const { error: e2 } = await db.from("staff").insert({ user_id: n.user.id, nombre, rol, negocio });
    if (e2) { await db.auth.admin.deleteUser(n.user.id); throw e2; }   // si se quedara a medias, ese correo ya no se podría volver a usar
    await db.from("auditoria").insert({ usuario: u.user.id, accion: "alta_personal", detalle: { nombre, rol, negocio } });
    return json({ ok: true, user_id: n.user.id });
  } catch (e) { console.error("personal", e); return mal("No se ha podido crear. Prueba en un minuto", 500); }
});
