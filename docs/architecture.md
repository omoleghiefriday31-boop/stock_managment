# Architecture & Database Blueprint

See `supabase/migrations/` for the authoritative PostgreSQL schema, Row Level Security policies, and atomic PL/pgSQL RPC functions, and `supabase/seed_demo.sql` for isolated demo seed data (`is_demo = true`).

## Core Invariants
1. **Immutable Stock Ledger**: `stock_transactions` is append-only. No `UPDATE` or `DELETE` is permitted on completed transactions; corrections are recorded via `reversal` or approved `adjustment` transactions.
2. **Atomic Concurrency Control**: Stock receipts and issues lock the target `stock_balances` row (`FOR UPDATE` in PostgreSQL / `BEGIN IMMEDIATE` in local SQLite) before validating balance constraints and computing `balance_before` / `balance_after`.
3. **No Negative Stock**: Stock-out operations reject requests where `quantity > current_quantity`.
4. **Demo vs Production Isolation**: All domain tables enforce `is_demo` separation (`UNIQUE(sku, is_demo)`), preventing demo data from appearing in production queries or reports.
5. **Exact Ledger Identity**:
   `Closing Stock = Opening Stock + Stock Received - Stock Issued + Net Adjustments`
