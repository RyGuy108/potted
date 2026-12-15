import { describe, expect, it } from "vitest";
import { supportEmail } from "../src/lib/support";

describe("supportEmail", () => {
  it("is off when unset or blank", () => {
    expect(supportEmail({})).toBeNull();
    expect(supportEmail({ POTTED_SUPPORT_EMAIL: "  " })).toBeNull();
  });
  it("returns a trimmed address", () => {
    expect(supportEmail({ POTTED_SUPPORT_EMAIL: " help@example.com " })).toBe("help@example.com");
  });
  it("ignores values that are not a plain address", () => {
    expect(supportEmail({ POTTED_SUPPORT_EMAIL: "Potted <help@example.com>" })).toBeNull();
    expect(supportEmail({ POTTED_SUPPORT_EMAIL: "help@example" })).toBeNull();
    expect(supportEmail({ POTTED_SUPPORT_EMAIL: "not an email" })).toBeNull();
  });
});
