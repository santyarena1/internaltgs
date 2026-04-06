import Link from "next/link";
import { MODULES } from "@/lib/constants";

export function Sidebar() {
  return (
    <aside className="sticky top-0 z-30 flex h-screen w-72 shrink-0 flex-col overflow-y-auto border-r border-zinc-800 bg-zinc-950 p-4">
      <h2 className="mb-4 shrink-0 font-semibold text-red-400">The Gamer Shop</h2>
      <nav className="flex flex-col gap-0.5">
        {MODULES.map((module) => (
          <Link
            key={module.key}
            href={module.path}
            className="block rounded-lg px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-900"
          >
            {module.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
