// Halibut: LarajobsOAuthService against the test database. The SDK's OAuth
// flow is not run end to end here (it needs Larajobs); these tests cover what
// the service stores, that each user's tokens stay their own, and the state
// check on the callback.

import type { User } from "@generated/prisma/client";
import type { OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LarajobsStateMismatchError } from "@/features/ingestion/server/larajobs/errors";
import { LarajobsOAuthService } from "@/features/ingestion/server/larajobs/larajobs-oauth.service";
import { config } from "@/server/config";
import { scopeToUser } from "@/server/db/scope/scoped-client";
import { createTestUser, testPrisma } from "@tests/helpers/db";

// Test-only keys; the app uses BETTER_AUTH_SECRET.
const KEY = "test-only-key-0123456789abcdef0123456789";
const OTHER_KEY = "another-test-key-0123456789abcdef01234567";

// Made-up endpoints and credentials; nothing here is real.
const ISSUER = "https://auth.example.test/";
const SERVER_URL = "https://mcp.example.test/mcp";

const CLIENT_INFO = {
  client_id: "client-123",
  redirect_uris: [config.larajobs.callbackUrl],
  issuer: ISSUER,
};

/**
 * Made-up tokens, distinct per label so two users' tokens can't be confused.
 *
 * @param label - Marks whose tokens these are.
 * @returns A token response.
 */
function tokensFor(label: string): OAuthTokens {
  return {
    access_token: `access-${label}`,
    refresh_token: `refresh-${label}`,
    token_type: "Bearer",
    expires_in: 3600,
    issuer: ISSUER,
  };
}

const TOKENS = tokensFor("a");

// Any network call fails the test that triggers it.
const fetchFn = vi.fn(async () => {
  throw new Error("No network in tests");
});

function serviceFor(owner: User, key = KEY) {
  return new LarajobsOAuthService(scopeToUser(testPrisma, owner.id), {
    key,
    serverUrl: SERVER_URL,
    redirectUrl: config.larajobs.callbackUrl,
    scope: config.larajobs.scope,
    fetchFn,
  });
}

function connectionOf(owner: User) {
  return testPrisma.sourceConnection.findFirst({
    where: { userId: owner.id, source: "larajobs" },
  });
}

let user: User;

beforeEach(async () => {
  user = await createTestUser();
  fetchFn.mockClear();
});

describe("LarajobsOAuthService storage", () => {
  it("has nothing before the user links", async () => {
    const service = serviceFor(user);

    expect(await service.clientInformation()).toBeUndefined();
    expect(await service.tokens()).toBeUndefined();
    expect(await service.isLinked()).toBe(false);
  });

  it("round-trips the client registration, issuer included", async () => {
    await serviceFor(user).saveClientInformation(CLIENT_INFO);

    expect(await serviceFor(user).clientInformation()).toEqual(CLIENT_INFO);
  });

  it("round-trips the PKCE code verifier", async () => {
    await serviceFor(user).saveCodeVerifier("verifier-1");

    expect(await serviceFor(user).codeVerifier()).toBe("verifier-1");
  });

  it("throws when no code verifier was saved", async () => {
    await expect(serviceFor(user).codeVerifier()).rejects.toThrow();
  });

  it("stores a fresh state on every authorization", async () => {
    const service = serviceFor(user);

    const first = await service.state();
    const second = await service.state();

    expect(first).not.toBe(second);
    expect((await connectionOf(user))?.oauthState).toBe(second);
  });

  it("stores tokens encrypted and reads them back", async () => {
    await serviceFor(user).saveTokens(TOKENS);

    const row = await connectionOf(user);

    expect(row?.tokensEncrypted).toBeTruthy();
    expect(row?.tokensEncrypted).not.toContain(TOKENS.access_token);
    expect(row?.tokensEncrypted).not.toContain(TOKENS.refresh_token);
    expect(await serviceFor(user).tokens()).toEqual(TOKENS);
    expect(await serviceFor(user).isLinked()).toBe(true);
  });

  it("reads tokens encrypted with another secret as not linked", async () => {
    await serviceFor(user, OTHER_KEY).saveTokens(TOKENS);

    expect(await serviceFor(user).tokens()).toBeUndefined();
    expect(await serviceFor(user).isLinked()).toBe(false);
  });

  it("keeps one row per user however many times it saves", async () => {
    const service = serviceFor(user);

    await service.saveClientInformation(CLIENT_INFO);
    await service.saveCodeVerifier("verifier-1");
    await service.saveTokens(TOKENS);

    expect(
      await testPrisma.sourceConnection.count({ where: { userId: user.id } }),
    ).toBe(1);
  });

  it("forgets only the tokens when they are invalidated", async () => {
    const service = serviceFor(user);

    await service.saveClientInformation(CLIENT_INFO);
    await service.saveTokens(TOKENS);
    await service.invalidateCredentials("tokens");

    expect(await service.tokens()).toBeUndefined();
    expect(await service.clientInformation()).toEqual(CLIENT_INFO);
  });

  it("forgets everything when all credentials are invalidated", async () => {
    const service = serviceFor(user);

    await service.saveClientInformation(CLIENT_INFO);
    await service.saveCodeVerifier("verifier-1");
    await service.saveTokens(TOKENS);
    await service.invalidateCredentials("all");

    expect(await service.clientInformation()).toBeUndefined();
    expect(await service.tokens()).toBeUndefined();
    await expect(service.codeVerifier()).rejects.toThrow();
  });
});

