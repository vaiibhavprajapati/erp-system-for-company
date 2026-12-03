from datetime import date, datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.ai.monitoring import run_proactive_monitoring
from app.ai.policy_engine import analyze_company_policies
from app.ai.rag_engine import index_document_version
from app.core.database import Base, SessionLocal, engine
from app.core.rbac import ensure_platform_super_admin_role, provision_company_roles, seed_global_permissions
from app.core.security import hash_password
from app.core.storage import storage_service
from app.models.ai_docs import Document, DocumentVersion
from app.models.auth import User
from app.models.finance import Budget, Customer, Expense, Invoice, Transaction, Vendor
from app.models.hrm import (
    Attendance,
    Department,
    Designation,
    Employee,
    LeaveBalance,
    LeaveRequest,
    Payroll,
    SalaryStructure,
)
from app.models.operations import (
    Candidate,
    JobOpening,
    Product,
    Project,
    PurchaseOrder,
    StockMovement,
    Task,
    Warehouse,
)
from app.models.saas import Branch, Company
from app.services.saas_service import create_trial_subscription, seed_subscription_plans
from app.services.workflow_engine import ensure_company_workflows


def seed_database(db: Session) -> None:
    if db.query(Company).first():
        return

    seed_global_permissions(db)
    super_role = ensure_platform_super_admin_role(db)
    seed_subscription_plans(db)

    # Platform Super Admin
    db.add(
        User(
            company_id=None,
            role_id=super_role.id,
            email="superadmin@nexora.ai",
            full_name="Elena Rostova (Platform Admin)",
            password_hash=hash_password("NexoraAdmin#2026"),
            is_active=True,
            is_email_verified=True,
            is_super_admin=True,
        )
    )

    # Tenant 1: Apex Precision Manufacturing
    c1 = Company(
        name="Apex Precision Manufacturing",
        slug="apex-manufacturing",
        industry="Manufacturing",
        tax_id="US-94-882104",
        currency="USD",
        email="ops@apexmfg.com",
    )
    db.add(c1)
    db.flush()
    create_trial_subscription(db, c1.id, "growth", "monthly")
    b1 = Branch(company_id=c1.id, name="Detroit Plant & HQ", code="HQ-DET", city="Detroit", country="USA", is_headquarters=True)
    db.add(b1)
    db.flush()

    roles1 = provision_company_roles(db, c1.id)
    demo_pw = hash_password("NexoraDemo#2026")

    owner1 = User(company_id=c1.id, role_id=roles1["company_owner"].id, email="owner@apexmfg.com", full_name="Marcus Vance", password_hash=demo_pw, is_email_verified=True)
    hr1 = User(company_id=c1.id, role_id=roles1["hr_manager"].id, email="hr@apexmfg.com", full_name="Sophia Chen", password_hash=demo_pw, is_email_verified=True)
    fin1 = User(company_id=c1.id, role_id=roles1["finance_manager"].id, email="finance@apexmfg.com", full_name="David Patel", password_hash=demo_pw, is_email_verified=True)
    proc1 = User(company_id=c1.id, role_id=roles1["procurement_manager"].id, email="procurement@apexmfg.com", full_name="Liam O'Connor", password_hash=demo_pw, is_email_verified=True)
    pm1 = User(company_id=c1.id, role_id=roles1["project_manager"].id, email="pm@apexmfg.com", full_name="Aria Morales", password_hash=demo_pw, is_email_verified=True)
    emp_user1 = User(company_id=c1.id, role_id=roles1["employee"].id, email="employee@apexmfg.com", full_name="Noah Brooks", password_hash=demo_pw, is_email_verified=True)
    db.add_all([owner1, hr1, fin1, proc1, pm1, emp_user1])
    db.flush()

    # Departments & Designations
    d_eng = Department(company_id=c1.id, name="Engineering & R&D", code="ENG", description="Product design and automation")
    d_ops = Department(company_id=c1.id, name="Manufacturing Ops", code="OPS", description="Assembly and quality control")
    d_fin = Department(company_id=c1.id, name="Finance & Legal", code="FIN", description="Accounting and compliance")
    d_hr = Department(company_id=c1.id, name="People & HR", code="HR", description="Talent, payroll, and employee relations")
    db.add_all([d_eng, d_ops, d_fin, d_hr])
    db.flush()

    des_ceo = Designation(company_id=c1.id, title="Chief Executive Officer", level="Executive", department_id=d_ops.id)
    des_mgr = Designation(company_id=c1.id, title="Department Lead", level="Senior", department_id=d_eng.id)
    des_eng = Designation(company_id=c1.id, title="Senior Systems Engineer", level="Senior", department_id=d_eng.id)
    des_anl = Designation(company_id=c1.id, title="Financial Analyst", level="Mid", department_id=d_fin.id)
    db.add_all([des_ceo, des_mgr, des_eng, des_anl])
    db.flush()

    e_owner = Employee(company_id=c1.id, user_id=owner1.id, branch_id=b1.id, department_id=d_ops.id, designation_id=des_ceo.id, employee_code="EMP-0001", first_name="Marcus", last_name="Vance", email="owner@apexmfg.com", status="active", documents_complete=True, hire_date=date(2023, 1, 15))
    db.add(e_owner)
    db.flush()

    e_hr = Employee(company_id=c1.id, user_id=hr1.id, branch_id=b1.id, department_id=d_hr.id, designation_id=des_mgr.id, manager_id=e_owner.id, employee_code="EMP-0002", first_name="Sophia", last_name="Chen", email="hr@apexmfg.com", status="active", documents_complete=True, hire_date=date(2023, 4, 1))
    e_fin = Employee(company_id=c1.id, user_id=fin1.id, branch_id=b1.id, department_id=d_fin.id, designation_id=des_mgr.id, manager_id=e_owner.id, employee_code="EMP-0003", first_name="David", last_name="Patel", email="finance@apexmfg.com", status="active", documents_complete=True, hire_date=date(2023, 6, 10))
    e_pm = Employee(company_id=c1.id, user_id=pm1.id, branch_id=b1.id, department_id=d_eng.id, designation_id=des_mgr.id, manager_id=e_owner.id, employee_code="EMP-0004", first_name="Aria", last_name="Morales", email="pm@apexmfg.com", status="active", documents_complete=True, hire_date=date(2024, 2, 12))
    e_emp = Employee(company_id=c1.id, user_id=emp_user1.id, branch_id=b1.id, department_id=d_eng.id, designation_id=des_eng.id, manager_id=e_pm.id, employee_code="EMP-0005", first_name="Noah", last_name="Brooks", email="employee@apexmfg.com", status="active", documents_complete=True, hire_date=date(2024, 9, 1))
    e_new = Employee(company_id=c1.id, branch_id=b1.id, department_id=d_ops.id, designation_id=des_anl.id, manager_id=e_fin.id, employee_code="EMP-0006", first_name="Maya", last_name="Lin", email="maya.lin@apexmfg.com", status="onboarding", documents_complete=False, hire_date=date.today() - timedelta(days=5))
    db.add_all([e_hr, e_fin, e_pm, e_emp, e_new])
    db.flush()

    today = date.today()
    for emp, base_sal in [(e_owner, 14500), (e_hr, 9200), (e_fin, 9800), (e_pm, 9500), (e_emp, 7800), (e_new, 6200)]:
        db.add(LeaveBalance(company_id=c1.id, employee_id=emp.id, year=today.year, casual_used=2, sick_used=1, earned_used=3))
        db.add(SalaryStructure(company_id=c1.id, employee_id=emp.id, basic_salary=base_sal, housing_allowance=800, transport_allowance=300, tax_rate_percent=18.0))
        db.add(
            Attendance(
                company_id=c1.id,
                employee_id=emp.id,
                work_date=today,
                check_in=datetime.now(timezone.utc) - timedelta(hours=6),
                worked_hours=6.0,
                late_minutes=0,
                status="present",
            )
        )

    db.add(LeaveRequest(company_id=c1.id, employee_id=e_emp.id, leave_type="earned", start_date=today + timedelta(days=5), end_date=today + timedelta(days=7), days_count=3, reason="Family travel", status="pending"))
    db.add(LeaveRequest(company_id=c1.id, employee_id=e_new.id, leave_type="casual", start_date=today + timedelta(days=10), end_date=today + timedelta(days=11), days_count=2, reason="Relocation errands", status="pending"))

    last_period = (today.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")
    db.add(Payroll(company_id=c1.id, employee_id=e_emp.id, pay_period=last_period, basic_salary=7800, allowances=1100, bonus=500, deductions=0, tax_amount=1692, gross_pay=9400, net_pay=7708, status="paid", payslip_number=f"PAY-1-{last_period.replace('-', '')}-0005", compliance_verified=True))

    # Finance: Customers, Vendors, Budgets, 6 months Transactions, Invoices, Expenses
    cust1 = Customer(company_id=c1.id, name="Horizon Robotics Corp", email="ap@horizonrobotics.io", tax_id="HR-7721")
    cust2 = Customer(company_id=c1.id, name="NorthStar Aerospace", email="billing@northstaraero.com", tax_id="NA-1182")
    v1 = Vendor(company_id=c1.id, name="SiliconCore Components", category="Electronics", email="orders@siliconcore.com", performance_score=4.8, on_time_delivery_rate=97.5)
    v2 = Vendor(company_id=c1.id, name="Atlas Cloud & Infrastructure", category="IT Services", email="billing@atlascloud.net", performance_score=4.4, on_time_delivery_rate=93.0)
    db.add_all([cust1, cust2, v1, v2])
    db.flush()

    db.add(Budget(company_id=c1.id, department_id=d_eng.id, category="R&D Equipment", fiscal_period="2026-Q4", allocated_amount=50000, spent_amount=46500, alert_threshold_percent=85))
    db.add(Budget(company_id=c1.id, department_id=d_ops.id, category="Plant Operations", fiscal_period="2026-Q4", allocated_amount=80000, spent_amount=52000, alert_threshold_percent=85))

    # 6 months of historical cash flow for ML forecasting
    monthly_history = [
        (5, 118000, 82000),
        (4, 126000, 85500),
        (3, 134000, 89000),
        (2, 141000, 94500),
        (1, 149500, 102000),
        (0, 158000, 111000),
    ]
    for months_ago, inc, exp in monthly_history:
        d = (today.replace(day=15) - timedelta(days=30 * months_ago))
        db.add(Transaction(company_id=c1.id, transaction_date=d, tx_type="income", category="Enterprise Contracts", amount=inc, description=f"Monthly contract revenue ({d.strftime('%Y-%m')})"))
        db.add(Transaction(company_id=c1.id, transaction_date=d, tx_type="expense", category="Operating & Payroll", amount=exp, description=f"Monthly operating & payroll ({d.strftime('%Y-%m')})"))

    db.add(Invoice(company_id=c1.id, invoice_number="INV-1-1001", invoice_type="receivable", customer_id=cust1.id, issue_date=today - timedelta(days=45), due_date=today - timedelta(days=15), subtotal=42000, tax_amount=3360, total_amount=45360, status="overdue"))
    db.add(Invoice(company_id=c1.id, invoice_number="INV-1-1002", invoice_type="receivable", customer_id=cust2.id, issue_date=today - timedelta(days=10), due_date=today + timedelta(days=20), subtotal=65000, tax_amount=5200, total_amount=70200, status="pending"))
    db.add(Invoice(company_id=c1.id, invoice_number="AP-1-1003", invoice_type="payable", vendor_id=v1.id, issue_date=today - timedelta(days=25), due_date=today - timedelta(days=2), subtotal=14500, tax_amount=0, total_amount=14500, status="overdue"))

    db.add_all([
        Expense(company_id=c1.id, department_id=d_eng.id, vendor_id=v2.id, title="AWS GPU Cluster Compute", category="Cloud Infrastructure", amount=4200, expense_date=today - timedelta(days=12), status="approved"),
        Expense(company_id=c1.id, department_id=d_ops.id, vendor_id=v1.id, title="CNC Calibration Sensors", category="Equipment", amount=3600, expense_date=today - timedelta(days=8), status="approved"),
        Expense(company_id=c1.id, department_id=d_fin.id, title="External SOC2 Audit Retainer", category="Compliance", amount=5500, expense_date=today - timedelta(days=5), status="approved"),
        Expense(company_id=c1.id, department_id=d_eng.id, title="Prototype PCB Batch", category="R&D", amount=2800, expense_date=today - timedelta(days=3), status="approved"),
        Expense(company_id=c1.id, department_id=d_ops.id, title="Safety Gear Replenishment", category="Operations", amount=1450, expense_date=today - timedelta(days=2), status="approved"),
        Expense(company_id=c1.id, department_id=d_eng.id, title="Unscheduled Rush Charter Freight", category="Logistics", amount=24800, expense_date=today - timedelta(days=1), status="pending", is_anomaly=True, notes="Flagged for Finance review"),
    ])

    # Inventory & Procurement
    wh1 = Warehouse(company_id=c1.id, branch_id=b1.id, name="Detroit Central Warehouse", code="WH-DET-01", location="Detroit, MI", capacity_units=25000)
    db.add(wh1)
    db.flush()

    p1 = Product(company_id=c1.id, warehouse_id=wh1.id, preferred_vendor_id=v1.id, sku="MCU-ARM-X9", name="ARM Cortex Industrial Controller", category="Microcontrollers", unit="pcs", unit_cost=48.0, selling_price=95.0, current_stock=12, min_stock_level=25, reorder_quantity=100)
    p2 = Product(company_id=c1.id, warehouse_id=wh1.id, preferred_vendor_id=v1.id, sku="SNS-OPT-40", name="Optical Torque Sensor v4", category="Sensors", unit="pcs", unit_cost=120.0, selling_price=240.0, current_stock=8, min_stock_level=15, reorder_quantity=50)
    p3 = Product(company_id=c1.id, warehouse_id=wh1.id, preferred_vendor_id=v1.id, sku="PWR-MOD-24", name="24V Isolated Power Module", category="Power", unit="pcs", unit_cost=35.0, selling_price=72.0, current_stock=185, min_stock_level=40, reorder_quantity=100)
    db.add_all([p1, p2, p3])
    db.flush()

    db.add(StockMovement(company_id=c1.id, product_id=p1.id, warehouse_id=wh1.id, movement_type="out", quantity=90, reference="PROD-LINE-A"))
    db.add(StockMovement(company_id=c1.id, product_id=p2.id, warehouse_id=wh1.id, movement_type="out", quantity=45, reference="PROD-LINE-B"))
    db.add(PurchaseOrder(company_id=c1.id, po_number="PO-1-5001", vendor_id=v1.id, requested_by_user_id=proc1.id, items=[{"product_id": p3.id, "name": p3.name, "quantity": 100, "unit_cost": 35.0}], total_amount=3500.0, status="ordered", expected_delivery_date=today + timedelta(days=4)))

    # Projects & Tasks
    proj1 = Project(company_id=c1.id, department_id=d_eng.id, manager_employee_id=e_pm.id, code="PRJ-AUT-01", name="Autonomous Assembly Cell v2", description="Next-gen robotic vision cell", start_date=today - timedelta(days=60), deadline=today - timedelta(days=5), budget=120000, spent_budget=98000, progress_percent=68, status="delayed", allocated_employee_ids=[e_pm.id, e_emp.id])
    proj2 = Project(company_id=c1.id, department_id=d_fin.id, manager_employee_id=e_fin.id, code="PRJ-ERP-02", name="SOC2 & IFRS Automation", description="Quarterly compliance ledger automation", start_date=today - timedelta(days=20), deadline=today + timedelta(days=35), budget=45000, spent_budget=18000, progress_percent=55, status="active", allocated_employee_ids=[e_fin.id, e_new.id])
    db.add_all([proj1, proj2])
    db.flush()

    db.add_all([
        Task(company_id=c1.id, project_id=proj1.id, assigned_employee_id=e_emp.id, title="Calibrate stereo vision firmware", priority="critical", due_date=today - timedelta(days=4), progress_percent=60, estimated_hours=28, status="in_progress"),
        Task(company_id=c1.id, project_id=proj1.id, assigned_employee_id=e_emp.id, title="Safety PLC interlock certification", priority="high", due_date=today - timedelta(days=1), progress_percent=40, estimated_hours=20, status="in_progress"),
        Task(company_id=c1.id, project_id=proj2.id, assigned_employee_id=e_new.id, title="Map vendor tax withholding rules", priority="medium", due_date=today + timedelta(days=12), progress_percent=75, estimated_hours=12, status="review"),
    ])

    # Recruitment
    job1 = JobOpening(company_id=c1.id, department_id=d_eng.id, title="Embedded Firmware Architect", employment_type="full_time", location="Detroit / Hybrid", openings_count=2, requirements="C++, RTOS, Industrial Ethernet", status="open")
    db.add(job1)
    db.flush()
    db.add_all([
        Candidate(company_id=c1.id, job_opening_id=job1.id, full_name="Jordan Reyes", email="jordan.reyes@example.com", stage="interview", score=91, interview_feedback="Strong RTOS systems background"),
        Candidate(company_id=c1.id, job_opening_id=job1.id, full_name="Priya Nair", email="priya.nair@example.com", stage="screening", score=84),
    ])

    # Policy Documents with Intentional Contradictions & Ambiguities for Policy Intelligence Engine
    policy_docs = [
        (
            "Corporate Employee Handbook 2026",
            "hr_policy",
            "employee_handbook_2026.txt",
            """1.1 Working Hours and Remote Work
Standard working hours are 40 hours per week. Remote work is strictly prohibited for all full-time plant and corporate staff unless granted written executive exemption.
1.2 Annual Earned Leave Entitlement
Full-time employees are entitled to 15 days of paid earned leave per calendar year, accrued monthly.
1.3 Overtime Compensation
Overtime is not compensated for salaried staff; overtime is not permitted without prior VP sign-off.
1.4 Resignation Notice Period
Employees resigning from permanent roles must provide 30 days written notice prior to offboarding.""",
        ),
        (
            "Hybrid & Flexible Work Addendum",
            "hr_policy",
            "hybrid_work_addendum.txt",
            """2.1 Hybrid Eligibility
Effective 2026-03-01, full-time corporate and engineering employees are permitted to work remote up to 3 days per week upon completing probation.
2.2 Leave & Wellness Benefits
Full-time employees are eligible for 22 days of paid earned leave annually under the enhanced wellness tier.
2.3 Overtime & Flexible Hours
Approved overtime exceeding 40 hours per week is paid at 1.5x base hourly rate for engineering and operations staff.
2.4 Offboarding Notice
Permanent employees must complete a 60 days notice period to qualify for prorated annual bonus payout.""",
        ),
        (
            "Finance & Procurement Approval Rulebook",
            "rulebook",
            "finance_approval_rulebook.txt",
            """3.1 Expense Reimbursement Limit
Department Managers may approve travel and operating expenses up to $500 without Finance review. Reimbursements must be processed in a reasonable time.
3.2 Expense Authority Matrix Override
Department Managers are authorized to approve operating expenses up to $2,500 per transaction effective 2026-06-01.
3.3 Vendor Onboarding
All new vendors must undergo compliance screening at manager's discretion before purchase order issuance.""",
        ),
    ]

    for title, cat, fname, text_body in policy_docs:
        raw = text_body.encode("utf-8")
        key = storage_service.save_bytes(c1.id, fname, raw, "text/plain")
        doc = Document(company_id=c1.id, title=title, category=cat, doc_type="txt", owner_user_id=hr1.id, current_version_number=1)
        db.add(doc)
        db.flush()
        ver = DocumentVersion(company_id=c1.id, document_id=doc.id, version_number=1, file_name=fname, storage_key=key, checksum_sha256="seeded", size_bytes=len(raw), extracted_text=text_body, uploaded_by_user_id=hr1.id)
        db.add(ver)
        db.flush()
        index_document_version(db, doc, ver)

    analyze_company_policies(db, c1.id)
    ensure_company_workflows(db, c1.id)
    run_proactive_monitoring(db, c1.id, persist=True)

    # Tenant 2: Vanguard Cloud Consulting (to verify strict multi-tenant isolation!)
    c2 = Company(
        name="Vanguard Cloud Consulting",
        slug="vanguard-consulting",
        industry="Consulting",
        tax_id="US-11-449021",
        currency="USD",
        email="admin@vanguardcloud.io",
    )
    db.add(c2)
    db.flush()
    create_trial_subscription(db, c2.id, "enterprise", "annual")
    db.add(Branch(company_id=c2.id, name="New York HQ", code="HQ-NYC", city="New York", country="USA", is_headquarters=True))
    roles2 = provision_company_roles(db, c2.id)
    owner2 = User(company_id=c2.id, role_id=roles2["company_owner"].id, email="owner@vanguardcloud.io", full_name="Claire Sterling", password_hash=demo_pw, is_email_verified=True)
    db.add(owner2)
    db.flush()
    db.add(Employee(company_id=c2.id, user_id=owner2.id, employee_code="EMP-0001", first_name="Claire", last_name="Sterling", email="owner@vanguardcloud.io", status="active", documents_complete=True))
    db.add(Expense(company_id=c2.id, title="Vanguard Confidential Client Dinner", category="Client Relations", amount=980.0, expense_date=today, status="approved"))
    ensure_company_workflows(db, c2.id)

    db.commit()


if __name__ == "__main__":
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        seed_database(session)
        print("NEXORA AI seed completed successfully.")
    finally:
        session.close()
