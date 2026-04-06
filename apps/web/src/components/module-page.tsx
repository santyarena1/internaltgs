type Props = {
  title: string;
  description: string;
};

export function ModulePage({ title, description }: Props) {
  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-zinc-400 text-sm">{description}</p>
        </div>
        <button className="rounded-lg bg-red-600 hover:bg-red-500 transition px-3 py-2 text-sm font-medium">
          Crear nuevo
        </button>
      </header>

      <div className="card p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <input placeholder="Buscar..." className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm" />
          <input placeholder="Estado" className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm" />
          <input placeholder="Fecha desde" className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm" />
          <input placeholder="Fecha hasta" className="rounded-lg bg-zinc-950 border border-zinc-700 p-2 text-sm" />
        </div>
        <div className="mt-4 rounded-lg border border-zinc-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900 text-zinc-300">
              <tr>
                <th className="text-left p-2">ID</th>
                <th className="text-left p-2">Título</th>
                <th className="text-left p-2">Estado</th>
                <th className="text-left p-2">Prioridad</th>
                <th className="text-left p-2">Fecha</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-zinc-800">
                <td className="p-2">-</td>
                <td className="p-2">Sin datos iniciales cargados</td>
                <td className="p-2"><span className="badge border-zinc-700">Pendiente</span></td>
                <td className="p-2"><span className="badge border-red-600 text-red-300">Media</span></td>
                <td className="p-2">-</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
