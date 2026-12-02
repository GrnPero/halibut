import { beforeEach, describe, expect, test, vi } from "vitest";

import { LOGIN_PATH } from "@/features/auth/redirect";
import { auth } from "@/server/auth";
import { verifySession } from "@/server/session";

// Next's redirect() throws to stop rendering; the fake does the same.
const REDIRECTED = new Error("redirected");

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw REDIRECTED;
  }),
}));

vi.mock("@/server/auth", () => ({ auth: { api: { getSession: vi.fn() } } }));

const { redirect } = await import("next/navigation");

const getSession = vi.mocked(auth.api.getSession);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("verifySession", () => {
  test("redirects to the login page without a session", async () => {
    getSession.mockResolvedValue(null);

    await expect(verifySession()).rejects.toBe(REDIRECTED);
    expect(redirect).toHaveBeenCalledWith(LOGIN_PATH);
  });

  test("returns the signed-in user's ID", async () => {
    getSession.mockResolvedValue({
      user: { id: "user-1" },
      session: {},
    } as Awaited<ReturnType<typeof auth.api.getSession>>);

    await expect(verifySession()).resolves.toEqual({ userId: "user-1" });
    expect(redirect).not.toHaveBeenCalled();
  });
});
