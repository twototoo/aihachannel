import { describe, it, expect } from "vitest";
import { plugin } from "../src/index.js";

describe("aihachannel plugin", () => {
  it("should export a valid plugin", () => {
    expect(plugin).toBeDefined();
    expect(plugin.id).toBe("aiha");
    expect(plugin.meta).toBeDefined();
    expect(plugin.config).toBeDefined();
    expect(plugin.capabilities).toBeDefined();
  });

  it("should list accounts correctly", () => {
    const cfg = {
      channels: {
        aiha: {
          accounts: {
            main: {
              token: "test-token",
              endpoint: "http://localhost",
            },
            secondary: {
              token: "test-token-2",
              endpoint: "http://example.com",
            },
          },
        },
      },
    };

    const accounts = plugin.config.listAccountIds(cfg as any);
    expect(accounts).toEqual(["main", "secondary"]);
  });

  it("should resolve account correctly", () => {
    const cfg = {
      channels: {
        aiha: {
          accounts: {
            main: {
              token: "test-token",
              endpoint: "http://localhost",
              enabled: true,
            },
          },
        },
      },
    };

    const account = plugin.config.resolveAccount(cfg as any, "main");
    expect(account).toBeDefined();
    expect(account?.token).toBe("test-token");
    expect(account?.endpoint).toBe("http://localhost");
    expect(account?.enabled).toBe(true);
  });

  it("should return null for non-existent account", () => {
    const cfg = {
      channels: {
        aiha: {
          accounts: {
            main: {
              token: "test-token",
              endpoint: "http://localhost",
            },
          },
        },
      },
    };

    const account = plugin.config.resolveAccount(cfg as any, "nonexistent");
    expect(account).toBeNull();
  });
});
