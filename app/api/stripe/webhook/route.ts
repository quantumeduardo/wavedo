import { recordPaidCheckout } from "@/lib/shop-orders";
import { isCheckoutSessionId } from "@/lib/checkout-receipt-access";
import { verifyStripeSignature } from "@/lib/stripe-webhook-signature";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const signingSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!signingSecret?.startsWith("whsec_") || !key || !/^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(key) ||
      !databaseUrl) return new Response(null, { status: 503 });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400 });

  try {
    const body = new Uint8Array(await request.arrayBuffer());
    if (!verifyStripeSignature(body, signature, signingSecret)) return new Response(null, { status: 400 });
    const event = JSON.parse(new TextDecoder().decode(body));
    if (event?.type !== "checkout.session.completed" && event?.type !== "checkout.session.async_payment_succeeded") {
      return new Response(null, { status: 204 });
    }

    const session = event.data?.object;
    if (session?.metadata?.source !== "wavedo_storefront" || session.mode !== "payment") {
      return new Response(null, { status: 204 });
    }
    if (event.type === "checkout.session.completed" && session.payment_status !== "paid") {
      return new Response(null, { status: 204 });
    }

    const live = /^(sk|rk)_live_/.test(key);
    const environment = process.env.VERCEL_ENV;
    if (event.livemode !== live || !isCheckoutSessionId(session.id) ||
        session.id.startsWith("cs_live_") !== live ||
        (environment === "preview" && live) || (environment === "production" && !live) ||
        !Number.isSafeInteger(event.created) || event.created <= 0 || event.created > 8640000000000) {
      return new Response(null, { status: 400 });
    }

    await recordPaidCheckout(session.id, key, databaseUrl, live, new Date(event.created * 1000));
    return new Response(null, { status: 204 });
  } catch {
    console.error("Stripe webhook could not record a paid WAVEDO order.");
    return new Response(null, { status: 500 });
  }
}
