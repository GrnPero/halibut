import { describe, expect, test, vi } from "vitest";

import { LarajobsNotLinkedError } from "@/features/ingestion/server/larajobs/errors";
import {
  connectLarajobs,
  toolPayload,
} from "@/features/ingestion/server/larajobs/larajobs-client";
import type { LarajobsOAuthService } from "@/features/ingestion/server/larajobs/larajobs-oauth.service";

describe("connectLarajobs", () => {
  test("refuses a user who hasn't linked Larajobs, before any request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const oauth = {
      isLinked: async () => false,
    } as unknown as LarajobsOAuthService;

    await expect(
      connectLarajobs(oauth, "https://mcp.example.test/mcp"),
    ).rejects.toBeInstanceOf(LarajobsNotLinkedError);
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockRestore();
  });
});

describe("toolPayload", () => {
  test("returns structured content when there is some", () => {
    expect(
      toolPayload({ content: [], structuredContent: { jobs: [] } }),
    ).toEqual({ jobs: [] });
  });

  test("parses JSON text content", () => {
    expect(
      toolPayload({ content: [{ type: "text", text: '{"jobs":[]}' }] }),
    ).toEqual({ jobs: [] });
  });

  test("throws the tool's error text", () => {
    expect(() =>
      toolPayload({
        isError: true,
        content: [{ type: "text", text: "Unsupported argument." }],
      }),
    ).toThrow("Unsupported argument.");
  });

  test("throws when there is nothing to read", () => {
    expect(() => toolPayload({ content: [] })).toThrow();
  });
});
