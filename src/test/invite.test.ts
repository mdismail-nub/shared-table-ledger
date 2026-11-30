import { describe, it, expect } from "vitest";
import {
  encodeInviteToken,
  decodeInviteToken,
  createMessInviteLink,
  parseInviteFromUrl,
  getInviteCodeFromSearch,
} from "@/lib/invite";

describe("Mess Invitation Link and Token System", () => {
  it("encodes and decodes invite payload with UTF-8 support", () => {
    const payload = {
      id: "mess_test_987",
      name: "শাপলা মেস (Shapla Mess)",
      manager: "করিম রহিম",
      code: "582910",
      currency: "BDT (৳)",
      timestamp: 1741362849000,
    };

    const token = encodeInviteToken(payload);
    expect(token).toBeTruthy();
    expect(token.length).toBeGreaterThan(20);

    const decoded = decodeInviteToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded?.id).toBe("mess_test_987");
    expect(decoded?.name).toBe("শাপলা মেস (Shapla Mess)");
    expect(decoded?.manager).toBe("করিম রহিম");
    expect(decoded?.code).toBe("582910");
  });

  it("generates a short invitation URL with only the 6-digit code", () => {
    const link = createMessInviteLink({
      id: "mess_central_1",
      name: "Bashundhara Flat 4B",
      manager: "Tanvir Hasan",
      code: "839201",
      currency: "BDT (৳)",
    });

    expect(link).toContain("/join?");
    expect(link).toContain("code=839201");
    // Short link must NOT contain the messy legacy params
    expect(link).not.toContain("join=1");
    expect(link).not.toContain("id=mess_central_1");
    // The full URL must be short (under 100 chars in test env)
    expect(link.length).toBeLessThan(100);
  });

  it("parses invite parameters from query string with fallback to plain query params", () => {
    // 1. From token query (legacy full links still parse correctly)
    const token = encodeInviteToken({
      id: "mess_abc_1",
      name: "Sunrise Mess",
      manager: "Karim",
      code: "112233",
    });
    const parsed1 = parseInviteFromUrl(`?join=1&t=${token}`);
    expect(parsed1).not.toBeNull();
    expect(parsed1?.name).toBe("Sunrise Mess");
    expect(parsed1?.code).toBe("112233");

    // 2. Short link (/join?code=XXXXXX) returns null — join page will do a lookup
    const shortLinkSearch = "?code=998877";
    const parsedShort = parseInviteFromUrl(shortLinkSearch);
    expect(parsedShort).toBeNull(); // by design — triggers server lookup

    // 3. Short link still contains only the code
    const shortLink = createMessInviteLink({
      id: "mess_xyz",
      name: "Green House",
      manager: "Rafiq",
      code: "998877",
      memberCount: 3,
      members: [
        { id: "m1", name: "Rafiq", role: "admin", status: "active" },
        { id: "m2", name: "Joy", role: "member", status: "active" },
        { id: "m3", name: "Kashif", role: "member", status: "active" },
      ],
    });
    expect(shortLink).toContain("code=998877");
    expect(shortLink).not.toContain("mc=3"); // member count NOT in short link
    expect(shortLink.length).toBeLessThan(100);
  });

  it("extracts the same validated code from short and legacy links", () => {
    expect(getInviteCodeFromSearch("?code=998877")).toBe("998877");

    const token = encodeInviteToken({
      id: "mess_legacy",
      name: "Legacy Mess",
      manager: "Admin",
      code: "112233",
    });
    expect(getInviteCodeFromSearch(`?join=1&t=${token}`)).toBe("112233");
    expect(getInviteCodeFromSearch("?code=12a456")).toBeNull();
    expect(getInviteCodeFromSearch("?code=12345")).toBeNull();
  });
});
