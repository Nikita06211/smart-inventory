import db

MOVEMENTS_QUERY = """
    SELECT m.*, p.name AS product_name, p.sku, w.name AS warehouse_name
    FROM stock_movements m
    JOIN products p ON p.id = m.product_id
    JOIN warehouses w ON w.id = m.warehouse_id
    ORDER BY m.id DESC
    LIMIT %s
"""


class InsufficientStock(Exception):
    pass


def list_movements():
    with db.connect() as conn:
        return conn.execute(MOVEMENTS_QUERY, (100,)).fetchall()


def set_reorder_level(product_id, warehouse_id, reorder_level):
    with db.connect() as conn:
        return conn.execute(
            """UPDATE inventory SET reorder_level = %s
               WHERE product_id = %s AND warehouse_id = %s RETURNING reorder_level""",
            (reorder_level, product_id, warehouse_id),
        ).fetchone()


def dashboard_snapshot():
    with db.connect() as conn:
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        stock = conn.execute(
            """SELECT i.*, p.name AS product_name, p.sku, w.name AS warehouse_name
               FROM inventory i
               JOIN products p ON p.id = i.product_id
               JOIN warehouses w ON w.id = i.warehouse_id
               ORDER BY p.name, w.name, i.product_id, i.warehouse_id"""
        ).fetchall()
        recent = conn.execute(MOVEMENTS_QUERY, (5,)).fetchall()
    return stock, recent


def record_movement(movement):
    with db.connect() as conn:
        return _record_movement(conn, movement)


def _record_movement(conn, movement):
    key = (movement.product_id, movement.warehouse_id)
    conn.execute(
        """INSERT INTO inventory (product_id, warehouse_id) VALUES (%s, %s)
           ON CONFLICT (product_id, warehouse_id) DO NOTHING""",
        key,
    )
    stock = conn.execute(
        """SELECT quantity FROM inventory
           WHERE product_id = %s AND warehouse_id = %s FOR UPDATE""",
        key,
    ).fetchone()
    delta = movement.quantity if movement.direction == "in" else -movement.quantity
    new_balance = stock["quantity"] + delta
    if new_balance < 0:
        raise InsufficientStock

    conn.execute(
        """UPDATE inventory SET quantity = %s
           WHERE product_id = %s AND warehouse_id = %s""",
        (new_balance, *key),
    )
    return conn.execute(
        """INSERT INTO stock_movements
            (product_id, warehouse_id, direction, quantity, balance_after)
           VALUES (%s, %s, %s, %s, %s)
           RETURNING id, product_id, warehouse_id, direction, quantity, balance_after, created_at""",
        (*key, movement.direction, movement.quantity, new_balance),
    ).fetchone()
