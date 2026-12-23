BEGIN;

CREATE TABLE IF NOT EXISTS products (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (length(trim(name)) > 0),
    sku text NOT NULL UNIQUE CHECK (length(trim(sku)) > 0)
);

CREATE TABLE IF NOT EXISTS warehouses (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (length(trim(name)) > 0)
);

CREATE TABLE IF NOT EXISTS inventory (
    product_id integer REFERENCES products(id),
    warehouse_id integer REFERENCES warehouses(id),
    quantity bigint NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    reorder_level integer NOT NULL DEFAULT 10 CHECK (reorder_level >= 0),
    PRIMARY KEY (product_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id integer NOT NULL,
    warehouse_id integer NOT NULL,
    direction text NOT NULL CHECK (direction IN ('in', 'out')),
    quantity integer NOT NULL CHECK (quantity > 0),
    balance_after bigint NOT NULL CHECK (balance_after >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (product_id, warehouse_id) REFERENCES inventory(product_id, warehouse_id)
);

COMMIT;
