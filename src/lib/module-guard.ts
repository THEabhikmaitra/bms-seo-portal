import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { getServerSession, requireAuth, type SessionUser } from "@/lib/auth";
import type { EmployeePermissions } from "@/lib/rbac";
import { getSetupState } from "@/lib/setup-state";

export type ModulePermissionKey = keyof Pick<
  EmployeePermissions,
  | "canViewManage"
  | "canViewBacklinks"
  | "canViewContent"
  | "canViewOutreach"
  | "canViewAgent"
  | "canViewExchange"
  | "canViewMarket"
  | "canViewAccount"
>;

export async function requireModuleSession(
  modulePerm?: ModulePermissionKey
): Promise<SessionUser> {
  const setup = await getSetupState();
  if (!setup.setupCompleted) {
    redirect("/setup");
  }

  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }

  if (modulePerm && user.role !== "admin") {
    const allowed = user.permissions
      ? Boolean(user.permissions[modulePerm])
      : modulePerm === "canViewAccount";
    if (!allowed) {
      redirect("/");
    }
  }

  return user;
}

export async function requireModuleApi(
  modulePerm: ModulePermissionKey
): Promise<{ user: SessionUser; error: null } | { user: null; error: NextResponse }> {
  const auth = await requireAuth();
  if (auth.error) return auth;

  if (auth.user.role !== "admin") {
    const allowed = auth.user.permissions
      ? Boolean(auth.user.permissions[modulePerm])
      : modulePerm === "canViewAccount";
    if (!allowed) {
      return {
        user: null,
        error: NextResponse.json(
          { error: "Forbidden: module access disabled for your permission group." },
          { status: 403 }
        ),
      };
    }
  }

  return auth;
}
