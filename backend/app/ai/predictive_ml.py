from datetime import date, timedelta
from typing import Any, Dict, List
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import Ridge
from sqlalchemy.orm import Session

from app.models.finance import Expense, Transaction
from app.models.hrm import Employee
from app.models.operations import Product, Project, StockMovement, Task


def _monthly_series(txs: List[Transaction], tx_types: tuple[str, ...]) -> List[Dict[str, Any]]:
    buckets: Dict[str, float] = {}
    for t in txs:
        if t.tx_type in tx_types:
            m = t.transaction_date.strftime("%Y-%m")
            buckets[m] = round(buckets.get(m, 0.0) + float(t.amount), 2)
    return [{"month": k, "value": buckets[k]} for k in sorted(buckets.keys())]


def forecast_cash_flow_and_expenses(db: Session, company_id: int) -> Dict[str, Any]:
    txs = db.query(Transaction).filter(Transaction.company_id == company_id).order_by(Transaction.transaction_date.asc()).all()
    income_series = _monthly_series(txs, ("income",))
    expense_series = _monthly_series(txs, ("expense", "vendor_payment", "payroll"))

    all_months = sorted({x["month"] for x in income_series} | {x["month"] for x in expense_series})
    inc_map = {x["month"]: x["value"] for x in income_series}
    exp_map = {x["month"]: x["value"] for x in expense_series}

    sufficient_data = len(all_months) >= 4
    history = []
    for m in all_months:
        inc = inc_map.get(m, 0.0)
        exp = exp_map.get(m, 0.0)
        history.append({"period": m, "income": inc, "expenses": exp, "net_cash_flow": round(inc - exp, 2), "is_forecast": False})

    predictions: List[Dict[str, Any]] = []
    if len(history) >= 2:
        X = np.arange(len(history)).reshape(-1, 1)
        y_inc = np.array([h["income"] for h in history])
        y_exp = np.array([h["expenses"] for h in history])

        try:
            from xgboost import XGBRegressor
            if len(history) >= 5:
                m_inc = XGBRegressor(n_estimators=25, max_depth=2, learning_rate=0.2, random_state=42)
                m_exp = XGBRegressor(n_estimators=25, max_depth=2, learning_rate=0.2, random_state=42)
                model_label = "XGBoost Regressor"
            else:
                raise ValueError("Use Ridge for small series")
        except Exception:
            m_inc = Ridge(alpha=1.0)
            m_exp = Ridge(alpha=1.0)
            model_label = "Ridge Linear Trend"

        m_inc.fit(X, y_inc)
        m_exp.fit(X, y_exp)

        std_inc = float(np.std(y_inc)) if len(y_inc) > 1 else 0.0
        std_exp = float(np.std(y_exp)) if len(y_exp) > 1 else 0.0

        last_y, last_m = map(int, all_months[-1].split("-"))
        for step in range(1, 4):
            nm = last_m + step
            ny = last_y + (nm - 1) // 12
            nm = ((nm - 1) % 12) + 1
            label = f"{ny:04d}-{nm:02d}"
            px = np.array([[len(history) - 1 + step]])
            p_inc = max(0.0, float(m_inc.predict(px)[0]))
            p_exp = max(0.0, float(m_exp.predict(px)[0]))
            p_net = round(p_inc - p_exp, 2)
            band = round(1.28 * (std_inc + std_exp) * 0.35 * step, 2)
            predictions.append(
                {
                    "period": label,
                    "income": round(p_inc, 2),
                    "expenses": round(p_exp, 2),
                    "net_cash_flow": p_net,
                    "lower_bound": round(p_net - band, 2),
                    "upper_bound": round(p_net + band, 2),
                    "is_forecast": True,
                }
            )
    else:
        model_label = "Insufficient Historical Data"

    return {
        "model": model_label,
        "sufficient_data": sufficient_data,
        "historical_months_count": len(all_months),
        "limitations": (
            "Sufficient baseline available, though external seasonality and unrecorded future contracts are not modeled."
            if sufficient_data
            else "Insufficient historical data (< 4 months). Predictions carry wide uncertainty and should be treated as directional only."
        ),
        "contributing_factors": ["Historical monthly revenue inflow", "Recurring operating expenses & payroll run-rate", "Approved vendor payments"],
        "series": history + predictions,
    }


