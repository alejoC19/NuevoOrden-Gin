// Crea los usuarios de Auth de desarrollo y el admin de back office.
// Correr UNA vez, en tu PC:  SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-usuarios.mjs
// La service_role NUNCA va en Vercel, en gestion_cc ni en el repo.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://dpmwiuumpqiuhhfjrkol.supabase.co";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) { console.error("Falta SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const pass = process.env.SEED_PASSWORD ?? "Cambiar-123456";

const provs = [
  ["prov1@example.com", "00000000-0000-0000-0000-0000000000a1"],
  ["prov2@example.com", "00000000-0000-0000-0000-0000000000a2"],
  ["prov3@example.com", "00000000-0000-0000-0000-0000000000a3"],
];
for (const [email, proveedor_id] of provs) {
  const { data, error } = await sb.auth.admin.createUser({ email, password: pass, email_confirm: true });
  if (error) { console.log(email, "->", error.message); continue; }
  await sb.from("usuarios_proveedor").insert({ auth_user_id: data.user.id, proveedor_id });
  console.log("proveedor creado:", email);
}
const adminEmail = process.env.ADMIN_EMAIL;
if (adminEmail) {
  const { error } = await sb.auth.admin.createUser({ email: adminEmail, password: pass, email_confirm: true, app_metadata: { rol: "admin" } });
  console.log("admin", adminEmail, "->", error ? error.message : "creado");
}
console.log("Contraseña inicial:", pass, "(cambiala)");
