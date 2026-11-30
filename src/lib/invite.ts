export interface InviteMemberSummary {
  id: string;
  name: string;
  role?: "admin" | "member";
  room?: string;
  phone?: string;
  status?: "active" | "new" | "rejected" | "left";
  tone?: string;
}

export interface InvitePayload {
  id: string;
  name: string;
  manager: string;
  code: string;
  currency?: string | undefined;
  memberCount?: number | undefined;
  members?: InviteMemberSummary[] | undefined;
  timestamp?: number | undefined;
}

/**
 * Encodes mess invite data into a URL-safe base64 token.
 */
export function encodeInviteToken(payload: InvitePayload): string {
  try {
    const json = JSON.stringify(payload);
    if (typeof window !== "undefined") {
      const utf8 = encodeURIComponent(json).replace(/%([0-9A-F]{2})/g, (_, p1) =>
        String.fromCharCode(parseInt(p1, 16)),
      );
      return btoa(utf8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    return Buffer.from(json).toString("base64url");
  } catch {
    return "";
  }
}

/**
 * Decodes a URL-safe base64 token into mess invite data.
 */
export function decodeInviteToken(token: string): InvitePayload | null {
  if (!token) return null;
  try {
    let base64 = token.replace(/-/g, "+").replace(/_/g, "/");
    while (base64.length % 4) base64 += "=";
    let json = "";
    if (typeof window !== "undefined") {
      const binary = atob(base64);
      json = decodeURIComponent(
        Array.from(binary)
          .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
          .join(""),
      );
    } else {
      json = Buffer.from(base64, "base64").toString("utf-8");
    }
    const data = JSON.parse(json);
    if (data && (data.id || data.name)) {
      if (Array.isArray(data.members) && (!data.memberCount || data.memberCount <= 0)) {
        data.memberCount = data.members.filter(
          (m: { status?: string }) => m.status === "active",
        ).length;
      }
      return data as InvitePayload;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Generates a short shareable invite URL for a mess.
 * Format: /join?code=XXXXXX
 * The join page performs a server lookup to resolve mess details from the code.
 */
export function createMessInviteLink(params: {
  id?: string;
  name?: string;
  manager?: string;
  code: string;
  currency?: string | undefined;
  memberCount?: number | undefined;
  members?:
    | Array<{
        id: string;
        name: string;
        role?: "admin" | "member";
        room?: string;
        phone?: string;
        status?: "active" | "new" | "rejected" | "left";
        tone?: string;
      }>
    | undefined;
}): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  // Short link — just the 6-digit code. The join page looks up mess details.
  return `${origin}/join?code=${encodeURIComponent(params.code)}`;
}

/**
 * Parses invite parameters from any URL query string.
 * Returns null when only a bare ?code= is present (no id/name/token) —
 * the join page will perform a server lookup for those short links.
 */
export function parseInviteFromUrl(search: string): InvitePayload | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);

    // 1. Try the encoded base64 token (legacy full links)
    const token = params.get("t") || params.get("token") || params.get("d");
    if (token) {
      const decoded = decodeInviteToken(token);
      if (decoded) return decoded;
    }

    const id = params.get("id");
    const name = params.get("name");
    const manager = params.get("mgr") || params.get("manager");
    const code = params.get("code");
    const currency = params.get("cur") || params.get("currency") || "BDT (৳)";
    const mc = params.get("mc");
    const memberCount = mc ? Number(mc) : undefined;

    // 2. Full query params (legacy links with id + name + code)
    if (id && name) {
      return {
        id,
        name,
        manager: manager || "Admin",
        code: code || "",
        currency,
        memberCount:
          typeof memberCount === "number" && !isNaN(memberCount) ? memberCount : undefined,
        timestamp: Date.now(),
      };
    }

    // 3. Short link (/join?code=XXXXXX) — return null so join page does a lookup
    // The mount effect in JoinMessPage handles ?code= via handleLookupCode()
    return null;
  } catch {
    return null;
  }
}

export function getInviteCodeFromSearch(search: string): string | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const code = params.get("code") ?? parseInviteFromUrl(search)?.code;
  const clean = code?.trim();
  return clean && /^\d{6}$/.test(clean) ? clean : null;
}
