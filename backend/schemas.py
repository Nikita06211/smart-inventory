from typing import Annotated, Literal

from fastapi import Path
from pydantic import BaseModel, Field, StringConstraints

MAX_INT = 2_147_483_647
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
EntityId = Annotated[int, Path(ge=1, le=MAX_INT)]


class WarehouseInput(BaseModel):
    name: Text


class ProductInput(BaseModel):
    name: Text
    sku: Text


class MovementInput(BaseModel):
    product_id: int = Field(gt=0, le=MAX_INT)
    warehouse_id: int = Field(gt=0, le=MAX_INT)
    direction: Literal["in", "out"]
    quantity: int = Field(gt=0, le=MAX_INT)


class ReorderInput(BaseModel):
    reorder_level: int = Field(ge=0, le=MAX_INT)