describe("LarajobsOAuthService keeps each user's link their own", () => {
  let other: User;

  beforeEach(async () => {
    other = await createTestUser();
  });

  it("doesn't let another user read the connection", async () => {
    await serviceFor(user).saveClientInformation(CLIENT_INFO);
    await serviceFor(user).saveTokens(TOKENS);

    expect(await serviceFor(other).clientInformation()).toBeUndefined();
    expect(await serviceFor(other).tokens()).toBeUndefined();
    expect(await serviceFor(other).isLinked()).toBe(false);
  });

  it("gives each user only their own tokens when both link", async () => {
    const otherTokens = tokensFor("b");

    await serviceFor(user).saveTokens(TOKENS);
    await serviceFor(other).saveTokens(otherTokens);

    expect(await serviceFor(user).tokens()).toEqual(TOKENS);
    expect(await serviceFor(other).tokens()).toEqual(otherTokens);
    expect(
      await testPrisma.sourceConnection.count({
        where: { userId: { in: [user.id, other.id] } },
      }),
    ).toBe(2);
  });

  it("doesn't let another user's invalidation clear this user's tokens", async () => {
    await serviceFor(user).saveTokens(TOKENS);
    await serviceFor(other).saveTokens(tokensFor("b"));
    await serviceFor(other).invalidateCredentials("all");

    expect(await serviceFor(user).tokens()).toEqual(TOKENS);
  });

  it("doesn't accept one user's state on another user's callback", async () => {
    await serviceFor(user).saveClientInformation(CLIENT_INFO);

    const state = await serviceFor(user).state();

    await serviceFor(other).saveClientInformation(CLIENT_INFO);
    await serviceFor(other).state();

    await expect(
      serviceFor(other).completeLink({ state, code: "code-1" }),
    ).rejects.toBeInstanceOf(LarajobsStateMismatchError);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("LarajobsOAuthService.completeLink", () => {
  it("rejects a state that doesn't match, before any request", async () => {
    const service = serviceFor(user);

    await service.saveClientInformation(CLIENT_INFO);
    await service.state();

    await expect(
      service.completeLink({ state: "forged", code: "code-1" }),
    ).rejects.toBeInstanceOf(LarajobsStateMismatchError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("rejects any state when no link was started", async () => {
    await expect(
      serviceFor(user).completeLink({ state: "anything", code: "code-1" }),
    ).rejects.toBeInstanceOf(LarajobsStateMismatchError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("accepts a state only once", async () => {
    const service = serviceFor(user);

    await service.saveClientInformation(CLIENT_INFO);

    const state = await service.state();

    await expect(
      service.completeLink({ state: "forged", code: "code-1" }),
    ).rejects.toBeInstanceOf(LarajobsStateMismatchError);
    await expect(
      service.completeLink({ state, code: "code-1" }),
    ).rejects.toBeInstanceOf(LarajobsStateMismatchError);
  });

  it("goes on to the token exchange when the state matches", async () => {
    const service = serviceFor(user);

    await service.saveClientInformation(CLIENT_INFO);
    await service.saveCodeVerifier("verifier-1");

    const state = await service.state();

    // Past the state check, the SDK's discovery hits the (fake) network.
    await expect(
      service.completeLink({ state, code: "code-1" }),
    ).rejects.not.toBeInstanceOf(LarajobsStateMismatchError);
    expect(fetchFn).toHaveBeenCalled();
    expect((await connectionOf(user))?.oauthState).toBeNull();
  });
});
