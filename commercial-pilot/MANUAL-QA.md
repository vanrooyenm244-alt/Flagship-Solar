# Manual acceptance audit — 29 December 2026
The tester used the current authenticated live web UIs. Existing business records were read, not deliberately edited. No real Xero transaction, employee attendance approval or calendar save was performed. Temporary blank quote tests were used. Flagship's automatic draft persistence created an empty untitled central quote; the line was removed and the central draft was reopened to verify zero lines. No central deletion was attempted. No customer communication was sent.

| Flow | Live manual result | Remaining acceptance |
|---|---|---|
| Flagship Quote Builder | searched Labour 12kW; quantity 2 at 16,400 excl -> 32,800 excl + 4,920 VAT = 37,720; removed test line | issue test Xero quote, customer PDF, accept exact revision, verify Xero | 
| Hi Service Quote Builder | searched PEX package; added twice, one line qty 2; total 5,011.08 incl VAT; removed line, total 0 | technician guided recipe complete, VAT catalogue verification, quote issue/acceptance against sandbox |
| Flagship stock | 269 items, roof category shows Tek Screws then Roof Screws Wood, Send count visible | test quantity changes, receipt, transfer, stock journal and PDF in isolated store |
| Hi Service stock | 402 items, HS-001 search matches one; overview sample 2+0+3=5 | test movements and stock PDF with fixtures |
| Flagship attendance | server records loaded, Clock In available, Clock Out disabled, Approve buttons displayed | clock in/out & approve/reject/correct test worker; Saturday no lunch and timing |
| Hi Service attendance | server records loaded, Clock In available, Clock Out disabled | same isolated worker write tests |
| Hi Service PO | form opens, 94 Xero items loaded, connected shared organisation | create draft PO in test organisation, retrieve PDF, duplicate prevention |
| Flagship Job Cards | central list loaded, 1 submitted shown | create test card, photos, submit, mobile reload, PDF and inspection link |
| Flagship Proposal | central list loaded, no central saved proposals | complete sample proposal and SSEG PDF with page inspection |
| Calendar | existing booked dates and forms opened; no save; Hi Service v82 manual update activated, live connection persisted on reopening | create/edit/cancel isolated booking, recurring occurrence, notification delivery, worker permission |
| Flagship dashboard | placeholder identified; v198 adds read-only central counts and recent Job Cards | live refresh verified; additional role/error tests pending |
| User management | source tests cover rights | test separate manager and field user; no privilege escalation |
| Customer asset register / profitability / public quote | isolated pilot only, six domain-service tests | authentication, web UI, full Postgres migration, live test tenant and integration |

### Customer dashboard acceptance
- Open the two synthetic customer URLs from the console, each shows only its own equipment and history.
- Check installation, first service and next service (including end-of-month).
- Record an inspection or repair in the store; the schedule must not reset.
- Record a completed service; next due date advances, first due date stays unchanged.
- Verify an unconfigured asset does not invent a date.
- Verify mismatched customer/asset and company access are rejected.
- Revoke a link, reload the page and verify access is refused.
- Check actual mobile UI, approved customer-visible summaries and live identity before release.
Automated store and HTTP regression tests cover the backend cases; browser visual QA remains outstanding.
