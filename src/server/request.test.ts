import { describe, expect, test } from "vitest";

import { clientIp, UNKNOWN_IP } from "@/server/request";

describe("clientIp", () => {
  test("takes the first x-forwarded-for address, the client's", () => {
    const headers = new Headers({
      "x-forwarded-for": " 203.0.113.5 , 10.0.0.1",
    });

    expect(clientIp(headers)).toBe("203.0.113.5");
  });

  test.each([
    ["missing", new Headers()],
    ["empty", new Headers({ "x-forwarded-for": "" })],
  ])("falls back when the header is %s", (_label, headers) => {
    expect(clientIp(headers)).toBe(UNKNOWN_IP);
  });
});
