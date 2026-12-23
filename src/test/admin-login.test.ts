import { describe, expect, it } from "vitest";
import { adminLoginSchema, passwordStrength, toAdminEmail } from "@/lib/admin-login";

describe("admin login reset", () => {
  it("lets the owner choose any password, even admin/admin", () => {
    expect(adminLoginSchema.safeParse({ username: "admin", password: "admin" }).success).toBe(true);
  });
  it("rates admin/admin as weak", () => {
    expect(passwordStrength("admin", "admin").level).toBe("weak");
  });
  it("rates a long mixed password as strong", () => {
    expect(passwordStrength("Kiln7-orbit-Mango", "studio").level).toBe("strong");
  });
  it("rejects an empty password", () => {
    expect(adminLoginSchema.safeParse({ username: "admin", password: "" }).success).toBe(false);
  });
  it("maps a bare login ID to the shop domain", () => {
    expect(toAdminEmail("Admin")).toBe("admin@layerandloop.in");
  });

  it("claims, verifies, and resets local admin credentials using scrypt hashes and signed tokens", async () => {
    const mod = await import("@/lib/admin-auth.server");
    const claimed = mod.claimInitialLocalAdmin("studioadmin", "Kiln7-Orbit");
    expect(claimed.username).toBe("studioadmin");
    expect(mod.verifyAdminSessionToken(claimed.token)?.username).toBe("studioadmin");

    expect(() => mod.claimInitialLocalAdmin("other", "secret")).toThrow();
    expect(() => mod.verifyLocalAdminLogin("studioadmin", "wrong")).toThrow();

    const ok = mod.verifyLocalAdminLogin("studioadmin", "Kiln7-Orbit");
    expect(ok.username).toBe("studioadmin");

    mod.setLocalAdminCredentials("studio2", "NewLoop99");
    expect(() => mod.verifyLocalAdminLogin("studioadmin", "Kiln7-Orbit")).toThrow();
    expect(mod.verifyLocalAdminLogin("studio2", "NewLoop99").username).toBe("studio2");
  });

  it("recognizes bootstrapped owner emails case-insensitively", async () => {
    const { isOwnerEmail } = await import("@/lib/firebase.server");
    expect(isOwnerEmail("rjdurg9@gmail.com")).toBe(true);
    expect(isOwnerEmail("  SWAPNILRATHORESWAPNIL@gmail.com ")).toBe(true);
    expect(isOwnerEmail("random@example.com")).toBe(false);
  });
});
