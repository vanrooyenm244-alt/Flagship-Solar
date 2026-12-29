# Commercial field-service product pilot — 2026-12-29
**Status: isolated development candidate, NOT a production migration, NOT a public API, NOT connected to Flagship or Hi Service live records.** The SQLite sample is a runnable domain-service/test harness; final shared product should use authenticated Postgres/Supabase with RLS, server-side API, backups and proper observability. Never point it at an existing business database. Run `node --test commercial-pilot/store.test.cjs` on Node 24.

## Delivered in this pilot
- Configurable company identity (name, slug, colour, currency); server-controlled provisioning and roles, no client-supplied role.
- Company-scoped customers, assets, serial numbers, installation and next service dates; due-service list.
- Job revenue/cost journal, costs in integer cents, manager-only profit/margin.
- Explicitly public company catalogue, customer estimate request with server-owned prices and per-line VAT, company-isolated review inbox. Never creates an accepted quote, booking, invoice or payment.
- Composite company foreign keys stop cross-company customer/job references; test fixtures use no real customer data.
- Tests check tenant separation, malicious/foreign product IDs, hidden catalogue prices, role spoofing, VAT and duplicate line handling.

## Production release gates
1. **Identity:** one tenant/organisation ID per subscribed company, company memberships enforced on each authenticated server request. Tenant switching verified by server. User may belong to more than one company; company-specific permissions decide access.
2. **Database:** migrate the proven pilot shape into Postgres with row-level security and composite tenant foreign keys, immutable tenancy on writes, per-tenant unique job numbers, audit event, tenant-scoped file paths and signed media URLs. RLS tests must use actual authenticated roles, not admin/service-key queries. Existing Supabase migrations provide a starting point but nullable company IDs, global client IDs and cross-company foreign-key/assignment/storage checks need explicit migration and adversarial tests. Do not change live Sheets sharing or migrate until backups and restore are proven.
3. **Integrations:** per-tenant Xero OAuth credentials and tenant IDs in encrypted server-only storage, dedicated Google Calendar account / calendars, connector permissions per company. Never let the client select a different accounting tenant for a write. Replace legacy username/password-in-URL reads, remove hardcoded business identifiers and separate external integration tokens.
4. **Customer experience:** branded customer portal, invite or expiring signed links, catalogue/request form (no confidential cost, no binding quote), approval workflow and booking availability. Server validates all prices, availability and permissions. Abuse/rate limiting, idempotency, safe HTML and retention/consent.
5. **Onboarding:** invite users; add company details, branding, VAT rules, service types, price lists, vehicle locations, job numbering, time rules, certificate templates. Flagship and Hi Service become configurations of one codebase. No copying a repository or a Sheets workbook per customer.
6. **Operations:** offline retry with tenant/user-bound queues, service monitoring, backup/restore drill, audit exports, support tools with least privilege, user revocation, billing/subscription entitlements, export and cancellation process.
7. **Pilot acceptance:** two isolated companies, different admins/technicians, fixtures for both; no cross-tenant access using direct API/guessed identifiers or staff switching. Confirm customer request -> office review -> approved quote -> test accounting tenant -> scheduled job -> completion -> invoice -> recurring service. No real client emails/payments. No production cutover until business owner approves data mapping and rollback.

## Prioritised parity backlog
| Priority | Deliverable | Acceptance |
|---|---|---|
| P0 | Live test tenant with sandbox accounting, disposable test Calendar and fake client | Execute booking, quote issue/acceptance, PO, stock count/receipt/transfer, timesheet submit/approve and job card photo-to-PDF without live client data |
| P0 | Tenant security and shared backend | Two tenant isolation test suites; no hardcoded company identities/URLs or shared Xero account |
| P0 | Data migration/restore | Reconcile row counts and totals, document rollback, verify tenant-specific exports |
| P1 | Operational dashboard | Read-only verified counts; overdue jobs, outstanding quotes and job status based on authoritative records; invoices only after Xero source integration |
| P1 | Customer quote landing page | Sandbox customer request, no binding prices for unverified installations; office review and exact revision acceptance |
| P1 | Customer / asset / warranty management | Assets attached to tenant-owned clients; search, serial number, service history, warranty and QR-linked authorized access |
| P1 | Job profitability | Revenue, actual materials, technician labour, travel and subcontractor cost; show estimate vs actual and VAT consistently |
| P1 | Job timeline | Shared job ID across enquiry, estimate, order, booking, job card, compliance and invoice |
| P2 | Recurring services and automated follow-up | Recurring reminders, due dates, consent, retries and no duplicate messages |
| P2 | Online booking and customer portal | Real availability, quote request, acceptance, job status, invoices and documents; tenant-safe access |
| P2 | Field UX / mobile | Offline drafts, signatures, photos, map/address route, technician ETA, dispatch, reliable notifications and accessibility |
| P2 | Professional product packaging | Company onboarding, branded PDF templates, subscriptions, support process and a safe self-serve demo |
| P3 | Product analytics | Conversion, utilization, first-time fix, margins, customer retention, stock reconciliation |

## Local functional quote page
Run `node commercial-pilot/server.cjs` from the Flagship repository. Visit `http://127.0.0.1:8791/quote/alpha` or `/quote/beta` to see distinct fictional company branding and service prices, then submit a fictional quote request. The backend recalculates prices and writes only to the in-memory demo store. Stop the process to reset. Run `node --test commercial-pilot/*.test.cjs` for domain and HTTP integration tests. Public deployment requires authentication for office use, real tenant RLS, rate limit/abuse controls, durable idempotency, monitoring and verified catalogue/price data; the localhost demo is not a production service.

## Customer lifecycle dashboard
Run `node commercial-pilot/server.cjs` on loopback and open one of the two
customer URLs printed in the console. All data is synthetic. The dashboard
shows completed work, installation date, serial, first and next service per
asset, and earliest due date across the customer's equipment.

Managers configure each asset's interval (1–120 calendar months); no
default interval is inferred from equipment type. The first due date is
installation date + interval; later due dates use the most recent completed
service, never an inspection or repair. Month-end dates are clamped. Without
a plan the existing explicit next-service date (if any) is preserved.
Unconfigured dates are clearly labelled. Due dates are not bookings.

Access tokens are random, hashed in SQLite, customer- and company-scoped,
expiring and revocable. The browser sends the token in the Authorization
header, not in query strings; the API returns no business costs, contacts or
internal notes. Completed work summaries must be approved for customer
visibility before any production integration. This is a local pilot, not
production authentication, automatic email/WhatsApp, customer onboarding,
or live data migration. Future release requires identity verification,
rate limits, staff approval, audit logs, stable customer/asset ID mapping,
and an end-to-end browser acceptance test.
