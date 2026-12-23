from fastapi import APIRouter, HTTPException
from psycopg.errors import ForeignKeyViolation

import inventory
from schemas import EntityId, MovementInput, ReorderInput

router = APIRouter(tags=["Stock"])


@router.get("/movements")
def movements():
    return inventory.list_movements()


@router.post("/movements", status_code=201)
def add_movement(body: MovementInput):
    try:
        return inventory.record_movement(body)
    except inventory.InsufficientStock as exc:
        raise HTTPException(409, "Not enough stock in this warehouse") from exc
    except ForeignKeyViolation as exc:
        raise HTTPException(404, "Product or warehouse not found") from exc


@router.put("/stock/{product_id}/{warehouse_id}/reorder-level")
def update_reorder_level(product_id: EntityId, warehouse_id: EntityId, body: ReorderInput):
    row = inventory.set_reorder_level(product_id, warehouse_id, body.reorder_level)
    if row is None:
        raise HTTPException(404, "Stock record not found")
    return row
