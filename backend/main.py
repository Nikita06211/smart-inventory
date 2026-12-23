from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Path
from psycopg.errors import ForeignKeyViolation, UniqueViolation
from pydantic import BaseModel, Field, StringConstraints

from alerts import low_stock_alerts
from db import connect
from inventory import InsufficientStock, record_movement

app = FastAPI(title="Smart Inventory")

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
EntityId = Annotated[int, Path(ge=1, le=2_147_483_647)]


class WarehouseInput(BaseModel):
    name: Text


class ProductInput(WarehouseInput):
    sku: Text


class MovementInput(BaseModel):
    product_id: int = Field(gt=0, le=2_147_483_647)
    warehouse_id: int = Field(gt=0, le=2_147_483_647)
    direction: Literal["in", "out"]
    quantity: int = Field(gt=0, le=2_147_483_647)


class ReorderInput(BaseModel):
    reorder_level: int = Field(ge=0, le=2_147_483_647)


def fetch_all(query):
    with connect() as conn:
        return conn.execute(query).fetchall()


def save_one(query, params, conflict_message):
    try:
        with connect() as conn:
            row = conn.execute(query, params).fetchone()
            if row is None:
                raise HTTPException(404, "Record not found")
            return row
    except UniqueViolation as exc:
        raise HTTPException(409, conflict_message) from exc


@app.get("/api/products")
def products():
    return fetch_all("SELECT id, name, sku FROM products ORDER BY name, id")


@app.post("/api/products", status_code=201)
def add_product(body: ProductInput):
    return save_one(
        "INSERT INTO products (name, sku) VALUES (%s, %s) RETURNING id, name, sku",
        (body.name, body.sku),
        "That SKU already exists",
    )


@app.put("/api/products/{product_id}")
def update_product(product_id: EntityId, body: ProductInput):
    return save_one(
        "UPDATE products SET name = %s, sku = %s WHERE id = %s RETURNING id, name, sku",
        (body.name, body.sku, product_id),
        "That SKU already exists",
    )


@app.get("/api/warehouses")
def warehouses():
    return fetch_all("SELECT id, name FROM warehouses ORDER BY name, id")


@app.post("/api/warehouses", status_code=201)
def add_warehouse(body: WarehouseInput):
    return save_one(
        "INSERT INTO warehouses (name) VALUES (%s) RETURNING id, name",
        (body.name,),
        "That warehouse name already exists",
    )


@app.put("/api/warehouses/{warehouse_id}")
def update_warehouse(warehouse_id: EntityId, body: WarehouseInput):
    return save_one(
        "UPDATE warehouses SET name = %s WHERE id = %s RETURNING id, name",
        (body.name, warehouse_id),
        "That warehouse name already exists",
    )


MOVEMENTS_QUERY = """
    SELECT m.*, p.name AS product_name, p.sku, w.name AS warehouse_name
    FROM stock_movements m
    JOIN products p ON p.id = m.product_id
    JOIN warehouses w ON w.id = m.warehouse_id
    ORDER BY m.id DESC
"""


@app.get("/api/movements")
def movements():
    return fetch_all(MOVEMENTS_QUERY + " LIMIT 100")


@app.post("/api/movements", status_code=201)
def add_movement(body: MovementInput):
    try:
        with connect() as conn:
            return record_movement(conn, body)
    except InsufficientStock as exc:
        raise HTTPException(409, "Not enough stock in this warehouse") from exc
    except ForeignKeyViolation as exc:
        raise HTTPException(404, "Product or warehouse not found") from exc


@app.put("/api/stock/{product_id}/{warehouse_id}/reorder-level")
def update_reorder_level(product_id: EntityId, warehouse_id: EntityId, body: ReorderInput):
    with connect() as conn:
        row = conn.execute(
            """UPDATE inventory SET reorder_level = %s
               WHERE product_id = %s AND warehouse_id = %s RETURNING reorder_level""",
            (body.reorder_level, product_id, warehouse_id),
        ).fetchone()
        if row is None:
            raise HTTPException(404, "Stock record not found")
        return row


@app.get("/api/dashboard")
def dashboard():
    with connect() as conn:
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        stock = conn.execute(
            """SELECT i.*, p.name AS product_name, p.sku, w.name AS warehouse_name
               FROM inventory i
               JOIN products p ON p.id = i.product_id
               JOIN warehouses w ON w.id = i.warehouse_id
               ORDER BY p.name, w.name, i.product_id, i.warehouse_id"""
        ).fetchall()
        recent = conn.execute(MOVEMENTS_QUERY + " LIMIT 5").fetchall()
    return {"stock": stock, "alerts": low_stock_alerts(stock), "recent_movements": recent}
