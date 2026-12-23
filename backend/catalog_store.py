import db


def list_products():
    with db.connect() as conn:
        return conn.execute("SELECT id, name, sku FROM products ORDER BY name, id").fetchall()


def create_product(name, sku):
    with db.connect() as conn:
        return conn.execute(
            "INSERT INTO products (name, sku) VALUES (%s, %s) RETURNING id, name, sku",
            (name, sku),
        ).fetchone()


def update_product(product_id, name, sku):
    with db.connect() as conn:
        return conn.execute(
            "UPDATE products SET name = %s, sku = %s WHERE id = %s RETURNING id, name, sku",
            (name, sku, product_id),
        ).fetchone()


def list_warehouses():
    with db.connect() as conn:
        return conn.execute("SELECT id, name FROM warehouses ORDER BY name, id").fetchall()


def create_warehouse(name):
    with db.connect() as conn:
        return conn.execute(
            "INSERT INTO warehouses (name) VALUES (%s) RETURNING id, name",
            (name,),
        ).fetchone()


def update_warehouse(warehouse_id, name):
    with db.connect() as conn:
        return conn.execute(
            "UPDATE warehouses SET name = %s WHERE id = %s RETURNING id, name",
            (name, warehouse_id),
        ).fetchone()
