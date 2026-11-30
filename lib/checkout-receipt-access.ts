import { createHmac, timingSafeEqual } from "node:crypto";

export const confirmationPath = "/checkout/confirmation";

export function isCheckoutSessionId(value: unknown): value is string {
  return typeof value === "string" && /^cs_(test|live)_[a-z0-9]{1,160}$/i.test(value);
}

export function receiptCookieName(sessionId: string) {
  return `wavedo_receipt_${sessionId}`;
}

export function receiptProof(sessionId: string, key: string) {
  return createHmac("sha256", key).update(`wavedo:receipt:${sessionId}`).digest("hex");
}

export function canViewReceipt(sessionId: string, key: string, proof?: string) {
  return Boolean(proof && /^[a-f0-9]{64}$/.test(proof) &&
    timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(receiptProof(sessionId, key), "hex")));
}
