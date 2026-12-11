// Halibut: dev-only look at Larajobs' MCP server, to learn the shape of its
// data before writing the source (sc-181 P3).
//
//   npm run larajobs:probe -- --email you@example.com
//   npm run larajobs:probe -- --search '{"q":"laravel"}'   (1 call: search only)
//
// Uses the account's stored Larajobs link (Account page), and spends 2 of the
// 30 tool calls an hour: get_filter_options and one search_jobs page. Prints
// to the terminal only; nothing is saved.

import "dotenv/config";
import { parseArgs } from "node:util";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import { larajobsOAuthFor } from "@/features/ingestion/server/larajobs/larajobs.factory";
import { messages } from "@/lib/messages";
import { config } from "@/server/config";
import { prisma } from "@/server/db/prisma";
import { prismaForUser } from "@/server/db/scope/scoped-client";

// Enough rows to see more than one source, few enough to read.
const PROBE_LIMIT = 50;

/**
 * Pulls the JSON out of a tool result: structured content, or JSON text.
 *
 * @param result - What callTool returned.
 * @returns The parsed payload.
 */
function payloadOf(result: Awaited<ReturnType<Client["callTool"]>>): unknown {
  if (result.structuredContent) return result.structuredContent;

  const content = Array.isArray(result.content) ? result.content : [];
  const text = content.find((part) => part.type === "text")?.text;

  if (typeof text !== "string") return result;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function show(label: string, value: unknown) {
  console.log(`\n=== ${label}`);
  console.dir(value, { depth: 6, maxArrayLength: 10 });
}

async function main() {
  const { values } = parseArgs({
    options: { email: { type: "string" }, search: { type: "string" } },
  });

  // Custom search arguments skip get_filter_options, so the probe costs 1 call.
  const customSearch = values.search
    ? (JSON.parse(values.search) as Record<string, unknown>)
    : null;

  const email = values.email ?? process.env.SEED_USER_EMAIL;

  if (!email)
    throw new Error("Usage: npm run larajobs:probe -- --email you@example.com");

  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) throw new Error(`No account for ${email}.`);

  const oauth = await larajobsOAuthFor(prismaForUser(user.id));

  if (!(await oauth.isLinked()))
    throw new Error("Link Larajobs on the Account page first.");

  const client = new Client({ name: messages.app.name, version: "0.0.0" });

  await client.connect(
    new StreamableHTTPClientTransport(new URL(config.larajobs.mcpUrl), {
      authProvider: oauth,
    }),
  );

  try {
    if (!customSearch) {
      const { tools } = await client.listTools();

      show(
        "tools",
        tools.map((tool) => ({ name: tool.name, input: tool.inputSchema })),
      );

      show(
        "get_filter_options",
        payloadOf(
          await client.callTool({ name: "get_filter_options", arguments: {} }),
        ),
      );
    }

    const search = payloadOf(
      await client.callTool({
        name: "search_jobs",
        arguments: customSearch ?? {
          limit: PROBE_LIMIT,
          group_repeats: false,
        },
      }),
    );

    show(
      "search_jobs: top-level keys",
      search && typeof search === "object" ? Object.keys(search) : search,
    );

    const items = findArray(search);
    const sources = new Map<string, number>();

    for (const item of items) {
      const source = String(
        (item as Record<string, unknown>).source ?? "(none)",
      );

      sources.set(source, (sources.get(source) ?? 0) + 1);
    }

    show(
      `search_jobs: source values in ${items.length} items`,
      Object.fromEntries(sources),
    );

    const page = search as Record<string, unknown>;

    const direct = items
      .map((item) => item as Record<string, unknown>)
      .filter((item) => item.origin === "direct")
      .map(({ title, company, first_public_at, posted_on }) => ({
        title,
        company,
        first_public_at,
        posted_on,
      }));

    show(`search_jobs: ${direct.length} direct items`, direct);
    show("search_jobs: paging", {
      next_cursor: page.next_cursor ? "(present)" : null,
      poll_until: page.poll_until,
      last_first_public_at: (
        items.at(-1) as Record<string, unknown> | undefined
      )?.first_public_at,
    });

    // One example per source, so the direct and imported shapes can be compared.
    for (const source of sources.keys()) {
      show(
        `search_jobs: one item with source ${source}`,
        items.find(
          (item) =>
            String((item as Record<string, unknown>).source ?? "(none)") ===
            source,
        ),
      );
    }
  } finally {
    await client.close();
  }
}

// The job list's key isn't known yet: take the first array in the payload.
function findArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;

  if (value && typeof value === "object")
    for (const child of Object.values(value)) {
      if (Array.isArray(child)) return child;
    }

  return [];
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
