import { redirect } from "next/navigation";
import { Sidebar } from "@/components/shell";
import { getCurrentUser } from "@/lib/auth";
import { logoutAction } from "./actions";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <main className="min-h-screen flex">
      <Sidebar />
      <section className="flex-1 min-w-0 overflow-y-auto p-6 space-y-6">
        <header className="card p-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold">Dashboard principal</h1>
            <p className="text-sm text-zinc-400">
              Bienvenido, {user.firstName} {user.lastName}
            </p>
          </div>
          <form action={logoutAction}>
            <button className="rounded-lg border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800">
              Cerrar sesión
            </button>
          </form>
        </header>

        <div className="grid md:grid-cols-3 gap-4">
          {[
            "Solicitudes pendientes",
            "Presupuestos sin enviar al cliente",
            "Solicitudes de compra pendientes",
            "Solicitudes de factura pendientes",
            "Envíos pendientes",
            "Pagos recurrentes del mes pendientes",
          ].map((item) => (
            <article key={item} className="card p-4">
              <p className="text-sm text-zinc-400">{item}</p>
              <p className="text-2xl font-bold mt-2">0</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