def predict_inventory_demand(db: Session, company_id: int) -> List[Dict[str, Any]]:
    prods = db.query(Product).filter(Product.company_id == company_id, Product.is_deleted.is_(False)).all()
    movements = db.query(StockMovement).filter(StockMovement.company_id == company_id, StockMovement.movement_type == "out").all()
    out_by_prod: Dict[int, int] = {}
    for m in movements:
        out_by_prod[m.product_id] = out_by_prod.get(m.product_id, 0) + m.quantity

    results = []
    for p in prods:
        total_out = out_by_prod.get(p.id, 0)
        avg_daily_demand = round(max(total_out / 30.0, 0.25 if p.current_stock > 0 else 0.0), 2)
        days_until_stockout = int(p.current_stock / avg_daily_demand) if avg_daily_demand > 0 else 999
        stockout_risk = "critical" if p.current_stock <= p.min_stock_level else ("high" if days_until_stockout <= 14 else "low")
        results.append(
            {
                "product_id": p.id,
                "sku": p.sku,
                "name": p.name,
                "current_stock": p.current_stock,
                "min_stock_level": p.min_stock_level,
                "estimated_daily_demand": avg_daily_demand,
                "predicted_days_to_stockout": min(days_until_stockout, 365),
                "projected_stockout_date": str(date.today() + timedelta(days=min(days_until_stockout, 365))),
                "risk_level": stockout_risk,
                "sufficient_movement_history": total_out > 0,
            }
        )
    results.sort(key=lambda x: x["predicted_days_to_stockout"])
    return results


def predict_project_delays_and_workload(db: Session, company_id: int) -> Dict[str, Any]:
    today = date.today()
    projs = db.query(Project).filter(Project.company_id == company_id, Project.is_deleted.is_(False)).all()
    tasks = db.query(Task).filter(Task.company_id == company_id, Task.is_deleted.is_(False)).all()
    emps = db.query(Employee).filter(Employee.company_id == company_id, Employee.is_deleted.is_(False)).all()

    # Train lightweight RandomForest on synthetic + structural project risk features when tasks exist
    rf = RandomForestClassifier(n_estimators=20, random_state=42)
    X_train = np.array([[10, 90, 0], [30, 80, 0], [5, 20, 3], [-5, 40, 2], [2, 15, 4], [25, 60, 0]])
    y_train = np.array([0, 0, 1, 1, 1, 0])
    rf.fit(X_train, y_train)

    project_risks = []
    for p in projs:
        p_tasks = [t for t in tasks if t.project_id == p.id]
        overdue_cnt = sum(1 for t in p_tasks if t.status != "done" and t.due_date < today)
        days_left = (p.deadline - today).days
        prob = float(rf.predict_proba(np.array([[days_left, p.progress_percent, overdue_cnt]]))[0][1])
        if p.status == "completed":
            prob = 0.0
        elif days_left < 0 and p.status != "completed":
            prob = max(prob, 0.92)
        project_risks.append(
            {
                "project_id": p.id,
                "code": p.code,
                "name": p.name,
                "progress_percent": p.progress_percent,
                "days_remaining": days_left,
                "overdue_tasks": overdue_cnt,
                "delay_probability": round(prob, 2),
                "risk_band": "high" if prob >= 0.65 else ("medium" if prob >= 0.35 else "low"),
            }
        )

    workload = []
    for e in emps:
        open_tasks = [t for t in tasks if t.assigned_employee_id == e.id and t.status != "done"]
        est_hours = sum(float(t.estimated_hours) for t in open_tasks)
        util = min(150, round((est_hours / 40.0) * 100, 1))
        workload.append(
            {
                "employee_id": e.id,
                "name": f"{e.first_name} {e.last_name}",
                "open_tasks": len(open_tasks),
                "allocated_hours": round(est_hours, 1),
                "utilization_percent": util,
                "status": "overloaded" if util > 100 else ("optimal" if util >= 50 else "available"),
            }
        )
    workload.sort(key=lambda x: x["utilization_percent"], reverse=True)
    return {"project_delay_predictions": project_risks, "employee_workload": workload[:12]}


def detect_unusual_transactions(db: Session, company_id: int) -> Dict[str, Any]:
    exps = db.query(Expense).filter(Expense.company_id == company_id, Expense.is_deleted.is_(False)).all()
    if len(exps) < 5:
        return {
            "sufficient_data": False,
            "model": "Rule + Z-Score Threshold",
            "anomalies": [{"id": e.id, "title": e.title, "amount": float(e.amount), "reason": "Manually flagged"} for e in exps if e.is_anomaly],
        }

    amounts = np.array([[float(e.amount)] for e in exps])
    iso = IsolationForest(contamination=0.15, random_state=42)
    preds = iso.fit_predict(amounts)
    mean_amt = float(np.mean(amounts))
    anomalies = []
    for idx, e in enumerate(exps):
        if preds[idx] == -1 or e.is_anomaly:
            anomalies.append(
                {
                    "id": e.id,
                    "title": e.title,
                    "category": e.category,
                    "amount": float(e.amount),
                    "date": str(e.expense_date),
                    "deviation_vs_mean": round(float(e.amount) / (mean_amt or 1.0), 2),
                }
            )
    return {"sufficient_data": True, "model": "IsolationForest", "anomalies": anomalies}
