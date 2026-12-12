export type CompanyAccess = {
  id: string;
  name: string;
  role: "owner" | "editor" | "approver" | "viewer";
};
export const milqaAcr = "urn:kagimo:acr:webauthn-uv";
const roles = new Set(["owner", "editor", "approver", "viewer"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Only the dedicated, versioned milqa claim is an authority. Standard Signal
// organizations/platform_role and email matching never confer company access.
export function verifiedMilqaAccess(
  value: unknown,
  clientId: string,
  authTime: number,
): CompanyAccess[] {
  const c = value as Record<string, any> | undefined;
  const a = c?.assurance;
  if (
    !c ||
    c.version !== 1 ||
    c.client_id !== clientId ||
    !a ||
    a.acr !== milqaAcr ||
    !Array.isArray(a.amr) ||
    !a.amr.includes("webauthn") ||
    !a.amr.includes("user_verification") ||
    !Number.isSafeInteger(authTime) ||
    a.auth_time !== authTime ||
    authTime > Date.now() / 1000 + 30 ||
    authTime <= Date.now() / 1000 - 3600 ||
    !Array.isArray(c.organizations) ||
    c.organizations.length < 1 ||
    c.organizations.length > 100
  ) {
    throw Error("会社の利用権と多要素認証を確認できません。");
  }
  const ids = new Set<string>();
  return c.organizations.map((o: unknown) => {
    const org = o as Record<string, unknown> | undefined;
    if (
      !org ||
      typeof org.id !== "string" ||
      !uuid.test(org.id) ||
      ids.has(org.id.toLowerCase()) ||
      typeof org.name !== "string" ||
      !org.name.trim() ||
      org.name.length > 200 ||
      typeof org.role !== "string" ||
      !roles.has(org.role)
    ) {
      throw Error("会社の利用権を確認できません。");
    }
    ids.add(org.id.toLowerCase());
    return {
      id: org.id,
      name: org.name,
      role: org.role as CompanyAccess["role"],
    };
  });
}
