import "server-only";

import { randomBytes, timingSafeEqual } from "node:crypto";

import type { SecretConfig } from "@better-auth/core";
import { Prisma } from "@generated/prisma/client";
import {
  auth,
  type OAuthClientProvider,
} from "@modelcontextprotocol/sdk/client/auth.js";
import {
  OAuthClientInformationFullSchema,
  OAuthClientInformationSchema,
  type OAuthClientInformationMixed,
  type OAuthClientMetadata,
  type OAuthTokens,
  OAuthTokensSchema,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import type { FetchLike } from "@modelcontextprotocol/sdk/shared/transport.js";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";

import { LarajobsStateMismatchError } from "@/features/ingestion/server/larajobs/errors";
import type { SourceKind } from "@/lib/enums";
import { messages } from "@/lib/messages";
import type { ScopedDb } from "@/server/db/scope/scoped-db";

const SOURCE: SourceKind = "larajobs";

// 32 random bytes, as base64url: unguessable, and safe in a query string.
const STATE_BYTES = 32;

/** What the service needs besides the database. */
export type LarajobsOAuthOptions = {
  // Encrypts the stored tokens: Better Auth's secret in the app.
  key: string | SecretConfig;
  // Larajobs' MCP server URL; the SDK discovers the OAuth server from it.
  serverUrl: string;
  // Where Larajobs sends the user back: the callback Route Handler.
  redirectUrl: string;
  // Requested only if the server doesn't advertise its scopes.
  scope: string;
  // Replaces global fetch for the SDK's requests; tests pass a fake.
  fetchFn?: FetchLike;
};

/** The columns this service writes; `undefined` leaves a column as it is. */
type ConnectionFields = {
  clientInformation?: Prisma.InputJsonValue | typeof Prisma.DbNull;
  tokensEncrypted?: string | null;
  codeVerifier?: string | null;
  oauthState?: string | null;
};

/**
 * Links the user's Larajobs account through OAuth and keeps the result in
 * their `SourceConnection` row. It's the MCP SDK's `OAuthClientProvider`, so
 * the SDK's `auth()` and transport read and save through it.
 */
export class LarajobsOAuthService implements OAuthClientProvider {
  // Set by redirectToAuthorization, read back by startLink.
  private pendingAuthorizationUrl: URL | null = null;

  /**
   * @param db - The user's scoped client.
   * @param options - The encryption key, URLs, scope and optional fetch.
   */
  constructor(
    private readonly db: ScopedDb,
    private readonly options: LarajobsOAuthOptions,
  ) {}

  /**
   * Starts linking: registers the client if needed and builds the authorize URL.
   *
   * @returns The URL to send the user to, or null if the stored tokens still work.
   * @throws If Larajobs can't be reached or refuses the registration.
   */
  async startLink(): Promise<URL | null> {
    this.pendingAuthorizationUrl = null;

    const result = await auth(this, this.authOptions());

    if (result === "AUTHORIZED") return null;

    if (!this.pendingAuthorizationUrl)
      throw new Error("The MCP SDK asked for a redirect without a URL.");

    return this.pendingAuthorizationUrl;
  }

  /**
   * Finishes linking from the callback: checks the state, then trades the
   * code for tokens. The stored state is cleared first, so it works once.
   *
   * @param params.state - The state Larajobs sent back.
   * @param params.code - The authorization code.
   * @throws {LarajobsStateMismatchError} If no link was started or the state differs.
   * @throws If the token exchange fails.
   */
  async completeLink({
    state,
    code,
  }: {
    state: string;
    code: string;
  }): Promise<void> {
    const stored = await this.takeState();

    if (!stored || !sameString(stored, state))
      throw new LarajobsStateMismatchError();

    const result = await auth(this, {
      ...this.authOptions(),
      authorizationCode: code,
    });

    if (result !== "AUTHORIZED")
      throw new Error("Larajobs didn't authorize the code.");

    await this.write({ codeVerifier: null });
  }

  /**
   * Says whether the user has readable Larajobs tokens.
   *
   * @returns True once linked, until the tokens are cleared or the secret changes.
   */
  async isLinked(): Promise<boolean> {
    return (await this.tokens()) !== undefined;
  }

  /** The callback URL Larajobs redirects to. */
  get redirectUrl(): string {
    return this.options.redirectUrl;
  }

  /** What Halibut registers as with Larajobs: a public client using PKCE. */
  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: messages.app.name,
      redirect_uris: [this.options.redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: this.options.scope,
    };
  }

  /**
   * Makes a new state for an authorize URL and stores it for the callback.
   *
   * @returns The state.
   */
  async state(): Promise<string> {
    const state = randomBytes(STATE_BYTES).toString("base64url");

    await this.write({ oauthState: state });

    return state;
  }

  /**
   * Loads the stored client registration.
   *
   * @returns The registration, or undefined if there's none or it doesn't parse.
   */
  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    const stored = (await this.row())?.clientInformation;

    if (stored == null) return undefined;

    const full = OAuthClientInformationFullSchema.safeParse(stored);

    if (full.success) return full.data;

    const basic = OAuthClientInformationSchema.safeParse(stored);

    return basic.success ? basic.data : undefined;
  }

  /**
   * Stores the client registration, issuer included, as the SDK hands it over.
   *
   * @param clientInformation - The registration.
   */
  async saveClientInformation(
    clientInformation: OAuthClientInformationMixed,
  ): Promise<void> {
    await this.write({
      clientInformation: clientInformation as Prisma.InputJsonValue,
    });
  }

  /**
   * Loads and decrypts the stored tokens.
   *
   * @returns The tokens, or undefined if there are none or they can't be decrypted.
   */
  async tokens(): Promise<OAuthTokens | undefined> {
    const encrypted = (await this.row())?.tokensEncrypted;

    if (!encrypted) return undefined;

    try {
      const json = await symmetricDecrypt({
        key: this.options.key,
        data: encrypted,
      });

      const parsed = OAuthTokensSchema.safeParse(JSON.parse(json));

      return parsed.success ? parsed.data : undefined;
    } catch {
      // Encrypted with another secret: the user links again.
      return undefined;
    }
  }

  /**
   * Encrypts and stores the tokens, issuer included.
   *
   * @param tokens - The token response.
   */
  async saveTokens(tokens: OAuthTokens): Promise<void> {
    const tokensEncrypted = await symmetricEncrypt({
      key: this.options.key,
      data: JSON.stringify(tokens),
    });

    await this.write({ tokensEncrypted });
  }

  /**
   * Keeps the authorize URL for `startLink`; the Server Action redirects to it.
   *
   * @param authorizationUrl - The URL the SDK built.
   */
  redirectToAuthorization(authorizationUrl: URL): void {
    this.pendingAuthorizationUrl = authorizationUrl;
  }

  /**
   * Stores the PKCE verifier until the callback.
   *
   * @param codeVerifier - The verifier.
   */
  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    await this.write({ codeVerifier });
  }

  /**
   * Loads the PKCE verifier for the token exchange.
   *
   * @returns The verifier.
   * @throws If no link was started.
   */
  async codeVerifier(): Promise<string> {
    const verifier = (await this.row())?.codeVerifier;

    if (!verifier) throw new Error("No Larajobs code verifier is stored.");

    return verifier;
  }

  /**
   * Forgets credentials the server rejected, so the next link starts clean.
   *
   * @param scope - Which credentials to forget.
   */
  async invalidateCredentials(
    scope: "all" | "client" | "tokens" | "verifier" | "discovery",
  ): Promise<void> {
    const fields: Record<typeof scope, ConnectionFields> = {
      all: {
        clientInformation: Prisma.DbNull,
        tokensEncrypted: null,
        codeVerifier: null,
        oauthState: null,
      },
      client: { clientInformation: Prisma.DbNull },
      tokens: { tokensEncrypted: null },
      verifier: { codeVerifier: null },
      // Discovery isn't stored, so there's nothing to forget.
      discovery: {},
    };

    await this.write(fields[scope]);
  }

  private authOptions() {
    return { serverUrl: this.options.serverUrl, fetchFn: this.options.fetchFn };
  }

  private row() {
    return this.db.sourceConnection.findFirst({ where: { source: SOURCE } });
  }

  // Not an upsert: the unique key includes userId, which the scope adds (AGENTS.md).
  private async write(fields: ConnectionFields): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const row = await tx.sourceConnection.findFirst({
        where: { source: SOURCE },
        select: { id: true },
      });

      if (row) {
        await tx.sourceConnection.update({
          where: { id: row.id },
          data: fields,
        });

        return;
      }

      await tx.sourceConnection.create({ data: { source: SOURCE, ...fields } });
    });
  }

  // Reads and clears the state in one step, so two callbacks can't both use it.
  private async takeState(): Promise<string | null> {
    return this.db.$transaction(async (tx) => {
      const row = await tx.sourceConnection.findFirst({
        where: { source: SOURCE },
        select: { id: true, oauthState: true },
      });

      if (!row?.oauthState) return null;

      const { count } = await tx.sourceConnection.updateMany({
        where: { id: row.id, oauthState: row.oauthState },
        data: { oauthState: null },
      });

      return count === 1 ? row.oauthState : null;
    });
  }
}

/**
 * Compares two strings in constant time.
 *
 * @param a - One string.
 * @param b - The other.
 * @returns True when they're equal.
 */
function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
}
