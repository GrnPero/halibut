import "server-only";

import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import { LarajobsNotLinkedError } from "@/features/ingestion/server/larajobs/errors";
import type { LarajobsOAuthService } from "@/features/ingestion/server/larajobs/larajobs-oauth.service";
import { messages } from "@/lib/messages";

// What Halibut reports as its MCP client version; Larajobs doesn't check it.
const MCP_CLIENT_VERSION = "0.1.0";

/** An open connection to Larajobs' MCP server. */
export type LarajobsSession = {
  /**
   * Calls a tool and returns its JSON payload.
   *
   * @param name - The tool's name.
   * @param args - Its arguments.
   * @returns The parsed payload.
   * @throws {LarajobsNotLinkedError} If Larajobs stops accepting the tokens.
   * @throws If the tool reports an error.
   */
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;

  /** Closes the connection. */
  close(): Promise<void>;
};

/** The part of an MCP tool result Halibut reads; the legacy `toolResult` shape has none of it. */
type ToolResult = {
  isError?: unknown;
  structuredContent?: unknown;
  content?: unknown;
  [key: string]: unknown;
};

/**
 * Connects to Larajobs' MCP server as the user, refreshing tokens as needed.
 *
 * @param oauth - The user's Larajobs OAuth service, used as the SDK's auth provider.
 * @param mcpUrl - The MCP server URL.
 * @returns The open session.
 * @throws {LarajobsNotLinkedError} If the user hasn't linked Larajobs or the link was revoked.
 */
export async function connectLarajobs(
  oauth: LarajobsOAuthService,
  mcpUrl: string,
): Promise<LarajobsSession> {
  if (!(await oauth.isLinked())) throw new LarajobsNotLinkedError();

  const client = new Client({
    name: messages.app.name,
    version: MCP_CLIENT_VERSION,
  });

  await asLinkError(() =>
    client.connect(
      new StreamableHTTPClientTransport(new URL(mcpUrl), {
        authProvider: oauth,
      }),
    ),
  );

  return {
    callTool: (name, args) =>
      asLinkError(async () =>
        toolPayload(await client.callTool({ name, arguments: args })),
      ),
    close: () => client.close(),
  };
}

/**
 * Pulls the JSON out of a tool result: its structured content, or its JSON text.
 *
 * @param result - What the tool returned.
 * @returns The payload.
 * @throws If the tool reported an error, or returned nothing readable.
 */
export function toolPayload(result: ToolResult): unknown {
  const text = firstText(result.content);

  if (result.isError) throw new Error(text ?? "The Larajobs tool failed.");

  if (result.structuredContent !== undefined) return result.structuredContent;

  if (text === undefined)
    throw new Error("The Larajobs tool returned no content.");

  return JSON.parse(text);
}

function firstText(content: unknown): string | undefined {
  if (!Array.isArray(content)) return undefined;

  const part = content.find(
    (item): item is { type: "text"; text: string } =>
      item?.type === "text" && typeof item.text === "string",
  );

  return part?.text;
}

// The SDK throws UnauthorizedError when the tokens can't be refreshed.
async function asLinkError<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof UnauthorizedError)
      throw new LarajobsNotLinkedError({ cause: error });

    throw error;
  }
}
