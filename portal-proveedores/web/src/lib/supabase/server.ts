import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { CookieOptions } from "@supabase/ssr";

type CookieAGuardar = { name: string; value: string; options: CookieOptions };

export async function crearClienteServidor() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list: CookieAGuardar[]) => { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* en Server Components no se puede escribir */ } },
    },
  });
}
