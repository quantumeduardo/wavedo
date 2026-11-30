import "server-only";
import { canViewReceipt, isCheckoutSessionId } from "./checkout-receipt-access";

type StripeReceiptSession = {
  id: string;
  mode: string;
  status: string;
  payment_status: string;
  metadata?: { source?: string };
  currency?: string;
  amount_subtotal?: number;
  amount_total?: number;
  total_details?: { amount_shipping?: number; amount_tax?: number; amount_discount?: number };
  customer_details?: { email?: string };
  line_items?: { has_more?: boolean; data?: Array<{
    id: string; description: string; quantity: number; amount_subtotal: number;
  }> };
  payment_intent?: {
    id: string;
    shipping?: {
      name?: string;
      phone?: string;
      address?: { line1?: string; line2?: string; city?: string; state?: string; postal_code?: string; country?: string };
    };
    latest_charge?: {
      created?: number;
      receipt_url?: string;
      payment_method_details?: { type?: string; card?: { brand?: string; last4?: string } };
    };
  };
};

export async function getCheckoutConfirmation(sessionId: string | undefined, proof?: string) {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!isCheckoutSessionId(sessionId) || !key) return { status: "unavailable" } as const;

  try {
    const authorized = canViewReceipt(sessionId, key, proof);
    const url = new URL(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`);
    if (authorized) {
      url.searchParams.append("expand[]", "line_items");
      url.searchParams.append("expand[]", "payment_intent.latest_charge");
    }
    const response = await fetch(url.href, {
      headers: { Authorization: `Bearer ${key}`, "Stripe-Version": "2024-06-20" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { status: "unavailable" } as const;

    const session: StripeReceiptSession = await response.json();
    if (session.id !== sessionId || session.mode !== "payment" ||
        session.metadata?.source !== "wavedo_storefront" || session.status === "expired") {
      return { status: "unavailable" } as const;
    }
    if (session.status !== "complete" || session.payment_status !== "paid") return { status: "pending" } as const;

    const items = session.line_items?.data;
    if (!authorized || !items?.length || session.line_items?.has_more || typeof session.amount_total !== "number" ||
        typeof session.amount_subtotal !== "number" || !session.currency || !/^[a-z]{3}$/.test(session.currency)) {
      return { status: "paid", receipt: null } as const;
    }

    const payment = session.payment_intent;
    const charge = payment?.latest_charge;
    const method = charge?.payment_method_details;
    const receiptUrl = charge?.receipt_url && /^https:\/\/pay\.stripe\.com\/receipts\//.test(charge.receipt_url)
      ? charge.receipt_url : undefined;
    return {
      status: "paid",
      receipt: {
        items,
        currency: session.currency,
        subtotal: session.amount_subtotal,
        total: session.amount_total,
        shipping: session.total_details?.amount_shipping ?? 0,
        tax: session.total_details?.amount_tax ?? 0,
        discount: session.total_details?.amount_discount ?? 0,
        email: session.customer_details?.email,
        delivery: payment?.shipping,
        reference: payment?.id,
        paidAt: charge?.created,
        paymentMethod: method?.card?.last4
          ? `${method.card.brand ?? "Card"} ending in ${method.card.last4}`
          : method?.type?.replaceAll("_", " "),
        receiptUrl,
      },
    } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}
