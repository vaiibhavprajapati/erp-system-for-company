from datetime import date, datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission
from app.models.finance import Invoice, Vendor
from app.models.operations import Product, PurchaseOrder, StockMovement
from app.schemas.erp import PurchaseOrderCreate

router = APIRouter(prefix="/procurement", tags=["Procurement"])


@router.get("/orders")
def list_purchase_orders(ctx: TenantContext = Depends(require_permission("procurement:read")), db: Session = Depends(get_db)):
    rows = db.query(PurchaseOrder).filter(PurchaseOrder.company_id == ctx.company_id, PurchaseOrder.is_deleted.is_(False)).order_by(PurchaseOrder.id.desc()).all()
    vendors = {v.id: v.name for v in db.query(Vendor).filter(Vendor.company_id == ctx.company_id).all()}
    return [
        {
            "id": po.id,
            "po_number": po.po_number,
            "vendor_id": po.vendor_id,
            "vendor_name": vendors.get(po.vendor_id, "Vendor"),
            "items": po.items,
            "total_amount": float(po.total_amount),
            "status": po.status,
            "expected_delivery_date": po.expected_delivery_date,
            "delivered_at": po.delivered_at,
            "notes": po.notes,
        }
        for po in rows
    ]


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_purchase_order(payload: PurchaseOrderCreate, ctx: TenantContext = Depends(require_permission("procurement:write")), db: Session = Depends(get_db)):
    vendor = db.query(Vendor).filter(Vendor.id == payload.vendor_id, Vendor.company_id == ctx.company_id).first()
    if not vendor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found")

    total = sum(float(i.get("quantity", 1)) * float(i.get("unit_cost", 0)) for i in payload.items)
    count = db.query(PurchaseOrder).filter(PurchaseOrder.company_id == ctx.company_id).count()
    po_num = f"PO-{ctx.company_id}-{count + 5001}"
    po = PurchaseOrder(
        company_id=ctx.company_id,
        po_number=po_num,
        vendor_id=vendor.id,
        requested_by_user_id=ctx.user.id,
        items=payload.items,
        total_amount=round(total, 2),
        status="pending_approval",
        expected_delivery_date=payload.expected_delivery_date,
        notes=payload.notes,
    )
    db.add(po)
    record_audit(db, action="po_requested", resource_type="purchase_order", company_id=ctx.company_id, user_id=ctx.user.id, details={"po_number": po_num, "total": total})
    db.commit()
    db.refresh(po)
    return {"id": po.id, "po_number": po.po_number, "status": po.status, "total_amount": float(po.total_amount)}


@router.post("/orders/{po_id}/approve")
def approve_purchase_order(po_id: int, decision: str = "approved", ctx: TenantContext = Depends(require_permission("procurement:approve")), db: Session = Depends(get_db)):
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id, PurchaseOrder.company_id == ctx.company_id).first()
    if not po:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found")
    if decision not in ("approved", "rejected"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="decision must be approved or rejected")
    po.status = "ordered" if decision == "approved" else "rejected"
    po.approved_by_user_id = ctx.user.id
    record_audit(db, action=f"po_{decision}", resource_type="purchase_order", resource_id=po.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    return {"id": po.id, "po_number": po.po_number, "status": po.status}


@router.post("/orders/{po_id}/deliver")
def mark_po_delivered(po_id: int, ctx: TenantContext = Depends(require_permission("procurement:write")), db: Session = Depends(get_db)):
    po = db.query(PurchaseOrder).filter(PurchaseOrder.id == po_id, PurchaseOrder.company_id == ctx.company_id).first()
    if not po:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found")
    if po.status == "delivered":
        return {"id": po.id, "status": "delivered"}

    po.status = "delivered"
    po.delivered_at = datetime.now(timezone.utc)

    # Automatically update inventory stock & create AP supplier invoice
    for item in po.items:
        pid = item.get("product_id")
        qty = int(item.get("quantity", 0))
        if pid and qty > 0:
            prod = db.query(Product).filter(Product.id == pid, Product.company_id == ctx.company_id).first()
            if prod:
                prod.current_stock += qty
                db.add(
                    StockMovement(
                        company_id=ctx.company_id,
                        product_id=prod.id,
                        warehouse_id=prod.warehouse_id,
                        movement_type="in",
                        quantity=qty,
                        reference=po.po_number,
                        notes="PO delivery receipt",
                        performed_by_user_id=ctx.user.id,
                    )
                )

    inv_count = db.query(Invoice).filter(Invoice.company_id == ctx.company_id).count()
    db.add(
        Invoice(
            company_id=ctx.company_id,
            invoice_number=f"AP-{ctx.company_id}-{inv_count + 2001}",
            invoice_type="payable",
            vendor_id=po.vendor_id,
            issue_date=date.today(),
            due_date=date.today(),
            subtotal=float(po.total_amount),
            tax_amount=0.0,
            total_amount=float(po.total_amount),
            status="pending",
            line_items=po.items,
            notes=f"Supplier invoice for {po.po_number}",
        )
    )
    record_audit(db, action="po_delivered", resource_type="purchase_order", resource_id=po.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    return {"id": po.id, "status": po.status, "inventory_updated": True}
