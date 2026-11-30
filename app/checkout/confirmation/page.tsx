import Image from "next/image";
import { cookies } from "next/headers";
import { getCheckoutConfirmation } from "@/lib/checkout-confirmation";
import { isCheckoutSessionId, receiptCookieName } from "@/lib/checkout-receipt-access";

export const metadata = {
  title: "Payment confirmation | WAVEDO",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

type ConfirmationPageProps = {
  searchParams: Promise<{ session_id?: string | string[] }>;
};

export default async function ConfirmationPage({ searchParams }: ConfirmationPageProps) {
  const { session_id } = await searchParams;
  const sessionId = isCheckoutSessionId(session_id) ? session_id : undefined;
  const proof = sessionId ? (await cookies()).get(receiptCookieName(sessionId))?.value : undefined;
  const confirmation = await getCheckoutConfirmation(sessionId, proof);
  const { status } = confirmation;
  const paid = status === "paid";
  const receipt = paid ? confirmation.receipt : null;
  const money = receipt ? new Intl.NumberFormat("en-US", {
    style: "currency", currency: receipt.currency, currencyDisplay: "code",
  }).format : null;
  const address = receipt?.delivery?.address;

  return (
    <main className="grid min-h-screen place-items-center bg-ink px-5 py-16 text-bone">
      <section className="w-full max-w-2xl border border-bone/20 p-7 text-center sm:p-12">
        <p className="text-sm font-semibold tracking-[0.26em] text-champagne">WAVEDO</p>
        <h1 className="mt-5 font-display text-4xl leading-tight sm:text-5xl">
          {paid ? "Payment confirmed" : status === "pending" ? "Payment pending" : "Payment status unavailable"}
        </h1>
        <p className="mx-auto mt-4 max-w-sm text-sm leading-6 text-bone/75">
          {paid ? "Thank you for your order. Your transaction was successful." :
            status === "pending" ? "Stripe is still confirming your payment. Refresh this page to check again." :
            "We couldn’t verify the payment here. Check your Stripe receipt before trying again."}
        </p>
        {receipt && money && (
          <section aria-label="Transaction receipt" className="mt-8 space-y-5 border-y border-bone/20 py-6 text-left text-sm">
            <h2 className="font-display text-3xl">Receipt</h2>
            <dl className="space-y-2 text-bone/80">
              {receipt.reference && <div><dt className="font-semibold text-bone">Payment reference</dt><dd className="break-all">{receipt.reference}</dd></div>}
              {receipt.paidAt && <div><dt className="font-semibold text-bone">Paid on</dt><dd>{new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(receipt.paidAt * 1000)} UTC</dd></div>}
              {receipt.paymentMethod && <div><dt className="font-semibold text-bone">Payment method</dt><dd className="capitalize">{receipt.paymentMethod}</dd></div>}
              {receipt.email && <div><dt className="font-semibold text-bone">Order email</dt><dd className="break-all">{receipt.email}</dd></div>}
            </dl>
            <ul className="divide-y divide-bone/20 border-y border-bone/20">
              {receipt.items.map(item => {
                const isWavedoHoodie = item.description.startsWith("WAVEDO 520 · Jet Black · ");
                const details = (
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span>{item.description} × {item.quantity}</span>
                    <span className="whitespace-nowrap">{money(item.amount_subtotal / 100)}</span>
                  </div>
                );

                return (
                  <li key={item.id}>
                    {isWavedoHoodie ? (
                      <a href="/shop#shop" className="flex items-center gap-3 py-3 transition hover:text-champagne focus-visible:text-champagne sm:gap-4">
                        <Image
                          src="/images/wavedo-hoodie-jet-black-front.png"
                          alt=""
                          width={80}
                          height={80}
                          className="size-14 shrink-0 bg-black object-contain sm:size-20"
                        />
                        {details}
                      </a>
                    ) : <div className="py-3">{details}</div>}
                  </li>
                );
              })}
            </ul>
            <dl className="space-y-2">
              <div className="flex justify-between gap-4"><dt>Subtotal</dt><dd>{money(receipt.subtotal / 100)}</dd></div>
              <div className="flex justify-between gap-4"><dt>Shipping</dt><dd>{money(receipt.shipping / 100)}</dd></div>
              {receipt.discount > 0 && <div className="flex justify-between gap-4"><dt>Discount</dt><dd>{money(-receipt.discount / 100)}</dd></div>}
              <div className="flex justify-between gap-4"><dt>Tax</dt><dd>{money(receipt.tax / 100)}</dd></div>
              <div className="flex justify-between gap-4 border-t border-bone/20 pt-3 font-semibold"><dt>Total paid</dt><dd>{money(receipt.total / 100)}</dd></div>
            </dl>
            {address && (
              <section>
                <h3 className="font-semibold">Shipping address</h3>
                <address className="mt-2 not-italic text-bone/80">
                  {receipt.delivery?.name && <p>{receipt.delivery.name}</p>}
                  {address.line1 && <p>{address.line1}</p>}
                  {address.line2 && <p>{address.line2}</p>}
                  <p>{[address.city, [address.state, address.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</p>
                  {address.country && <p>{address.country}</p>}
                  {receipt.delivery?.phone && <p>{receipt.delivery.phone}</p>}
                </address>
              </section>
            )}
            {receipt.receiptUrl && <a href={receipt.receiptUrl} className="inline-block py-2 text-champagne underline underline-offset-4">View or download Stripe receipt</a>}
          </section>
        )}
        {paid && !receipt && <p className="mt-4 text-sm text-bone/75">Use your Stripe receipt to view the full payment details.</p>}
        <a href="/shop" className="mt-7 inline-flex min-h-12 items-center justify-center border border-champagne bg-champagne px-7 text-sm font-semibold uppercase tracking-[0.14em] text-ink transition hover:border-white hover:bg-white">
          Back to shop
        </a>
      </section>
    </main>
  );
}
