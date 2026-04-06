import { User } from "@prisma/client";

type CurrentUser = User & {
  role: {
    key: string;
    permissions: { permission: { key: string } }[];
  };
  customPermissions: { allowed: boolean; permission: { key: string } }[];
};

export function getUserPermissionKeys(user: CurrentUser) {
  const rolePermissions = user.role.permissions.map((p) => p.permission.key);
  const custom = user.customPermissions.reduce<Record<string, boolean>>((acc, item) => {
    acc[item.permission.key] = item.allowed;
    return acc;
  }, {});

  return rolePermissions.filter((key) => custom[key] !== false).concat(
    Object.entries(custom)
      .filter(([, allowed]) => allowed)
      .map(([key]) => key),
  );
}

export function can(user: CurrentUser, permissionKey: string) {
  if (user.role.key === "admin") return true;
  return getUserPermissionKeys(user).includes(permissionKey);
}
