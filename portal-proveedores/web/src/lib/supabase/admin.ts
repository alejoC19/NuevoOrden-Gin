import { createClient } from "@supabase/supabase-js";
// Solo servidor (route handlers). La service_role vive en las variables de entorno de Vercel; nunca en el navegador ni en gestion_cc.
export function crearClienteAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en el servidor");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false } });
}
