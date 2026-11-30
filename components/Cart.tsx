"use client";

import Image from "next/image";
import { FormEvent, useEffect, useRef, useState } from "react";
import { CartItem, readCart, saveCart } from "@/lib/cart-storage";
import { cartSizes as sizes, maxQuantity, maxCheckoutEmailLength, maxShippingFieldLength, formatPhone, normalizeEmail, shippingFields, totals, unitAmount, validateShipping, type ShippingField } from "@/lib/checkout";
const product = {
  name: "WAVEDO 520",
  image: "/images/wavedo-hoodie-jet-black-front.png",
  color: "Jet Black",
};

const emailDomainCorrections: Readonly<Record<string, string>> = {
  "gmial.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.co": "gmail.com",
  "gmailcom": "gmail.com",
  "gamil.com": "gmail.com",
  "gmai.com": "gmail.com",
  "hotnail.com": "hotmail.com",
  "yhaoo.com": "yahoo.com",
  "outlok.com": "outlook.com",
};

function suggestedValue(name: ShippingField, value: string, country: string) {
  if (name === "email") {
    const match = /^([^\s@]+)@([^\s@]+)$/.exec(value.trim());
    const domain = match && emailDomainCorrections[match[2].toLowerCase()];
    if (match && typeof domain === "string") return `${match[1]}@${domain}`;
  }
  if (name === "zip" && /^(us|usa|united states)$/i.test(country.trim())) {
    const zip = /^(\d{5})[ ]?(\d{4})$/.exec(value.trim());
    if (zip) return `${zip[1]}-${zip[2]}`;
  }
  return "";
}

const shippingRegions = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  AS: "American Samoa", GU: "Guam", MP: "Northern Mariana Islands", PR: "Puerto Rico",
  VI: "U.S. Virgin Islands", AA: "Armed Forces Americas", AE: "Armed Forces Europe",
  AP: "Armed Forces Pacific",
};

type CartProps = {
  initialSize?: string;
};

function limitPhoneDigits(input: HTMLInputElement) {
  const value = input.value;
  const digits = value.replace(/\D/g, "");
  const limit = digits.startsWith("1") ? 11 : value.trimStart().startsWith("+") ? 15 : 10;
  if (digits.length <= limit) return;

  let count = 0;
  const cursor = input.selectionStart ?? value.length;
  let removedBeforeCursor = 0;
  input.value = value.replace(/\d/g, (digit, index: number) => {
    if (++count <= limit) return digit;
    if (index < cursor) removedBeforeCursor++;
    return "";
  });
  input.setSelectionRange(cursor - removedBeforeCursor, cursor - removedBeforeCursor);
}

