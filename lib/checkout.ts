export const cartSizes = ["XS", "S", "M", "L", "XL", "XXL"];
export const unitAmount = 7999;
export const maxQuantity = 99;
export type CheckoutItem = { size: string; quantity: number };
export function totals(items: CheckoutItem[]) {
  const subtotal = items.reduce((sum, item) => sum + item.quantity * unitAmount, 0);
  const shipping = subtotal === 0 || subtotal >= 10000 ? 0 : 1200;
  return { subtotal, shipping, total: subtotal + shipping, currency: "usd" };
}
export function validateCheckout(value: unknown) {
  const input = value as { items?: CheckoutItem[]; shipping?: Record<string, string>; attemptId?: string } | null;
  if (!input || !Array.isArray(input.items) || !input.items.length || input.items.length > cartSizes.length ||
      input.items.some(item => !item || !cartSizes.includes(item.size) || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > maxQuantity) ||
      new Set(input.items.map(item => item.size)).size !== input.items.length) throw new Error("Please check the sizes and quantities in your cart (1–99 per size).");
  if (typeof input.attemptId !== "string" || !/^[a-f0-9-]{36}$/i.test(input.attemptId)) throw new Error("Please reload checkout and try again.");
  const { shipping, errors } = validateShipping(input.shipping);
  const firstError = Object.values(errors)[0];
  if (firstError) throw new Error(firstError);
  return { items: input.items.map(({size, quantity}) => ({size, quantity})), details: shipping, attemptId: input.attemptId, ...totals(input.items) };
}
export const shippingFields = [
  ["First name", "firstName", "text", "given-name"],
  ["Last name", "lastName", "text", "family-name"],
  ["Email", "email", "email", "email"],
  ["Phone", "phone", "tel", "tel"],
  ["Street address", "address", "text", "address-line1"],
  ["Apartment or suite (optional)", "apartment", "text", "address-line2"],
  ["City", "city", "text", "address-level2"],
  ["State or region", "state", "text", "address-level1"],
  ["ZIP or postal code", "zip", "text", "postal-code"],
  ["Country (two-letter code)", "country", "text", "country"],
] as const;

export type ShippingField = typeof shippingFields[number][1];
export type Shipping = Record<ShippingField, string>;
export const maxShippingFieldLength = 200;
export const maxCheckoutEmailLength = 100;
const maxEmailLocalLength = 64;

export function normalizeEmail(value: string) {
  const email = value.trim();
  const at = email.lastIndexOf("@");
  return at < 0 ? email : email.slice(0, at + 1) + email.slice(at + 1).toLowerCase();
}

export function formatPhone(value: string) {
  const phone = value.trim().replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u00a0\u202f]/g, " ");
  if (!/^\+?[0-9(). -]+$/.test(phone)) return phone;
  const digits = phone.replace(/\D/g, "");
  const hasUSPrefix = digits.length === 11 && digits.startsWith("1");
  if (!hasUSPrefix && (phone.startsWith("+") || digits.length !== 10)) return phone;
  const number = hasUSPrefix ? digits.slice(1) : digits;
  return `${hasUSPrefix ? "+1 " : ""}(${number.slice(0, 3)}) ${number.slice(3, 6)}-${number.slice(6)}`;
}

