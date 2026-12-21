export default function Cargando() {
  return (
    <div className="card animate-pulse" role="status" aria-live="polite">
      <div className="mb-4 h-5 w-48 rounded bg-gray-200" />
      <div className="mb-2 h-4 w-full rounded bg-gray-100" /><div className="mb-2 h-4 w-11/12 rounded bg-gray-100" /><div className="h-4 w-10/12 rounded bg-gray-100" />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
