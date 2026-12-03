import { crearClienteServidor } from "@/lib/supabase/server";
import CambiarPassword from "./CambiarPassword";

export default async function Datos() {
  const supabase = await crearClienteServidor();
  const { data: p } = await supabase.from("proveedores").select("razon_social, cuit, email").maybeSingle();
  return (
    <div className="card max-w-lg">
      <h1 className="mb-2 text-lg font-semibold">Mis datos</h1>
      <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-sm">
        <dt className="text-gray-500">Razón social</dt><dd>{p?.razon_social}</dd>
        <dt className="text-gray-500">CUIT</dt><dd>{p?.cuit}</dd>
        <dt className="text-gray-500">Email</dt><dd>{p?.email}</dd>
      </dl>
      <p className="mt-2 text-xs text-gray-500">Si algún dato es incorrecto, escribile a Compras.</p>
      <CambiarPassword />
    </div>
  );
}
