"use client";
import { useRouter } from "next/navigation";
import { crearClienteNavegador } from "@/lib/supabase/client";
export default function SalirBoton() {
  const router = useRouter();
  return (
    <button className="text-gray-600 underline" onClick={async () => { await crearClienteNavegador().auth.signOut(); router.replace("/login"); router.refresh(); }}>
      Salir
    </button>
  );
}