export function validateShipping(input?: Record<string, unknown>) {
  const shipping = {} as Shipping;
  const errors: Partial<Record<ShippingField, string>> = {};
  for (const [label, field] of shippingFields) {
    const value = input?.[field] ?? "";
    shipping[field] = typeof value === "string" ? value.trim() : "";
    if (typeof value !== "string" || /[\x00-\x1f]/.test(value)) {
      errors[field] = `Enter a valid ${label.toLowerCase()}.`;
    } else if (value.length > (field === "email" ? maxCheckoutEmailLength : maxShippingFieldLength)) {
      errors[field] = `Use ${field === "email" ? maxCheckoutEmailLength : maxShippingFieldLength} characters or fewer.`;
    } else if (field !== "apartment" && !shipping[field]) {
      errors[field] = "This field is required.";
    }
  }

  shipping.country = /^(united states|usa|us)$/i.test(shipping.country) ? "US" : shipping.country.toUpperCase();
  if (!errors.country && !countries.has(shipping.country)) errors.country = "Enter a two-letter country code, such as US or CA.";
  if (!errors.email) {
    shipping.email = normalizeEmail(shipping.email);
    const parts = shipping.email.split("@");
    const [local, domain] = parts;
    if (parts.length !== 2 || !local || !domain) {
      errors.email = "Enter an email with one @, like name@example.com.";
    } else if (local.length > maxEmailLocalLength) {
      errors.email = `Use ${maxEmailLocalLength} characters or fewer before @.`;
    } else if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local)) {
      errors.email = "Remove spaces or unsupported characters before @.";
    } else if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
      errors.email = "Use single periods between characters before @.";
    } else if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(domain)) {
      errors.email = "Enter a complete email domain, like example.com.";
    }
  }
  if (!errors.phone) {
    shipping.phone = formatPhone(shipping.phone);
    const phone = shipping.phone;
    const digits = phone.replace(/\D/g, "");
    if (!/^\+?[0-9(). -]+$/.test(phone)) {
      errors.phone = "Use digits, spaces, parentheses, or hyphens. Put any + at the start.";
    } else if (phone.startsWith("+") && !/^\+[1-9]/.test(phone)) {
      errors.phone = "Enter the country calling code directly after +.";
    } else if (digits.length < 7 || digits.length > 15) {
      errors.phone = "Enter a complete phone number, including the area code.";
    } else if (shipping.country === "US" && (!phone.startsWith("+") || digits.startsWith("1")) &&
        digits.length !== (phone.startsWith("+") ? 11 : 10)) {
      errors.phone = "Enter all 10 digits, including the area code, like (213) 555-0142.";
    }
  }
  if (shipping.country === "US" && !errors.zip && !/^\d{5}(-\d{4})?$/.test(shipping.zip)) {
    errors.zip = "Enter a 5-digit ZIP code or ZIP+4.";
  }
  return { shipping, errors };
}

const countryCodes = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW";

const countries = new Set(countryCodes.split(" "));

export function stripeParameters(order: ReturnType<typeof validateCheckout>, origin: string) {
  const p = new URLSearchParams({ mode: "payment", customer_email: order.details.email,
    success_url: `${origin}/checkout/confirmation?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${origin}/cart?checkout=cancelled` });
  order.items.forEach((item, index) => {
    const prefix = `line_items[${index}]`;
    p.set(`${prefix}[quantity]`, String(item.quantity));
    p.set(`${prefix}[price_data][currency]`, "usd");
    p.set(`${prefix}[price_data][unit_amount]`, String(unitAmount));
    p.set(`${prefix}[price_data][product_data][name]`, `WAVEDO 520 · Jet Black · ${item.size}`);
    p.set(`${prefix}[price_data][product_data][metadata][size]`, item.size);
  });
  const rate = "shipping_options[0][shipping_rate_data]";
  p.set(`${rate}[type]`, "fixed_amount");
  p.set(`${rate}[fixed_amount][amount]`, String(order.shipping));
  p.set(`${rate}[fixed_amount][currency]`, "usd");
  p.set(`${rate}[display_name]`, order.shipping === 0 ? "Shipping included" : "Standard shipping");
  const prefix = "payment_intent_data[shipping]";
  p.set(`${prefix}[name]`, `${order.details.firstName} ${order.details.lastName}`);
  p.set(`${prefix}[phone]`, order.details.phone);
  for (const [key, field] of Object.entries({line1: "address", line2: "apartment", city: "city", state: "state", postal_code: "zip", country: "country"} as const)) {
    p.set(`${prefix}[address][${key}]`, order.details[field]);
  }
  for (const prefix of ["metadata", "payment_intent_data[metadata]"]) {
    p.set(`${prefix}[items]`, order.items.map(item => `${item.size} x ${item.quantity}`).join(", "));
    p.set(`${prefix}[total_cents]`, String(order.total));
  }
  p.set("metadata[source]", "wavedo_storefront");
  return p;
}
