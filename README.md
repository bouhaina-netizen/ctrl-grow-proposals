# Ctrl Grow proposals

Replaces Ignition's proposal side for Ctrl Grow. Billing stays in QuickBooks, collected by GoCardless. Deals stay in Zoho CRM.
Plan: [build outline](https://claude.ai/artifact/LPUh4ztkczwok5DBYusmLE).

## Step 1: service library and pricing rules (this commit)

| Path | What it is |
|---|---|
| `supabase/migrations/0001_library.sql` | Tables for categories, services, versioned wording (with first-time and experienced variants) and versioned price rules. Wording and price rows can't be edited or deleted, only superseded (rulebook P6). |
| `src/pricing.ts` | Works out a price from a rule: fixed, per unit, base plus per unit (payroll), minimum, range, drivers, included, price on application. |
| `scripts/import-ignition.ts` | Converts the Ignition library export into `seed/library.json`, split into opening, intro, sections and closing. |
| `scripts/lint-library.ts` | Checks wording against the house style: bold opening, no em dashes or semicolons, standard headings. |
| `scripts/seed-sql.ts` | Writes `supabase/seed.sql` from `seed/library.json`. |
| `seed/ignition-services-2026-12-08.json` | Raw Ignition export, 31 services, kept as the record of what was imported. |

```
npm test               # pricing and import tests
npm run import:ignition
npm run lint:library   # 21 of 31 pass today, see below
npm run seed:sql
```

Needs Node 22.6 or later. No dependencies.

## Open questions for Sam

1. **Payroll.** The library says £15 a run covers the first two employees, then £4.95 a payslip. PROP-0025 used £5.95. The "Eye in the sky" package wording says "£4.95 per payslip, £15 minimum per run", which gives a different price from three employees upwards. Which is right?
2. **Weekly, fortnightly and four-weekly payroll.** Billed as a monthly equivalent (runs a year × price ÷ 12), or per run?
3. **Bookkeeping drivers.** Base price and an amount for each driver (till not linked to Xero, each delivery platform, cards or Pleo, each extra bank account, larger supplier list), so it can move from a £50 to £400 range to a computed price.
4. **Quarterly VAT returns.** £0 in Ignition. Included, or priced per client?
5. **Confirmation statement.** £95 in the library, but described elsewhere as included with the Companies House fee recharged.
6. **Legacy services.** "Software subscription services - Cloud Accounting Software Subscription" (£25, no category) looks like a duplicate of the Xero line. Retire it?
7. **House style.** Semicolons in four services (Xero, Accounts setup, Quarterly VAT, Statutory accounts). Headings "Included when you start" (payroll) and "What you get" (Clean up) aren't in the standard set. Fix the wording, or add the headings to the allowed list?
8. **Billing type** (one-off, monthly, on completion) was set by hand for each service, because Ignition's billing mode doesn't say. Worth a once-over in `seed/library.json`.

## Not yet decided

- Supabase project: its own, separate from the warehouse, as for Promises. Not created yet.
- Proposal pages, acceptance, and the QuickBooks/GoCardless/Zoho Flow hand-offs are steps 2 and 3.
