def low_stock_alerts(stock_rows):
    """Return the current alerts, derived from committed inventory balances."""
    return [row for row in stock_rows if row["quantity"] <= row["reorder_level"]]
