from fastapi import APIRouter, HTTPException
from psycopg.errors import UniqueViolation

import catalog_store
from schemas import EntityId, ProductInput, WarehouseInput

router = APIRouter()


def save_or_raise(save, *args, conflict_message):
    try:
        row = save(*args)
    except UniqueViolation as exc:
        raise HTTPException(409, conflict_message) from exc
    if row is None:
        raise HTTPException(404, "Record not found")
    return row


@router.get("/products", tags=["Products"])
def products():
    return catalog_store.list_products()


@router.post("/products", status_code=201, tags=["Products"])
def add_product(body: ProductInput):
    return save_or_raise(catalog_store.create_product, body.name, body.sku,
                         conflict_message="That SKU already exists")


@router.put("/products/{product_id}", tags=["Products"])
def update_product(product_id: EntityId, body: ProductInput):
    return save_or_raise(catalog_store.update_product, product_id, body.name, body.sku,
                         conflict_message="That SKU already exists")


@router.get("/warehouses", tags=["Warehouses"])
def warehouses():
    return catalog_store.list_warehouses()


@router.post("/warehouses", status_code=201, tags=["Warehouses"])
def add_warehouse(body: WarehouseInput):
    return save_or_raise(catalog_store.create_warehouse, body.name,
                         conflict_message="That warehouse name already exists")


@router.put("/warehouses/{warehouse_id}", tags=["Warehouses"])
def update_warehouse(warehouse_id: EntityId, body: WarehouseInput):
    return save_or_raise(catalog_store.update_warehouse, warehouse_id, body.name,
                         conflict_message="That warehouse name already exists")
