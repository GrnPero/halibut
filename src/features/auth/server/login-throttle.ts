import "server-only";

import {
  RateLimiterMemory,
  type RateLimiterAbstract,
} from "rate-limiter-flexible";

import { config } from "@/server/config";

/**
 * Counts failed sign-ins, like Breeze's LoginRequest throttle, in two layers:
 * per email and IP, and per email from any IP. Better Auth's own rate limiter
 * only covers HTTP requests to /api/auth, not `auth.api` calls from Server
 * Actions, so sign-in needs its own.
 */
export class LoginThrottle {
  /**
   * @param byEmailAndIp - Counts failures per email and client IP.
   * @param byEmail - Counts failures per email from any IP; a backstop, since
   *   the client can fake its IP header.
   */
  constructor(
    private readonly byEmailAndIp: RateLimiterAbstract,
    private readonly byEmail: RateLimiterAbstract,
  ) {}

  /**
   * Tells whether this email is locked out from this IP, by either layer.
   *
   * @param email - The normalized email being signed in.
   * @param ip - The client IP.
   * @returns True while either count is at its limit.
   */
  async isLockedOut(email: string, ip: string): Promise<boolean> {
    const limits = await Promise.all([
      this.atLimit(this.byEmailAndIp, this.pairKey(email, ip)),
      this.atLimit(this.byEmail, email),
    ]);

    return limits.includes(true);
  }

  /**
   * Counts one failed sign-in in both layers.
   *
   * @param email - The normalized email that failed.
   * @param ip - The client IP.
   */
  async recordFailure(email: string, ip: string): Promise<void> {
    // penalty() counts without rejecting at the limit, unlike consume().
    await Promise.all([
      this.byEmailAndIp.penalty(this.pairKey(email, ip)),
      this.byEmail.penalty(email),
    ]);
  }

  /**
   * Resets the email+IP count after a successful sign-in. The per-email count
   * stays, so someone else's guesses from other IPs still add up.
   *
   * @param email - The normalized email that signed in.
   * @param ip - The client IP.
   */
  async clear(email: string, ip: string): Promise<void> {
    await this.byEmailAndIp.delete(this.pairKey(email, ip));
  }

  private async atLimit(limiter: RateLimiterAbstract, key: string) {
    // get() returns null once the key's window has expired.
    const res = await limiter.get(key);

    return res !== null && res.consumedPoints >= limiter.points;
  }

  // Breeze's throttle key: email|ip.
  private pairKey(email: string, ip: string): string {
    return `${email}|${ip}`;
  }
}

const limits = config.auth.loginThrottle;

/**
 * The app's one throttle. In memory, so it's shared by every request in this
 * server process and resets when the server restarts.
 */
export const loginThrottle = new LoginThrottle(
  new RateLimiterMemory({
    keyPrefix: "login-email-ip",
    points: limits.maxAttemptsPerEmailAndIp,
    duration: limits.windowSecondsPerEmailAndIp,
  }),
  new RateLimiterMemory({
    keyPrefix: "login-email",
    points: limits.maxAttemptsPerEmail,
    duration: limits.windowSecondsPerEmail,
  }),
);
