import { describe, it, expect } from "vitest";
import { validateSamAccountName, validateNetbiosName, validateUpn } from "./naming";

describe("naming format rules", () => {
  it("accepts a valid user sAMAccountName", () => {
    expect(validateSamAccountName("jblake", "user").ok).toBe(true);
  });

  it("rejects sAMAccountName over 20 characters", () => {
    expect(validateSamAccountName("a".repeat(21), "user").ok).toBe(false);
  });

  it("rejects invalid characters", () => {
    expect(validateSamAccountName("bad/name", "user").ok).toBe(false);
    expect(validateSamAccountName("bad*name", "user").ok).toBe(false);
  });

  it("requires computer accounts to end with $", () => {
    expect(validateSamAccountName("WS01", "computer").ok).toBe(false);
    expect(validateSamAccountName("WS01$", "computer").ok).toBe(true);
  });

  it("enforces NetBIOS <= 15 characters", () => {
    expect(validateNetbiosName("NVT-DC01").ok).toBe(true);
    expect(validateNetbiosName("A".repeat(16)).ok).toBe(false);
  });

  it("validates UPN shape", () => {
    expect(validateUpn("jblake@novatide.local").ok).toBe(true);
    expect(validateUpn("jblake").ok).toBe(false);
  });
});