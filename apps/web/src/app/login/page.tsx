import { APP_NAME } from "@/lib/constants";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="min-h-screen grid place-items-center p-6">
      <section className="card w-full max-w-md p-6 space-y-4">
        <h1 className="text-2xl font-bold">{APP_NAME}</h1>
        <p className="text-sm text-zinc-400">Iniciá sesión para entrar al ERP interno.</p>
        <LoginForm />
      </section>
    </main>
  );
}
