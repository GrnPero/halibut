import "server-only";

/** What `clientIp` returns when the request carries no address. */
export const UNKNOWN_IP = "unknown";

/**
 * Reads the client's IP address from `x-forwarded-for` (≈ Laravel's
 * `$request->ip()` with `TrustProxies` trusting every proxy).
 *
 * Next doesn't expose the socket address to app code (`request.ip` was
 * removed in Next 15), and it fills this header from the socket only when the
 * client didn't send one. With no reverse proxy in front to overwrite it, a
 * client can fake it. Use it for throttling, never for trust.
 *
 * @param headers - The incoming request's headers.
 * @returns The first `x-forwarded-for` address, or `UNKNOWN_IP`.
 */
export function clientIp(headers: Headers): string {
  // The first entry is the client; any later ones are proxies.
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();

  return first || UNKNOWN_IP;
}
