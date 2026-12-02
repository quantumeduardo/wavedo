CREATE TABLE inventory (
  sku text PRIMARY KEY,
  product_name text NOT NULL,
  size text NOT NULL CHECK (size IN ('XS', 'S', 'M', 'L', 'XL', 'XXL')),
  quantity_on_hand integer NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO inventory (sku, product_name, size)
SELECT 'WAVEDO-520-JET-BLACK-' || size, 'WAVEDO 520 · Jet Black', size
FROM unnest(ARRAY['XS', 'S', 'M', 'L', 'XL', 'XXL']) AS sizes(size);

CREATE TABLE orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  stripe_checkout_session_id text NOT NULL UNIQUE,
  stripe_payment_intent_id text NOT NULL UNIQUE,
  currency text NOT NULL CHECK (currency ~ '^[a-z]{3}$'),
  subtotal_cents integer NOT NULL CHECK (subtotal_cents >= 0),
  shipping_cents integer NOT NULL CHECK (shipping_cents >= 0),
  tax_cents integer NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
  discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents integer NOT NULL CHECK (total_cents >= 0),
  paid_at timestamptz NOT NULL,
  fulfillment_status text NOT NULL DEFAULT 'unfulfilled'
    CHECK (fulfillment_status IN ('unfulfilled', 'shipped', 'cancelled')),
  tracking_number text,
  shipped_at timestamptz,
  CHECK (total_cents = subtotal_cents::bigint + shipping_cents + tax_cents - discount_cents),
  CHECK (fulfillment_status <> 'shipped' OR shipped_at IS NOT NULL)
);

CREATE INDEX orders_fulfillment_queue ON orders (fulfillment_status, paid_at);

CREATE TABLE order_items (
  order_id bigint NOT NULL REFERENCES orders (id),
  sku text NOT NULL REFERENCES inventory (sku),
  description text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_amount_cents integer NOT NULL CHECK (unit_amount_cents >= 0),
  PRIMARY KEY (order_id, sku)
);
