from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission
from app.models.operations import Product, StockMovement, Warehouse
from app.schemas.erp import ProductCreate, StockMovementCreate, WarehouseCreate

router = APIRouter(prefix="/inventory", tags=["Inventory Management"])


@router.get("/warehouses")
def list_warehouses(ctx: TenantContext = Depends(require_permission("inventory:read")), db: Session = Depends(get_db)):
    rows = db.query(Warehouse).filter(Warehouse.company_id == ctx.company_id).all()
    return [{"id": w.id, "name": w.name, "code": w.code, "location": w.location, "capacity_units": w.capacity_units} for w in rows]


@router.post("/warehouses", status_code=status.HTTP_201_CREATED)
def create_warehouse(payload: WarehouseCreate, ctx: TenantContext = Depends(require_permission("inventory:write")), db: Session = Depends(get_db)):
    row = Warehouse(company_id=ctx.company_id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "code": row.code}


@router.get("/products")
def list_products(
    low_stock_only: bool = False,
    ctx: TenantContext = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    rows = db.query(Product).filter(Product.company_id == ctx.company_id, Product.is_deleted.is_(False)).all()
    if low_stock_only:
        rows = [p for p in rows if p.current_stock <= p.min_stock_level]
    whs = {w.id: w.name for w in db.query(Warehouse).filter(Warehouse.company_id == ctx.company_id).all()}
    return [
        {
            "id": p.id,
            "sku": p.sku,
            "name": p.name,
            "category": p.category,
            "unit": p.unit,
            "unit_cost": float(p.unit_cost),
            "selling_price": float(p.selling_price),
            "current_stock": p.current_stock,
            "min_stock_level": p.min_stock_level,
            "reorder_quantity": p.reorder_quantity,
            "is_low_stock": p.current_stock <= p.min_stock_level,
            "valuation": round(float(p.unit_cost) * p.current_stock, 2),
            "warehouse_id": p.warehouse_id,
            "warehouse_name": whs.get(p.warehouse_id, "Main Warehouse"),
            "preferred_vendor_id": p.preferred_vendor_id,
        }
        for p in rows
    ]


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(payload: ProductCreate, ctx: TenantContext = Depends(require_permission("inventory:write")), db: Session = Depends(get_db)):
    row = Product(company_id=ctx.company_id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "sku": row.sku, "name": row.name, "current_stock": row.current_stock}


@router.get("/movements")
def list_movements(ctx: TenantContext = Depends(require_permission("inventory:read")), db: Session = Depends(get_db)):
    rows = db.query(StockMovement).filter(StockMovement.company_id == ctx.company_id).order_by(StockMovement.id.desc()).limit(100).all()
    prods = {p.id: p.name for p in db.query(Product).filter(Product.company_id == ctx.company_id).all()}
    return [
        {
            "id": m.id,
            "product_id": m.product_id,
            "product_name": prods.get(m.product_id, "Product"),
            "movement_type": m.movement_type,
            "quantity": m.quantity,
            "reference": m.reference,
            "notes": m.notes,
            "created_at": m.created_at,
        }
        for m in rows
    ]


@router.post("/movements", status_code=status.HTTP_201_CREATED)
def record_stock_movement(payload: StockMovementCreate, ctx: TenantContext = Depends(require_permission("inventory:write")), db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.id == payload.product_id, Product.company_id == ctx.company_id).first()
    if not prod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    if payload.movement_type == "in":
        prod.current_stock += payload.quantity
    elif payload.movement_type == "out":
        if prod.current_stock < payload.quantity:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Insufficient stock available")
        prod.current_stock -= payload.quantity
    elif payload.movement_type == "adjustment":
        prod.current_stock = payload.quantity

    mv = StockMovement(
        company_id=ctx.company_id,
        product_id=prod.id,
        warehouse_id=payload.warehouse_id or prod.warehouse_id,
        movement_type=payload.movement_type,
        quantity=payload.quantity,
        reference=payload.reference,
        notes=payload.notes,
        performed_by_user_id=ctx.user.id,
    )
    db.add(mv)
    record_audit(db, action="stock_movement", resource_type="product", resource_id=prod.id, company_id=ctx.company_id, user_id=ctx.user.id, details={"type": payload.movement_type, "qty": payload.quantity})
    db.commit()
    return {"id": mv.id, "product_id": prod.id, "new_stock": prod.current_stock, "is_low_stock": prod.current_stock <= prod.min_stock_level}


@router.get("/valuation")
def inventory_valuation(ctx: TenantContext = Depends(require_permission("inventory:read")), db: Session = Depends(get_db)):
    prods = db.query(Product).filter(Product.company_id == ctx.company_id, Product.is_deleted.is_(False)).all()
    total_value = round(sum(float(p.unit_cost) * p.current_stock for p in prods), 2)
    low_stock = [p.name for p in prods if p.current_stock <= p.min_stock_level]
    return {
        "total_skus": len(prods),
        "total_units": sum(p.current_stock for p in prods),
        "total_valuation": total_value,
        "low_stock_count": len(low_stock),
        "low_stock_items": low_stock,
    }
