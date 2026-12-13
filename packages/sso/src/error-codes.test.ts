import { describe, expect, it } from "vitest";
import {
  AUTH_ERROR_CODES,
  AUTHORIZE_ERROR_CODES,
  CALLBACK_ERROR_CODES,
  FLOW_READ_ERROR_CODES,
  getAuthErrorMessage,
  isAuthErrorCode,
  REFRESH_ERROR_CODES,
  SESSION_READ_ERROR_CODES,
  SIGN_OUT_ERROR_CODES,
} from "./error-codes";

describe("auth error codes", () => {
  it("accepts only the published codes and maps each one to user-facing copy", () => {
    expect(isAuthErrorCode("invalid_origin")).toBe(true);
    expect(isAuthErrorCode("not_a_code")).toBe(false);
    expect(isAuthErrorCode(1)).toBe(false);

    for (const code of AUTH_ERROR_CODES) {
      expect(getAuthErrorMessage(code).length).toBeGreaterThan(0);
    }
  });

  it("keeps each handler's codes inside the published set", () => {
    const published = new Set<string>(AUTH_ERROR_CODES);

    for (const codes of [
      AUTHORIZE_ERROR_CODES,
      CALLBACK_ERROR_CODES,
      REFRESH_ERROR_CODES,
      SIGN_OUT_ERROR_CODES,
      SESSION_READ_ERROR_CODES,
      FLOW_READ_ERROR_CODES,
    ]) {
      expect(codes.every((code) => published.has(code))).toBe(true);
    }

    expect(SIGN_OUT_ERROR_CODES).toEqual(AUTHORIZE_ERROR_CODES);
  });
});
