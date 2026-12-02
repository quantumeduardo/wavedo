import "server-only";
import pg, { type Pool } from "pg";
import { cartSizes, maxQuantity } from "./checkout";
import { isCheckoutSessionId } from "./checkout-receipt-access";

let pool: Pool | undefined;

type StripeLineItem = {
  quantity?: number;
  description?: string;
  amount_subtotal?: number;
  price?: { unit_amount?: number; currency?: string };
};

type StripeSession = {
  id?: string;
  mode?: string;
  status?: string;
  payment_status?: string;
  livemode?: boolean;
  payment_intent?: string;
  currency?: string;
  amount_subtotal?: number;
  amount_total?: number;
  metadata?: { source?: string };
  total_details?: { amount_shipping?: number; amount_tax?: number; amount_discount?: number };
  line_items?: { has_more?: boolean; data?: StripeLineItem[] };
};

function cents(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}

export async function recordPaidCheckout(sessionId: string, key: string, databaseUrl: string, live: boolean, paidAt: Date) {
  if (!isCheckoutSessionId(sessionId)) throw new Error("Invalid checkout session ID");
  const url = new URL(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`);
  url.searchParams.append("expand[]", "line_items");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${key}`, "Stripe-Version": "2024-06-20" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Stripe session retrieval failed");
  const session: StripeSession = await response.json();
  if (session.id !== sessionId || session.livemode !== live) throw new Error("Stripe session identity did not match");
  if (session.metadata?.source !== "wavedo_storefront" || session.mode !== "payment") return;
  if (session.status !== "complete" || session.payment_status !== "paid") throw new Error("Stripe has not confirmed payment");

  const intent = session.payment_intent;
  const shipping = session.total_details?.amount_shipping ?? 0;
  const tax = session.total_details?.amount_tax ?? 0;
  const discount = session.total_details?.amount_discount ?? 0;
  const subtotal = session.amount_subtotal;
  const total = session.amount_total;
  if (typeof intent !== "string" || !/^pi_[a-z0-9]+$/i.test(intent) || session.currency !== "usd" ||
      !cents(subtotal) || !cents(total) || !cents(shipping) || !cents(tax) || !cents(discount) ||
      total !== subtotal + shipping + tax - discount || session.line_items?.has_more) {
    throw new Error("Invalid Stripe order totals");
  }

  const lines = session.line_items?.data ?? [];
  if (!lines.length || lines.length > cartSizes.length) throw new Error("Invalid Stripe line items");
  const items = lines.map(line => {
    const description = line.description ?? "";
    const size = /^WAVEDO 520 · Jet Black · ([A-Z]+)$/.exec(description)?.[1];
    const quantity = line.quantity;
    const unitAmount = line.price?.unit_amount;
    if (!size || !cartSizes.includes(size) || !cents(quantity) || quantity < 1 || quantity > maxQuantity ||
        !cents(unitAmount) || line.price?.currency !== session.currency || line.amount_subtotal !== unitAmount * quantity) {
      throw new Error("Invalid Stripe product line");
    }
    return { sku: `WAVEDO-520-JET-BLACK-${size}`, description, quantity, unitAmount };
  });
  if (new Set(items.map(item => item.sku)).size !== items.length ||
      items.reduce((sum, item) => sum + item.quantity * item.unitAmount, 0) !== subtotal) {
    throw new Error("Stripe line totals did not match");
  }

  if (!pool) {
    pool = new pg.Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5000, allowExitOnIdle: true });
    pool.on("error", () => console.error("Idle PostgreSQL connection failed."));
  }
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '5s'");
    const { rows: [order] } = await client.query<{ id: string }>(`
      INSERT INTO orders (stripe_checkout_session_id, stripe_payment_intent_id, currency,
        subtotal_cents, shipping_cents, tax_cents, discount_cents, total_cents, paid_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (stripe_checkout_session_id) DO NOTHING
      RETURNING id
    `, [sessionId, intent, session.currency, subtotal, shipping, tax, discount, total, paidAt]);
    if (order) {
      for (const item of items) {
        await client.query(`
          INSERT INTO order_items (order_id, sku, description, quantity, unit_amount_cents)
          VALUES ($1, $2, $3, $4, $5)
        `, [order.id, item.sku, item.description, item.quantity, item.unitAmount]);
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => { discard = true; });
    throw error;
  } finally {
    client.release(discard);
  }
}
