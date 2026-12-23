class InsufficientStock(Exception):
    pass


def record_movement(conn, movement):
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
