"use client";

import { useActionState } from "react";
import { loginAction } from "./actions";

const initialState: { error?: string } = {};

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);

  return (
    <form action={formAction} className="space-y-3">
      <input
        name="email"
        type="email"
        required
        placeholder="Email"
        className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2"
      />
      <input
        name="password"
        type="password"
        required
        placeholder="Contraseña"
        className="w-full rounded-lg bg-zinc-950 border border-zinc-700 p-2"
      />
      {state?.error ? (
        <p className="text-sm rounded-md border border-red-700/70 bg-red-950/40 text-red-200 px-3 py-2">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-lg bg-red-600 hover:bg-red-500 transition p-2 font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {isPending ? "Ingresando..." : "Ingresar"}
      </button>
    </form>
  );
}
