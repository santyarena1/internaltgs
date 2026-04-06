"use server";

import { redirect } from "next/navigation";
import { createSession, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function loginAction(
  _prevState: { error?: string },
  formData: FormData,
) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  let user;
  try {
    user = await prisma.user.findUnique({
      where: { email },
      include: { role: true },
    });
  } catch {
    return {
      error:
        "No se pudo conectar a la base de datos. Verificá PostgreSQL en localhost:5432 y reintentá.",
    };
  }

  if (!user || user.status !== "ACTIVE") {
    return { error: "Usuario no encontrado o inactivo." };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return { error: "Credenciales inválidas." };
  }

  await createSession({ userId: user.id, roleKey: user.role.key });
  await prisma.auditLog.create({
    data: {
      userId: user.id,
      module: "auth",
      action: "login",
      entity: "user",
      entityId: user.id,
    },
  });

  redirect("/");
}
