import "server-only";

import {
  RateLimiterMemory,
  type RateLimiterAbstract,
} from "rate-limiter-flexible";

import { config } from "@/server/config";

/**
 * Counts sign-in attempts, like Breeze's LoginRequest throttle, in two layers:
 * per email and IP, and per email from any IP. Better Auth's own rate limiter
 * only covers HTTP requests to /api/auth, not `auth.api` calls from Server
 * Actions, so sign-in needs its own.
 *
 * Each attempt is counted before the password is checked, in one step that
 * also checks the limit, so attempts sent in parallel can't all get through.
 * Attempts that never check a password are refunded.
 */
export class LoginThrottle {
  /**
   * @param byEmailAndIp - Counts attempts per email and client IP.
   * @param byEmail - Counts attempts per email from any IP; a backstop, since
   *   the client can fake its IP header.
   */
  constructor(
    private readonly byEmailAndIp: RateLimiterAbstract,
    private readonly byEmail: RateLimiterAbstract,
  ) {}

  /**
   * Counts an attempt in both layers if both have room.
   *
   * @param email - The normalized email being signed in.
   * @param ip - The client IP.
   * @returns True if the attempt may go ahead; false if either layer is at
   *   its limit (and then nothing stays counted for it).
   */
  async tryAttempt(email: string, ip: string): Promise<boolean> {
    const pair = this.pairKey(email, ip);

    // Email+IP first: an IP it refuses never spends the per-email budget,
    // which would lock the real owner out sooner.
    if (!(await this.consume(this.byEmailAndIp, pair))) return false;

    if (!(await this.consume(this.byEmail, email))) {
      await this.byEmailAndIp.reward(pair);

      return false;
    }

    return true;
  }

  /**
   * Gives back an attempt that never checked a password (e.g. Better Auth was
   * down), so it doesn't count as a guess.
   *
   * @param email - The normalized email of the attempt.
   * @param ip - The client IP.
   */
  async refund(email: string, ip: string): Promise<void> {
    await Promise.all([
      this.byEmailAndIp.reward(this.pairKey(email, ip)),
      this.byEmail.reward(email),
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

  // consume() counts and checks in one step; it rejects past the limit.
  private async consume(limiter: RateLimiterAbstract, key: string) {
    try {
      await limiter.consume(key);

      return true;
    } catch (rejection) {
      // A store failure is an Error; past the limit it's a RateLimiterRes.
      if (rejection instanceof Error) throw rejection;

      return false;
    }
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
