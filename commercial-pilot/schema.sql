-- ISOLATED commercial pilot schema. Never execute against production.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS companies (
 id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
 brand_colour TEXT NOT NULL DEFAULT '#176eaa', currency TEXT NOT NULL DEFAULT 'ZAR'
);
CREATE TABLE IF NOT EXISTS members (
 company_id TEXT NOT NULL REFERENCES companies(id), user_id TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('owner','manager','technician')),
 PRIMARY KEY(company_id,user_id)
);
CREATE TABLE IF NOT EXISTS customers (
 company_id TEXT NOT NULL REFERENCES companies(id), id TEXT NOT NULL, name TEXT NOT NULL,
 PRIMARY KEY(company_id,id)
);
CREATE TABLE IF NOT EXISTS assets (
 company_id TEXT NOT NULL, id TEXT NOT NULL, customer_id TEXT NOT NULL,
 name TEXT NOT NULL, serial TEXT, installed_on TEXT, next_service TEXT,
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id)
);
CREATE TABLE IF NOT EXISTS jobs (
 company_id TEXT NOT NULL, id TEXT NOT NULL, customer_id TEXT NOT NULL, title TEXT NOT NULL,
 revenue_cents INTEGER NOT NULL CHECK(revenue_cents>=0), currency TEXT NOT NULL,
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id)
);
CREATE TABLE IF NOT EXISTS job_costs (
 company_id TEXT NOT NULL, job_id TEXT NOT NULL, id TEXT NOT NULL, category TEXT NOT NULL
 CHECK(category IN ('materials','labour','travel','subcontractor','other')),
 amount_cents INTEGER NOT NULL CHECK(amount_cents>=0),
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,job_id) REFERENCES jobs(company_id,id)
);
CREATE TABLE IF NOT EXISTS catalogue (
 company_id TEXT NOT NULL REFERENCES companies(id), id TEXT NOT NULL, name TEXT NOT NULL,
 price_cents INTEGER NOT NULL CHECK(price_cents>=0), vat_bps INTEGER NOT NULL CHECK(vat_bps BETWEEN 0 AND 10000),
 public INTEGER NOT NULL DEFAULT 0 CHECK(public IN (0,1)), PRIMARY KEY(company_id,id)
);
CREATE TABLE IF NOT EXISTS quote_requests (
 company_id TEXT NOT NULL REFERENCES companies(id), id TEXT NOT NULL, customer_name TEXT NOT NULL,
 email TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('review_required','reviewed')),
 subtotal_cents INTEGER NOT NULL, tax_cents INTEGER NOT NULL, currency TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(company_id,id)
);
CREATE TABLE IF NOT EXISTS quote_request_lines (
 company_id TEXT NOT NULL, request_id TEXT NOT NULL, item_id TEXT NOT NULL, description TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100), unit_cents INTEGER NOT NULL, vat_bps INTEGER NOT NULL,
 PRIMARY KEY(company_id,request_id,item_id), FOREIGN KEY(company_id,request_id) REFERENCES quote_requests(company_id,id)
);
CREATE INDEX IF NOT EXISTS asset_due_by_company ON assets(company_id,next_service);
CREATE INDEX IF NOT EXISTS quote_requests_by_company ON quote_requests(company_id,created_at);
-- Repeatable service plans and customer-visible completed work.
CREATE TABLE IF NOT EXISTS service_plans (
 company_id TEXT NOT NULL, asset_id TEXT NOT NULL, interval_months INTEGER NOT NULL CHECK(interval_months BETWEEN 1 AND 120),
 PRIMARY KEY(company_id,asset_id), FOREIGN KEY(company_id,asset_id) REFERENCES assets(company_id,id)
);
CREATE TABLE IF NOT EXISTS work_history (
 company_id TEXT NOT NULL, id TEXT NOT NULL, customer_id TEXT NOT NULL, asset_id TEXT,
 kind TEXT NOT NULL CHECK(kind IN ('installation','service','repair','inspection','other')),
 completed_on TEXT NOT NULL, summary TEXT NOT NULL,
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id),
 FOREIGN KEY(company_id,asset_id) REFERENCES assets(company_id,id)
);
CREATE INDEX IF NOT EXISTS history_by_customer ON work_history(company_id,customer_id,completed_on);
CREATE TABLE IF NOT EXISTS customer_access (
 token_hash TEXT PRIMARY KEY, company_id TEXT NOT NULL, customer_id TEXT NOT NULL,
 expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1)),
 FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id)
);
