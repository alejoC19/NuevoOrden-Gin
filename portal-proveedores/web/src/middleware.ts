import { createServerClient } from "@supabase/ssr";
import type { CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Sin sesión → /login. Sin registro público.
export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const enLogin = req.nextUrl.pathname.startsWith("/login");
  if (req.nextUrl.pathname === "/api/inbound-email") return res; // webhook: se autentica con INBOUND_EMAIL_SECRET
  if (req.nextUrl.pathname.startsWith("/api/cron/")) return res; // los crons se autentican con CRON_SECRET en la propia ruta
  if (req.nextUrl.pathname.startsWith("/auth/confirm")) return res; // links de los mails: todavía no hay sesión
  if (!user && !enLogin) return NextResponse.redirect(new URL("/login", req.url));
  if (user && enLogin) return NextResponse.redirect(new URL("/facturas", req.url));
  return res;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
