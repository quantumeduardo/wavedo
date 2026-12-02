import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyStripeSignature(body: Uint8Array, header: string, secret: string, now = Date.now()) {
  const parts = header.split(",").map(part => part.trim());
  const timestamp = parts.find(part => part.startsWith("t="))?.slice(2);
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;

  const expected = createHmac("sha256", secret).update(timestamp + ".").update(body).digest();
  return parts.some(part => /^v1=[a-f0-9]{64}$/i.test(part) &&
    timingSafeEqual(expected, Buffer.from(part.slice(3), "hex")));
}