export function Cart({ initialSize }: CartProps) {
  const [cartReady, setCartReady] = useState(false);
  const [items, setItems] = useState<CartItem[]>([]);
  useEffect(() => {
    const saved = readCart();
    setItems(saved?.items ?? (initialSize && sizes.includes(initialSize) ? [{ size: initialSize, quantity: 1 }] : []));
    setCartReady(true);
  }, [initialSize]);
  useEffect(() => {
    if (cartReady) saveCart({ ...(items[items.length - 1] ?? { size: "M", quantity: 0 }), items });
  }, [cartReady, items]);
  function changeQuantity(size: string, delta: number) {
    setItems((current) => current.map((item) => item.size === size ? { ...item, quantity: item.quantity + delta } : item).filter((item) => item.quantity > 0));
  }
  const { subtotal: subtotalCents, shipping: shippingCents, total: totalCents } = totals(items);
  const subtotal = subtotalCents / 100;
  const shipping = shippingCents / 100;
  const total = totalCents / 100;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<ShippingField, string>>>({});
  const [suggestions, setSuggestions] = useState<Partial<Record<ShippingField, string>>>({});

  function updateField(input: HTMLInputElement | HTMLSelectElement, name: ShippingField, showError: boolean) {
    if (!input.form) return;
    const data = Object.fromEntries(new FormData(input.form));
    const { errors: nextErrors } = validateShipping(data);
    if (showError || errors[name]) setErrors(current => ({ ...current, [name]: nextErrors[name] }));
    const country = String(data.country ?? "");
    if (name === "email" || name === "zip") {
      setSuggestions(current => ({ ...current, [name]: suggestedValue(name, input.value, country) }));
    }
  }

  const busy = useRef(false);
  const attempt = useRef("");
  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get("checkout");
    if (status === "cancelled") setMessage("Payment checkout was cancelled. Your cart is saved.");
    if (status === "returned") setMessage("You returned from payment checkout. Check your Stripe receipt for payment status. Your cart has been kept for reference; do not pay again if already paid.");
  }, []);
  const submitCheckout = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const { shipping, errors: nextErrors } = validateShipping({ ...data, country: "US" });
    setErrors(nextErrors);
    setSuggestions({
      email: suggestedValue("email", String(data.email ?? ""), shipping.country),
      zip: suggestedValue("zip", String(data.zip ?? ""), shipping.country),
    });
    setMessage("");
    setPreview(false);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      const field = form.elements.namedItem(firstError);
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.focus();
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      attempt.current ||= crypto.randomUUID();
      const response = await fetch("/api/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, shipping, attemptId: attempt.current }),
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok) {
        setPreview(result.setupRequired === true);
        setMessage(result.message || "Checkout is unavailable. Please try again.");
        return;
      }
      const url = new URL(result.url);
      if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com") throw new Error("Invalid checkout URL");
      window.location.assign(url.href);
    } catch {
      setMessage("Could not open checkout. Your cart and shipping details are still here. Please try again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  if (!cartReady) return <p role="status" className="bg-ink p-8 text-bone">Loading your cart…</p>;
  if (!items.length) return (
    <section className="min-h-[60vh] bg-ink px-6 py-24 text-center text-bone">
      <h1 role="status" className="font-display text-4xl">Your cart is empty.</h1>
      <a href="/shop" className="mt-8 inline-flex min-h-12 items-center bg-bone px-8 text-sm text-ink">Continue shopping</a>
    </section>
  );

  return (
    <section className="min-h-screen bg-ink px-4 py-6 text-bone sm:px-6 sm:py-12 lg:px-8">
      <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-12">
        <aside aria-label="Order summary" className="lg:sticky lg:top-8 lg:col-start-2 lg:row-start-1">
          <div className="border border-bone/12 bg-[#070707] p-5">
            <div className="flex items-center gap-4">
              <div className="relative size-16 shrink-0 bg-black sm:size-20">
                <Image src={product.image} alt="" fill unoptimized className="object-contain" />
              </div>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-bone/70">Order summary</h2>
                <p className="mt-1 font-display text-2xl leading-tight">{product.name}</p>
                <p className="mt-1 text-sm text-bone/70">{product.color}</p>
              </div>
            </div>

            <div className="mt-4 divide-y divide-bone/15 border-y border-bone/15">
              {items.map((item) => (
                <div key={item.size} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div><p>Size {item.size}</p><p className="text-xs text-bone/60">${(item.quantity * unitAmount / 100).toFixed(2)} USD</p></div>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label={(item.quantity === 1 ? "Remove size " : "Decrease size ") + item.size} disabled={pending} onClick={() => changeQuantity(item.size, -1)} className="min-h-11 min-w-11 border border-bone/20">−</button>
                    <span aria-live="polite" className="min-w-8 text-center">{item.quantity}</span>
                    <button type="button" aria-label={"Increase " + item.size} disabled={pending || item.quantity >= maxQuantity} onClick={() => changeQuantity(item.size, 1)} className="min-h-11 min-w-11 border border-bone/20">+</button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2 text-sm text-bone/70">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>${subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Shipping</span>
                <span>{shipping === 0 ? "Included" : `$${shipping.toFixed(2)}`}</span>
              </div>
              <div className="flex justify-between border-t border-bone/12 pt-3 font-display text-2xl text-bone">
                <span>Total</span>
                <span>${total.toFixed(2)} <span className="font-sans text-xs">USD</span></span>
              </div>
            </div>
          </div>
        </aside>

        <form onSubmit={submitCheckout} noValidate aria-busy={pending} className="space-y-5 lg:col-start-1 lg:row-start-1">
          <h1 className="font-display text-4xl leading-tight sm:text-5xl">Shipping information</h1>
          <p className="text-sm text-bone/70">Shipping to the United States.</p>
          <input type="hidden" name="country" value="US" />
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            {shippingFields.filter(([, name]) => name !== "country").map(([label, name, type, autocomplete]) => (
              <div key={name} className={name === "address" || name === "apartment" ? "sm:col-span-2" : undefined}>
                <label htmlFor={`shipping-${name}`} className="text-sm font-medium text-bone">
                  {label}
                </label>
                {name === "state" ? (
                  <select
                    id="shipping-state"
                    name="state"
                    required
                    disabled={pending}
                    autoComplete="shipping address-level1"
                    defaultValue=""
                    aria-invalid={Boolean(errors.state)}
                    aria-describedby={errors.state ? "shipping-state-error" : undefined}
                    onChange={event => updateField(event.currentTarget, "state", true)}
                    className="mt-1 min-h-12 w-full border border-bone/30 bg-ink px-3 text-base text-bone outline-none transition focus:border-champagne aria-[invalid=true]:border-red-300"
                  >
                    <option value="" disabled>Select a state</option>
                    {Object.entries(shippingRegions).map(([code, region]) => (
                      <option key={code} value={code}>{region} ({code})</option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`shipping-${name}`}
                    disabled={pending}
                    maxLength={name === "email" ? maxCheckoutEmailLength : maxShippingFieldLength}
                    required={name !== "apartment"}
                    name={name}
                    type={type}
                    autoCapitalize={name === "email" ? "none" : undefined}
                    spellCheck={name === "email" || name === "phone" ? false : undefined}
                    autoComplete={`shipping ${autocomplete}`}
                    placeholder={name === "phone" ? "(555) 123-4567" : undefined}
                    aria-invalid={Boolean(errors[name])}
                    aria-describedby={errors[name] ? `shipping-${name}-error` : undefined}
                    onChange={event => {
                      const input = event.currentTarget;
                      if (name === "phone") limitPhoneDigits(input);
                      updateField(input, name, false);
                    }}
                    onBlur={event => {
                      const input = event.currentTarget;
                      if (name === "phone") input.value = formatPhone(input.value);
                      if (name === "email") input.value = normalizeEmail(input.value);
                      updateField(input, name, Boolean(input.value.trim()));
                    }}
                    className="mt-1 min-h-12 w-full border border-bone/30 bg-ink px-3 text-base text-bone outline-none transition focus:border-champagne aria-[invalid=true]:border-red-300"
                  />
                )}
                {errors[name] && <p id={`shipping-${name}-error`} className="mt-2 text-sm text-red-300">{errors[name]}</p>}
                {suggestions[name] && (
                  <button type="button" disabled={pending} onClick={event => {
                    const field = event.currentTarget.form?.elements.namedItem(name);
                    const suggestion = suggestions[name];
                    if (!(field instanceof HTMLInputElement) || !suggestion) return;
                    field.value = suggestion;
                    updateField(field, name, true);
                    field.focus();
                  }} className="mt-2 min-h-11 text-left text-sm text-champagne underline underline-offset-4">
                    Use {suggestions[name]}
                  </button>
                )}
              </div>
            ))}
          </div>

          {(Object.values(errors).some(Boolean) || message || preview) && (
            <div role="status" className="space-y-2">
              {Object.values(errors).some(Boolean) && <p className="text-sm text-red-300">Check the highlighted shipping fields before continuing.</p>}
              {message && <p role="status" className="border border-bone/20 p-5 text-sm">{message}</p>}
              {preview && <p className="text-sm text-bone/60">Order preview: {items.map(item => `${item.size} × ${item.quantity}`).join(", ")} · Shipping {shipping === 0 ? "included" : `$${shipping.toFixed(2)}`} · Total ${total.toFixed(2)} USD. You can edit your cart and retry when payments are available.</p>}
            </div>
          )}

          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-12 w-full items-center justify-center border border-champagne bg-champagne px-5 text-center text-sm font-semibold uppercase tracking-[0.14em] text-ink transition enabled:hover:border-white enabled:hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 sm:px-9 sm:tracking-[0.18em]"
          >
            {pending ? "Opening checkout…" : `Continue to payment · $${total.toFixed(2)} USD`}
          </button>
          <p className="text-center text-sm text-bone/70">Secure payment on Stripe.</p>
        </form>

      </div>
    </section>
  );
}
