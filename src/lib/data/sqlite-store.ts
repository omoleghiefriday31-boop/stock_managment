import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  allocateBatchesForIssue,
  computePeriodLedgerSummary,
  computeRemainingStockPercent,
  computeStockReferenceQuantity,
  computeStockStatus,
  convertUnitThresholdToPercent,
  estimateDaysRemaining,
  resolvePercentThresholds,
  roundQty,
  type LedgerReferenceTx,
} from '@/lib/ledger/calculator';
import { resolveDateRange, resolveReportDateRange } from '@/lib/ledger/date-ranges';
import { canRolePerform, isAdminPortalMember } from '@/lib/ledger/permissions';
import { seedDemoData } from '@/lib/data/demo-seed';
import {
  hasCustomStaffPin,
  hashStaffPin,
  isValidFourDigitPin,
  resolveDefaultStaffPin,
  verifyStaffPin,
} from '@/lib/security/pin';
import type {
  AdjustmentPayload,
  Batch,
  CatalogueItemView,
  Category,
  CategoryBreakdownItem,
  CustomFieldDefinition,
  DashboardOverviewData,
  DataEnvironment,
  DateFilterPreset,
  FrequentIssuedMaterial,
  MovementBucketPoint,
  NotificationItem,
  ProductType,
  QuickItemPayload,
  RecentTransactionView,
  ReportAuditLogEntry,
  ReportDatePreset,
  ReportFiltersInput,
  ReportReceivedRow,
  ReportStaffRow,
  ReportSummaryData,
  ReportType,
  ReportUsedRow,
  ReportVariantRow,
  ReversalPayload,
  StaffMember,
  StaffRole,
  StockInPayload,
  StockOutPayload,
  StockTransaction,
  Supplier,
  UnitBreakdownEntry,
  UnitOfMeasure,
  UnitPeriodSummary,
  Variant,
  VariantDetailView,
} from '@/lib/types/inventory';

export class LedgerOperationError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function makeReferenceNumber(prefix: string, dateIso: string): string {
  const datePart = dateIso.slice(0, 10).replaceAll('-', '');
  const rand = randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

function resolveDefaultDbPath(): string {
  if (process.env.INVENTORY_DB_PATH?.trim()) {
    return process.env.INVENTORY_DB_PATH.trim();
  }
  const isReadOnlyServerless = Boolean(
    process.env.VERCEL ||
    process.env.NOW_REGION ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  if (isReadOnlyServerless) {
    return path.join(os.tmpdir(), 'xtremecardz-inventory', 'inventory.db');
  }
  return path.join(process.cwd(), '.local-data', 'inventory.db');
}

export class InventorySqliteStore {
  private db: DatabaseSync;
  readonly dbPath: string;

  constructor(dbPath?: string) {
    const targetPath = dbPath ?? resolveDefaultDbPath();
    const { db, activePath } = this.openDatabase(targetPath);
    this.db = db;
    this.dbPath = activePath;
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.ensureDemoSeeded();
  }

  private openDatabase(targetPath: string): {
    db: DatabaseSync;
    activePath: string;
  } {
    if (targetPath === ':memory:') {
      return { db: new DatabaseSync(':memory:'), activePath: ':memory:' };
    }

    const candidates = Array.from(
      new Set([
        targetPath,
        path.join(os.tmpdir(), 'xtremecardz-inventory', 'inventory.db'),
      ])
    );

    for (const candidate of candidates) {
      try {
        fs.mkdirSync(path.dirname(candidate), { recursive: true });
        return { db: new DatabaseSync(candidate), activePath: candidate };
      } catch (err) {
        console.warn(
          `[InventorySqliteStore] Unable to open SQLite at "${candidate}":`,
          err instanceof Error ? err.message : err
        );
      }
    }

    console.warn(
      '[InventorySqliteStore] Falling back to in-memory SQLite store.'
    );
    return { db: new DatabaseSync(':memory:'), activePath: ':memory:' };
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS staff_members (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT,
        role TEXT NOT NULL,
        department TEXT,
        is_active INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS units_of_measure (
        code TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        allows_decimal INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        description TEXT,
        custom_field_schema TEXT NOT NULL DEFAULT '[]',
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(slug, is_demo)
      );

      CREATE TABLE IF NOT EXISTS product_types (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        description TEXT,
        is_standalone INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(category_id, slug, is_demo)
      );

      CREATE TABLE IF NOT EXISTS variants (
        id TEXT PRIMARY KEY,
        product_type_id TEXT NOT NULL REFERENCES product_types(id) ON DELETE RESTRICT,
        name TEXT NOT NULL,
        sku TEXT NOT NULL,
        unit_code TEXT NOT NULL REFERENCES units_of_measure(code) ON DELETE RESTRICT,
        min_stock_threshold REAL NOT NULL DEFAULT 20,
        critical_stock_threshold REAL NOT NULL DEFAULT 5,
        threshold_mode TEXT NOT NULL DEFAULT 'percent',
        reorder_quantity REAL NOT NULL DEFAULT 0,
        track_batches INTEGER NOT NULL DEFAULT 0,
        track_expiry INTEGER NOT NULL DEFAULT 0,
        allocation_strategy TEXT NOT NULL DEFAULT 'NONE',
        custom_attributes TEXT NOT NULL DEFAULT '{}',
        is_active INTEGER NOT NULL DEFAULT 1,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(sku, is_demo)
      );

      CREATE TABLE IF NOT EXISTS suppliers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        contact_name TEXT,
        email TEXT,
        phone TEXT,
        notes TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        is_demo INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS batches (
        id TEXT PRIMARY KEY,
        variant_id TEXT NOT NULL REFERENCES variants(id) ON DELETE RESTRICT,
        batch_number TEXT NOT NULL,
        supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
        received_date TEXT NOT NULL,
        expiry_date TEXT,
        initial_quantity REAL NOT NULL,
        remaining_quantity REAL NOT NULL,
        notes TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE(variant_id, batch_number, is_demo)
      );

      CREATE TABLE IF NOT EXISTS stock_balances (
        variant_id TEXT PRIMARY KEY REFERENCES variants(id) ON DELETE CASCADE,
        current_quantity REAL NOT NULL DEFAULT 0,
        total_received REAL NOT NULL DEFAULT 0,
        total_issued REAL NOT NULL DEFAULT 0,
        net_adjustments REAL NOT NULL DEFAULT 0,
        last_transaction_at TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS stock_transactions (
        id TEXT PRIMARY KEY,
        reference_number TEXT NOT NULL UNIQUE,
        variant_id TEXT NOT NULL REFERENCES variants(id) ON DELETE RESTRICT,
        batch_id TEXT REFERENCES batches(id) ON DELETE RESTRICT,
        transaction_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        signed_quantity REAL NOT NULL,
        balance_before REAL NOT NULL,
        balance_after REAL NOT NULL,
        transaction_date TEXT NOT NULL,
        supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
        reason TEXT,
        department_or_project TEXT,
        recipient_name TEXT,
        notes TEXT,
        performed_by TEXT NOT NULL REFERENCES staff_members(id) ON DELETE RESTRICT,
        approved_by TEXT,
        reversed_transaction_id TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        variant_id TEXT REFERENCES variants(id) ON DELETE CASCADE,
        batch_id TEXT REFERENCES batches(id) ON DELETE CASCADE,
        alert_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        email_sent INTEGER NOT NULL DEFAULT 0,
        whatsapp_sent INTEGER NOT NULL DEFAULT 0,
        resolved_at TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS report_logs (
        id TEXT PRIMARY KEY,
        generated_by TEXT NOT NULL REFERENCES staff_members(id) ON DELETE RESTRICT,
        report_type TEXT NOT NULL,
        export_format TEXT NOT NULL,
        date_range_label TEXT NOT NULL,
        filters_summary TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 0,
        generated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_tx_var ON stock_transactions(variant_id, transaction_date);
      CREATE INDEX IF NOT EXISTS idx_local_tx_demo ON stock_transactions(is_demo, transaction_date);
    `);

    // Non-destructive column migration for existing SQLite databases
    const staffCols = this.db
      .prepare('PRAGMA table_info(staff_members)')
      .all() as Array<{ name: string }>;
    if (!staffCols.some((c) => c.name === 'phone')) {
      this.db.exec('ALTER TABLE staff_members ADD COLUMN phone TEXT');
    }
    if (!staffCols.some((c) => c.name === 'pin_hash')) {
      this.db.exec('ALTER TABLE staff_members ADD COLUMN pin_hash TEXT');
    }

    const ptCols = this.db
      .prepare('PRAGMA table_info(product_types)')
      .all() as Array<{ name: string }>;
    if (!ptCols.some((c) => c.name === 'is_standalone')) {
      this.db.exec('ALTER TABLE product_types ADD COLUMN is_standalone INTEGER NOT NULL DEFAULT 0');
    }

    const notifCols = this.db
      .prepare('PRAGMA table_info(notifications)')
      .all() as Array<{ name: string }>;
    if (!notifCols.some((c) => c.name === 'email_sent')) {
      this.db.exec('ALTER TABLE notifications ADD COLUMN email_sent INTEGER NOT NULL DEFAULT 0');
    }
    if (!notifCols.some((c) => c.name === 'whatsapp_sent')) {
      this.db.exec('ALTER TABLE notifications ADD COLUMN whatsapp_sent INTEGER NOT NULL DEFAULT 0');
    }

    const varCols = this.db
      .prepare('PRAGMA table_info(variants)')
      .all() as Array<{ name: string }>;
    if (!varCols.some((c) => c.name === 'threshold_mode')) {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        this.db.exec("ALTER TABLE variants ADD COLUMN threshold_mode TEXT NOT NULL DEFAULT 'percent'");
        const existingVars = this.db
          .prepare(`
            SELECT v.id, v.min_stock_threshold, v.critical_stock_threshold, v.reorder_quantity,
                   COALESCE(sb.total_received, 0) AS total_received,
                   COALESCE(sb.current_quantity, 0) AS current_quantity
            FROM variants v
            LEFT JOIN stock_balances sb ON sb.variant_id = v.id
          `)
          .all() as Array<Record<string, unknown>>;
        const updVar = this.db.prepare(
          'UPDATE variants SET min_stock_threshold = ?, critical_stock_threshold = ? WHERE id = ?'
        );
        for (const r of existingVars) {
          const baseline = Math.max(
            Number(r.total_received ?? 0),
            Number(r.current_quantity ?? 0),
            Number(r.reorder_quantity ?? 0),
            0
          );
          const { minPercent, criticalPercent } = convertUnitThresholdToPercent(
            Number(r.min_stock_threshold ?? 0),
            Number(r.critical_stock_threshold ?? 0),
            baseline,
            20
          );
          updVar.run(minPercent, criticalPercent, String(r.id));
        }
        this.db
          .prepare(
            `UPDATE notifications
             SET resolved_at = ?
             WHERE alert_type IN ('low_stock', 'critical_stock', 'out_of_stock') AND resolved_at IS NULL`
          )
          .run(new Date().toISOString());
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    }

    // Rename legacy default admin display name and update contact details on existing local SQLite databases
    this.db
      .prepare(
        `UPDATE staff_members
         SET full_name = 'FRIDAY',
             email = 'omoleghiefriday31@gmail.com',
             phone = '07081041603'
         WHERE id = 'staff-admin-1'
           AND (
             full_name = 'Adaeze Okafor'
             OR email IN ('adaeze.okafor@atelierstock.internal', 'adaeze.okafor@xtremecardz.internal', 'friday@xtremecardz.internal')
             OR phone IS NULL
             OR phone != '07081041603'
           )`
      )
      .run();

    // Remove retired sample store officer from active staff directory
    this.db
      .prepare(
        `UPDATE staff_members
         SET is_active = 0
         WHERE id = 'staff-off-2' AND is_active = 1`
      )
      .run();

    // Update Inventory Manager details to Favour on existing local SQLite databases
    this.db
      .prepare(
        `UPDATE staff_members
         SET full_name = 'Favour',
             email = 'ifeoluwamichael448@gmail.com',
             phone = '09064373491'
         WHERE id = 'staff-mgr-1'
           AND (full_name = 'Tunde Balogun' OR phone IS NULL OR email LIKE 'tunde.balogun@%')`
      )
      .run();

    // Rename Management profile to Mr Paul on existing local SQLite databases
    this.db
      .prepare(
        `UPDATE staff_members
         SET full_name = 'Mr Paul',
             email = CASE
               WHEN email IN ('ngozi.adeyemi@atelierstock.internal', 'ngozi.adeyemi@xtremecardz.internal')
                 THEN 'mr.paul@xtremecardz.internal'
               ELSE email
             END
         WHERE id = 'staff-mgmt-1'
           AND (full_name = 'Ngozi Adeyemi' OR email LIKE 'ngozi.adeyemi@%')`
      )
      .run();

    // Update staff-off-1 profile to LOVE with Store Officer role
    this.db
      .prepare(
        `UPDATE staff_members
         SET full_name = 'LOVE',
             email = 'loveolaoye2@gmail.com',
             phone = '+234 814 970 6739',
             role = 'store_officer',
             department = 'Main Store Room'
         WHERE id = 'staff-off-1'
           AND (
             full_name = 'Chisom Eze'
             OR email LIKE 'chisom.eze@%'
             OR role != 'store_officer'
             OR phone IS NULL
             OR phone != '+234 814 970 6739'
           )`
      )
      .run();
  }

  private ensureDemoSeeded(): void {
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM categories WHERE is_demo = 1')
      .get() as { cnt: number };
    if (row.cnt === 0) {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        seedDemoData(this.db);
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
      return;
    }

    const hasExactCatalog = this.db
      .prepare("SELECT id FROM product_types WHERE id = 'pt-mifara' AND is_demo = 1")
      .get();
    if (!hasExactCatalog) {
      this.resetDemoSandbox();
    }
  }

  resetDemoSandbox(): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM notifications WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM stock_transactions WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM stock_balances WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM batches WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM variants WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM product_types WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM categories WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM suppliers WHERE is_demo = 1').run();
      seedDemoData(this.db);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private envFlag(env: DataEnvironment): number {
    return env === 'demo' ? 1 : 0;
  }

  listUnits(): UnitOfMeasure[] {
    const rows = this.db
      .prepare('SELECT code, label, allows_decimal, is_active FROM units_of_measure WHERE is_active = 1 ORDER BY code')
      .all() as Array<{ code: string; label: string; allows_decimal: number; is_active: number }>;
    return rows.map((r) => ({
      code: r.code,
      label: r.label,
      allowsDecimal: r.allows_decimal === 1,
      isActive: r.is_active === 1,
    }));
  }

  listStaff(): StaffMember[] {
    const rows = this.db
      .prepare(
        'SELECT id, full_name, email, phone, role, department, is_active, pin_hash FROM staff_members WHERE is_active = 1 ORDER BY full_name'
      )
      .all() as Array<{
        id: string;
        full_name: string;
        email: string;
        phone: string | null;
        role: StaffRole;
        department: string | null;
        is_active: number;
        pin_hash: string | null;
      }>;
    return rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      email: r.email,
      phone: r.phone ?? null,
      role: r.role,
      department: r.department,
      isActive: r.is_active === 1,
      hasCustomPin: hasCustomStaffPin(
        r.pin_hash,
        resolveDefaultStaffPin({
          id: r.id,
          email: r.email,
          fullName: r.full_name,
        })
      ),
    }));
  }

  verifyStaffPin(
    staffId: string,
    pin: string,
    portalType?: 'admin' | 'staff'
  ): {
    ok: boolean;
    reason?: 'not_found' | 'wrong_portal' | 'invalid_pin';
    staff: StaffMember | null;
  } {
    const row = this.db
      .prepare(
        'SELECT id, full_name, email, phone, role, department, is_active, pin_hash FROM staff_members WHERE id = ? AND is_active = 1'
      )
      .get(staffId) as
      | {
          id: string;
          full_name: string;
          email: string;
          phone: string | null;
          role: StaffRole;
          department: string | null;
          is_active: number;
          pin_hash: string | null;
        }
      | undefined;
    if (!row) {
      return { ok: false, reason: 'not_found', staff: null };
    }
    const defaultPin = resolveDefaultStaffPin({
      id: row.id,
      email: row.email,
      fullName: row.full_name,
    });
    const staff: StaffMember = {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone ?? null,
      role: row.role,
      department: row.department,
      isActive: row.is_active === 1,
      hasCustomPin: hasCustomStaffPin(row.pin_hash, defaultPin),
    };
    if (portalType) {
      const belongsToAdmin = isAdminPortalMember(staff);
      if (
        (portalType === 'admin' && !belongsToAdmin) ||
        (portalType === 'staff' && belongsToAdmin)
      ) {
        return { ok: false, reason: 'wrong_portal', staff };
      }
    }
    if (!verifyStaffPin(pin, row.pin_hash, defaultPin)) {
      return { ok: false, reason: 'invalid_pin', staff };
    }
    return {
      ok: true,
      staff,
    };
  }

  setStaffPin(
    staffId: string,
    pin: string | null,
    actorRole: StaffRole
  ): StaffMember {
    if (!canRolePerform(actorRole, 'manage_users')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Only administrators can set or change team member PINs.',
        403
      );
    }
    if (pin !== null && !isValidFourDigitPin(pin)) {
      throw new LedgerOperationError(
        'INVALID_PIN',
        'Personal PIN must be exactly 4 digits.',
        400
      );
    }
    const existing = this.db
      .prepare('SELECT id FROM staff_members WHERE id = ? AND is_active = 1')
      .get(staffId);
    if (!existing) {
      throw new LedgerOperationError('NOT_FOUND', 'Team member not found.', 404);
    }
    const nextHash = pin ? hashStaffPin(pin) : null;
    this.db
      .prepare('UPDATE staff_members SET pin_hash = ? WHERE id = ?')
      .run(nextHash, staffId);

    const updated = this.listStaff().find((s) => s.id === staffId);
    if (!updated) {
      throw new LedgerOperationError('NOT_FOUND', 'Team member not found.', 404);
    }
    return updated;
  }

  isPinStorageReady(): boolean {
    return true;
  }

  listSuppliers(env: DataEnvironment): Supplier[] {
    const rows = this.db
      .prepare('SELECT * FROM suppliers WHERE is_demo = ? AND is_active = 1 ORDER BY name')
      .all(this.envFlag(env)) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      contactName: r.contact_name ? String(r.contact_name) : null,
      email: r.email ? String(r.email) : null,
      phone: r.phone ? String(r.phone) : null,
      notes: r.notes ? String(r.notes) : null,
      isActive: Number(r.is_active) === 1,
      isDemo: Number(r.is_demo) === 1,
    }));
  }

  createSupplier(
    input: { name: string; contactName?: string; email?: string; phone?: string },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Supplier {
    if (!canRolePerform(actorRole, 'manage_catalogue') && !canRolePerform(actorRole, 'record_stock_in')) {
      throw new LedgerOperationError('FORBIDDEN', 'Role cannot create suppliers.', 403);
    }
    const name = input.name.trim();
    if (!name) {
      throw new LedgerOperationError('INVALID_INPUT', 'Supplier name is required.');
    }
    const id = `sup-${randomUUID().slice(0, 8)}`;
    const isDemo = this.envFlag(env);
    this.db
      .prepare(
        'INSERT INTO suppliers (id, name, contact_name, email, phone, notes, is_active, is_demo) VALUES (?, ?, ?, ?, ?, NULL, 1, ?)'
      )
      .run(id, name, input.contactName?.trim() || null, input.email?.trim() || null, input.phone?.trim() || null, isDemo);

    return {
      id,
      name,
      contactName: input.contactName?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      notes: null,
      isActive: true,
      isDemo: isDemo === 1,
    };
  }

  listCategories(env: DataEnvironment, includeInactive = false): Category[] {
    const sql = includeInactive
      ? 'SELECT * FROM categories WHERE is_demo = ? ORDER BY sort_order, name'
      : 'SELECT * FROM categories WHERE is_demo = ? AND is_active = 1 ORDER BY sort_order, name';
    const rows = this.db.prepare(sql).all(this.envFlag(env)) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      description: r.description ? String(r.description) : null,
      customFieldSchema: JSON.parse(String(r.custom_field_schema || '[]')) as CustomFieldDefinition[],
      sortOrder: Number(r.sort_order),
      isActive: Number(r.is_active) === 1,
      isDemo: Number(r.is_demo) === 1,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  listProductTypes(env: DataEnvironment, categoryId?: string, includeInactive = false): ProductType[] {
    const clauses = ['is_demo = ?'];
    const params: Array<string | number> = [this.envFlag(env)];
    if (!includeInactive) clauses.push('is_active = 1');
    if (categoryId) {
      clauses.push('category_id = ?');
      params.push(categoryId);
    }
    const rows = this.db
      .prepare(`SELECT * FROM product_types WHERE ${clauses.join(' AND ')} ORDER BY name`)
      .all(...params) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      categoryId: String(r.category_id),
      name: String(r.name),
      slug: String(r.slug),
      description: r.description ? String(r.description) : null,
      isStandalone: Number(r.is_standalone ?? 0) === 1,
      isActive: Number(r.is_active) === 1,
      isDemo: Number(r.is_demo) === 1,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  listCatalogueItems(env: DataEnvironment, includeInactive = true): CatalogueItemView[] {
    const isDemo = this.envFlag(env);
    const rows = this.db
      .prepare(`
        SELECT
          v.*,
          pt.id AS pt_id, pt.category_id AS pt_category_id, pt.name AS pt_name, pt.slug AS pt_slug,
          pt.description AS pt_description, pt.is_standalone AS pt_standalone, pt.is_active AS pt_active,
          pt.created_at AS pt_created, pt.updated_at AS pt_updated,
          c.id AS cat_id, c.name AS cat_name, c.slug AS cat_slug, c.description AS cat_description,
          c.custom_field_schema AS cat_schema, c.sort_order AS cat_sort, c.is_active AS cat_active,
          c.created_at AS cat_created, c.updated_at AS cat_updated,
          COALESCE(sb.current_quantity, 0) AS current_quantity,
          COALESCE(sb.total_received, 0) AS total_received,
          COALESCE(sb.total_issued, 0) AS total_issued,
          COALESCE(sb.net_adjustments, 0) AS net_adjustments,
          sb.last_transaction_at AS last_transaction_at,
          (SELECT COUNT(*) FROM batches b WHERE b.variant_id = v.id AND b.remaining_quantity > 0) AS active_batch_count,
          (SELECT MIN(b.expiry_date) FROM batches b WHERE b.variant_id = v.id AND b.remaining_quantity > 0 AND b.expiry_date IS NOT NULL) AS nearest_expiry_date
        FROM variants v
        JOIN product_types pt ON pt.id = v.product_type_id
        JOIN categories c ON c.id = pt.category_id
        LEFT JOIN stock_balances sb ON sb.variant_id = v.id
        WHERE v.is_demo = ?
        ${includeInactive ? '' : 'AND v.is_active = 1 AND pt.is_active = 1 AND c.is_active = 1'}
        ORDER BY c.sort_order, c.name, pt.name, v.name
      `)
      .all(isDemo) as Array<Record<string, unknown>>;

    const txRows = this.db
      .prepare(`
        SELECT variant_id, transaction_type, quantity, signed_quantity, balance_before, transaction_date, created_at
        FROM stock_transactions
        WHERE is_demo = ?
        ORDER BY transaction_date ASC, created_at ASC
      `)
      .all(isDemo) as Array<Record<string, unknown>>;

    const txByVariant = new Map<string, LedgerReferenceTx[]>();
    for (const tr of txRows) {
      const vid = String(tr.variant_id);
      let list = txByVariant.get(vid);
      if (!list) {
        list = [];
        txByVariant.set(vid, list);
      }
      list.push({
        transactionType: String(tr.transaction_type) as LedgerReferenceTx['transactionType'],
        quantity: roundQty(Number(tr.quantity)),
        signedQuantity: roundQty(Number(tr.signed_quantity)),
        balanceBefore: roundQty(Number(tr.balance_before)),
        transactionDate: String(tr.transaction_date),
        createdAt: String(tr.created_at),
      });
    }

    return rows.map((r) => {
      const variant: Variant = {
        id: String(r.id),
        productTypeId: String(r.product_type_id),
        name: String(r.name),
        sku: String(r.sku),
        unitCode: String(r.unit_code),
        minStockThreshold: Number(r.min_stock_threshold),
        criticalStockThreshold: Number(r.critical_stock_threshold),
        reorderQuantity: Number(r.reorder_quantity),
        trackBatches: Number(r.track_batches) === 1,
        trackExpiry: Number(r.track_expiry) === 1,
        allocationStrategy: String(r.allocation_strategy) as Variant['allocationStrategy'],
        customAttributes: JSON.parse(String(r.custom_attributes || '{}')),
        isActive: Number(r.is_active) === 1,
        isDemo: Number(r.is_demo) === 1,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };

      const productType: ProductType = {
        id: String(r.pt_id),
        categoryId: String(r.pt_category_id),
        name: String(r.pt_name),
        slug: String(r.pt_slug),
        description: r.pt_description ? String(r.pt_description) : null,
        isStandalone: Number(r.pt_standalone ?? 0) === 1,
        isActive: Number(r.pt_active) === 1,
        isDemo: Number(r.is_demo) === 1,
        createdAt: String(r.pt_created),
        updatedAt: String(r.pt_updated),
      };

      const category: Category = {
        id: String(r.cat_id),
        name: String(r.cat_name),
        slug: String(r.cat_slug),
        description: r.cat_description ? String(r.cat_description) : null,
        customFieldSchema: JSON.parse(String(r.cat_schema || '[]')),
        sortOrder: Number(r.cat_sort),
        isActive: Number(r.cat_active) === 1,
        isDemo: Number(r.is_demo) === 1,
        createdAt: String(r.cat_created),
        updatedAt: String(r.cat_updated),
      };

      const currentQuantity = roundQty(Number(r.current_quantity));
      const effectivelyActive = variant.isActive && productType.isActive && category.isActive;
      const stockReferenceQuantity = computeStockReferenceQuantity(
        txByVariant.get(variant.id) ?? [],
        variant.reorderQuantity
      );
      const resolved = resolvePercentThresholds(
        variant.minStockThreshold,
        variant.criticalStockThreshold,
        stockReferenceQuantity
      );
      const remainingPercent = computeRemainingStockPercent(
        currentQuantity,
        stockReferenceQuantity
      );

      return {
        variant,
        productType,
        category,
        currentQuantity,
        stockReferenceQuantity,
        effectiveMinQuantity: resolved.effectiveMinQuantity,
        effectiveCriticalQuantity: resolved.effectiveCriticalQuantity,
        remainingPercent,
        totalReceived: roundQty(Number(r.total_received)),
        totalIssued: roundQty(Number(r.total_issued)),
        netAdjustments: roundQty(Number(r.net_adjustments)),
        stockStatus: computeStockStatus(
          currentQuantity,
          resolved.effectiveMinQuantity,
          resolved.effectiveCriticalQuantity,
          effectivelyActive
        ),
        lastTransactionAt: r.last_transaction_at ? String(r.last_transaction_at) : null,
        activeBatchCount: Number(r.active_batch_count ?? 0),
        nearestExpiryDate: r.nearest_expiry_date ? String(r.nearest_expiry_date) : null,
      };
    });
  }

  getVariantBatches(variantId: string, env: DataEnvironment): Batch[] {
    const rows = this.db
      .prepare(`
        SELECT b.*, s.name AS supplier_name
        FROM batches b
        LEFT JOIN suppliers s ON s.id = b.supplier_id
        WHERE b.variant_id = ? AND b.is_demo = ?
        ORDER BY
          CASE WHEN b.expiry_date IS NULL THEN 1 ELSE 0 END,
          b.expiry_date ASC,
          b.received_date ASC
      `)
      .all(variantId, this.envFlag(env)) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      variantId: String(r.variant_id),
      batchNumber: String(r.batch_number),
      supplierId: r.supplier_id ? String(r.supplier_id) : null,
      supplierName: r.supplier_name ? String(r.supplier_name) : null,
      receivedDate: String(r.received_date),
      expiryDate: r.expiry_date ? String(r.expiry_date) : null,
      initialQuantity: roundQty(Number(r.initial_quantity)),
      remainingQuantity: roundQty(Number(r.remaining_quantity)),
      notes: r.notes ? String(r.notes) : null,
      isDemo: Number(r.is_demo) === 1,
      createdAt: String(r.created_at),
    }));
  }

  getVariantTransactions(variantId: string, env: DataEnvironment): StockTransaction[] {
    const rows = this.db
      .prepare(`
        SELECT
          t.*,
          b.batch_number,
          s.name AS supplier_name,
          sm.full_name AS performed_by_name,
          EXISTS(
            SELECT 1 FROM stock_transactions r
            WHERE r.reversed_transaction_id = t.id
          ) AS is_reversed
        FROM stock_transactions t
        LEFT JOIN batches b ON b.id = t.batch_id
        LEFT JOIN suppliers s ON s.id = t.supplier_id
        JOIN staff_members sm ON sm.id = t.performed_by
        WHERE t.variant_id = ? AND t.is_demo = ?
        ORDER BY t.transaction_date DESC, t.created_at DESC
      `)
      .all(variantId, this.envFlag(env)) as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapTxRow(r));
  }

  getVariantDetail(
    variantId: string,
    env: DataEnvironment,
    preset?: DateFilterPreset,
    customStart?: string | null,
    customEnd?: string | null
  ): VariantDetailView | null {
    const items = this.listCatalogueItems(env, true);
    const match = items.find((i) => i.variant.id === variantId);
    if (!match) return null;

    const allTransactions = this.getVariantTransactions(variantId, env);
    const batches = this.getVariantBatches(variantId, env);

    let transactions = allTransactions;
    let ledgerSummary = computePeriodLedgerSummary(allTransactions);

    if (preset) {
      const range = resolveDateRange(preset, customStart, customEnd);
      const startMs = Date.parse(range.startIso);
      const endMs = Date.parse(range.endIso);
      ledgerSummary = computePeriodLedgerSummary(allTransactions, range.startIso, range.endIso);
      transactions = allTransactions.filter((t) => {
        const ms = Date.parse(t.transactionDate);
        return ms >= startMs && ms <= endMs;
      });
    }

    const { estimatedDays, averageDailyIssue } = estimateDaysRemaining(
      allTransactions,
      match.currentQuantity
    );

    return {
      ...match,
      ledgerSummary,
      estimatedDaysRemaining: estimatedDays,
      averageDailyIssue,
      batches,
      transactions,
    };
  }

  private mapTxRow(r: Record<string, unknown>): StockTransaction {
    return {
      id: String(r.id),
      referenceNumber: String(r.reference_number),
      variantId: String(r.variant_id),
      batchId: r.batch_id ? String(r.batch_id) : null,
      batchNumber: r.batch_number ? String(r.batch_number) : null,
      transactionType: String(r.transaction_type) as StockTransaction['transactionType'],
      quantity: roundQty(Number(r.quantity)),
      signedQuantity: roundQty(Number(r.signed_quantity)),
      balanceBefore: roundQty(Number(r.balance_before)),
      balanceAfter: roundQty(Number(r.balance_after)),
      transactionDate: String(r.transaction_date),
      supplierId: r.supplier_id ? String(r.supplier_id) : null,
      supplierName: r.supplier_name ? String(r.supplier_name) : null,
      reason: r.reason ? String(r.reason) : null,
      departmentOrProject: r.department_or_project ? String(r.department_or_project) : null,
      recipientName: r.recipient_name ? String(r.recipient_name) : null,
      notes: r.notes ? String(r.notes) : null,
      performedBy: String(r.performed_by),
      performedByName: String(r.performed_by_name ?? 'Staff'),
      approvedBy: r.approved_by ? String(r.approved_by) : null,
      reversedTransactionId: r.reversed_transaction_id ? String(r.reversed_transaction_id) : null,
      isReversed: Number(r.is_reversed ?? 0) === 1,
      isDemo: Number(r.is_demo) === 1,
      createdAt: String(r.created_at),
    };
  }

  createCategory(
    input: { name: string; description?: string; customFieldSchema?: CustomFieldDefinition[] },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Category {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError('FORBIDDEN', 'Only Administrators or Inventory Managers can manage categories.', 403);
    }
    const name = input.name.trim();
    if (!name) throw new LedgerOperationError('INVALID_INPUT', 'Category name is required.');
    const slug = slugify(name);
    const isDemo = this.envFlag(env);
    const existing = this.db
      .prepare('SELECT id FROM categories WHERE slug = ? AND is_demo = ?')
      .get(slug, isDemo);
    if (existing) {
      throw new LedgerOperationError('DUPLICATE', `Category "${name}" already exists.`, 409);
    }
    const maxSort = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories WHERE is_demo = ?')
      .get(isDemo) as { m: number };
    const id = `cat-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const schemaJson = JSON.stringify(input.customFieldSchema ?? []);
    this.db
      .prepare(
        `INSERT INTO categories (id, name, slug, description, custom_field_schema, sort_order, is_active, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      )
      .run(id, name, slug, input.description?.trim() || null, schemaJson, maxSort.m + 1, isDemo, now, now);

    return {
      id,
      name,
      slug,
      description: input.description?.trim() || null,
      customFieldSchema: input.customFieldSchema ?? [],
      sortOrder: maxSort.m + 1,
      isActive: true,
      isDemo: isDemo === 1,
      createdAt: now,
      updatedAt: now,
    };
  }

  updateCategory(
    categoryId: string,
    patch: { name?: string; description?: string | null; isActive?: boolean },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Category {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError('FORBIDDEN', 'Unauthorized to edit categories.', 403);
    }
    const isDemo = this.envFlag(env);
    const row = this.db
      .prepare('SELECT * FROM categories WHERE id = ? AND is_demo = ?')
      .get(categoryId, isDemo) as Record<string, unknown> | undefined;
    if (!row) throw new LedgerOperationError('NOT_FOUND', 'Category not found.', 404);

    const nextName = patch.name !== undefined ? patch.name.trim() : String(row.name);
    if (!nextName) throw new LedgerOperationError('INVALID_INPUT', 'Category name cannot be empty.');
    const nextSlug = slugify(nextName);
    const nextDesc = patch.description !== undefined ? patch.description : (row.description ? String(row.description) : null);
    const nextActive = patch.isActive !== undefined ? (patch.isActive ? 1 : 0) : Number(row.is_active);
    const now = new Date().toISOString();

    this.db
      .prepare('UPDATE categories SET name = ?, slug = ?, description = ?, is_active = ?, updated_at = ? WHERE id = ?')
      .run(nextName, nextSlug, nextDesc, nextActive, now, categoryId);

    return {
      id: categoryId,
      name: nextName,
      slug: nextSlug,
      description: nextDesc,
      customFieldSchema: JSON.parse(String(row.custom_field_schema || '[]')),
      sortOrder: Number(row.sort_order),
      isActive: nextActive === 1,
      isDemo: isDemo === 1,
      createdAt: String(row.created_at),
      updatedAt: now,
    };
  }

  createProductType(
    input: { categoryId: string; name: string; description?: string; isStandalone?: boolean },
    env: DataEnvironment,
    actorRole: StaffRole
  ): ProductType {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError('FORBIDDEN', 'Unauthorized to create product types.', 403);
    }
    const isDemo = this.envFlag(env);
    const cat = this.db
      .prepare('SELECT id FROM categories WHERE id = ? AND is_demo = ?')
      .get(input.categoryId, isDemo);
    if (!cat) throw new LedgerOperationError('NOT_FOUND', 'Parent category not found.', 404);

    const name = input.name.trim();
    if (!name) throw new LedgerOperationError('INVALID_INPUT', 'Product type name is required.');
    const slug = slugify(name);
    const dup = this.db
      .prepare('SELECT id FROM product_types WHERE category_id = ? AND slug = ? AND is_demo = ?')
      .get(input.categoryId, slug, isDemo);
    if (dup) throw new LedgerOperationError('DUPLICATE', `Product type "${name}" already exists in this category.`, 409);

    const id = `pt-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const standalone = input.isStandalone ? 1 : 0;
    this.db
      .prepare(
        `INSERT INTO product_types (id, category_id, name, slug, description, is_standalone, is_active, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      )
      .run(id, input.categoryId, name, slug, input.description?.trim() || null, standalone, isDemo, now, now);

    return {
      id,
      categoryId: input.categoryId,
      name,
      slug,
      description: input.description?.trim() || null,
      isStandalone: standalone === 1,
      isActive: true,
      isDemo: isDemo === 1,
      createdAt: now,
      updatedAt: now,
    };
  }

  updateProductType(
    productTypeId: string,
    patch: { name?: string; description?: string | null; isStandalone?: boolean; isActive?: boolean },
    env: DataEnvironment,
    actorRole: StaffRole
  ): ProductType {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError('FORBIDDEN', 'Unauthorized to edit product types.', 403);
    }
    const isDemo = this.envFlag(env);
    const row = this.db
      .prepare('SELECT * FROM product_types WHERE id = ? AND is_demo = ?')
      .get(productTypeId, isDemo) as Record<string, unknown> | undefined;
    if (!row) throw new LedgerOperationError('NOT_FOUND', 'Product type not found.', 404);

    const nextName = patch.name !== undefined ? patch.name.trim() : String(row.name);
    if (!nextName) throw new LedgerOperationError('INVALID_INPUT', 'Product type name cannot be empty.');
    const nextSlug = slugify(nextName);
    const nextDesc = patch.description !== undefined ? patch.description : (row.description ? String(row.description) : null);
    const nextStandalone = patch.isStandalone !== undefined ? (patch.isStandalone ? 1 : 0) : Number(row.is_standalone ?? 0);
    const nextActive = patch.isActive !== undefined ? (patch.isActive ? 1 : 0) : Number(row.is_active);
    const now = new Date().toISOString();

    this.db
      .prepare('UPDATE product_types SET name = ?, slug = ?, description = ?, is_standalone = ?, is_active = ?, updated_at = ? WHERE id = ?')
      .run(nextName, nextSlug, nextDesc, nextStandalone, nextActive, now, productTypeId);

    return {
      id: productTypeId,
      categoryId: String(row.category_id),
      name: nextName,
      slug: nextSlug,
      description: nextDesc,
      isStandalone: nextStandalone === 1,
      isActive: nextActive === 1,
      isDemo: isDemo === 1,
      createdAt: String(row.created_at),
      updatedAt: now,
    };
  }

  createVariant(
    input: {
      productTypeId: string;
      name: string;
      sku: string;
      unitCode: string;
      minStockThreshold: number;
      criticalStockThreshold?: number;
      reorderQuantity: number;
      trackBatches?: boolean;
      trackExpiry?: boolean;
      allocationStrategy?: Variant['allocationStrategy'];
      customAttributes?: Record<string, string | number>;
      openingQuantity?: number;
      performedBy?: string;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Variant {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError('FORBIDDEN', 'Unauthorized to create variants.', 403);
    }
    const isDemo = this.envFlag(env);
    const pt = this.db
      .prepare('SELECT id FROM product_types WHERE id = ? AND is_demo = ?')
      .get(input.productTypeId, isDemo);
    if (!pt) throw new LedgerOperationError('NOT_FOUND', 'Parent product type not found.', 404);

    const name = input.name.trim();
    const sku = input.sku.trim().toUpperCase();
    if (!name || !sku) {
      throw new LedgerOperationError('INVALID_INPUT', 'Variant name and SKU are required.');
    }

    const unit = this.db
      .prepare('SELECT code, allows_decimal FROM units_of_measure WHERE code = ? AND is_active = 1')
      .get(input.unitCode) as { code: string; allows_decimal: number } | undefined;
    if (!unit) throw new LedgerOperationError('INVALID_INPUT', `Unsupported unit "${input.unitCode}".`);

    const dupSku = this.db
      .prepare('SELECT id FROM variants WHERE sku = ? AND is_demo = ?')
      .get(sku, isDemo);
    if (dupSku) {
      throw new LedgerOperationError('DUPLICATE_SKU', `SKU "${sku}" already exists in this ledger.`, 409);
    }

    if (input.minStockThreshold < 0 || input.minStockThreshold > 100) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Minimum stock level (%) must be between 0 and 100.'
      );
    }
    const rawCrit = input.criticalStockThreshold ?? 0;
    if (rawCrit < 0 || rawCrit > 100) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Critical stock level (%) must be between 0 and 100.'
      );
    }

    const minT = roundQty(Math.min(100, Math.max(0, input.minStockThreshold)));
    const critT = roundQty(Math.min(100, Math.max(0, rawCrit)));
    const reorderQ = roundQty(Math.max(0, input.reorderQuantity));
    const trackExpiry = Boolean(input.trackExpiry);
    const trackBatches = Boolean(input.trackBatches) || trackExpiry;
    const strategy: Variant['allocationStrategy'] = trackBatches
      ? input.allocationStrategy && input.allocationStrategy !== 'NONE'
        ? input.allocationStrategy
        : trackExpiry
          ? 'FEFO'
          : 'FIFO'
      : 'NONE';

    const id = `var-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO variants (
            id, product_type_id, name, sku, unit_code,
            min_stock_threshold, critical_stock_threshold, reorder_quantity,
            track_batches, track_expiry, allocation_strategy, custom_attributes,
            is_active, is_demo, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
        )
        .run(
          id,
          input.productTypeId,
          name,
          sku,
          input.unitCode,
          minT,
          critT,
          reorderQ,
          trackBatches ? 1 : 0,
          trackExpiry ? 1 : 0,
          strategy,
          JSON.stringify(input.customAttributes ?? {}),
          isDemo,
          now,
          now
        );

      this.db
        .prepare(
          `INSERT INTO stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at)
           VALUES (?, 0, 0, 0, 0, NULL, ?, ?)`
        )
        .run(id, isDemo, now);

      const openingQty = roundQty(input.openingQuantity ?? 0);
      if (openingQty > 0) {
        if (unit.allows_decimal === 0 && !Number.isInteger(openingQty)) {
          throw new LedgerOperationError(
            'INVALID_QUANTITY',
            `Unit "${unit.code}" does not support fractional quantities.`
          );
        }
        const staffId = input.performedBy ?? 'staff-admin-1';
        this.db
          .prepare(
            `INSERT INTO stock_transactions (
              id, reference_number, variant_id, batch_id, transaction_type,
              quantity, signed_quantity, balance_before, balance_after,
              transaction_date, supplier_id, reason, department_or_project, recipient_name,
              notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at
            ) VALUES (?, ?, ?, NULL, 'opening', ?, ?, 0, ?, ?, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', ?, NULL, NULL, ?, ?)`
          )
          .run(
            `tx-${randomUUID()}`,
            makeReferenceNumber('TX-OPN', now),
            id,
            openingQty,
            openingQty,
            openingQty,
            now,
            staffId,
            isDemo,
            now
          );
        this.db
          .prepare(
            `UPDATE stock_balances SET current_quantity = ?, total_received = ?, last_transaction_at = ?, updated_at = ? WHERE variant_id = ?`
          )
          .run(openingQty, openingQty, now, now, id);
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      id,
      productTypeId: input.productTypeId,
      name,
      sku,
      unitCode: input.unitCode,
      minStockThreshold: minT,
      criticalStockThreshold: critT,
      reorderQuantity: reorderQ,
      trackBatches,
      trackExpiry,
      allocationStrategy: strategy,
      customAttributes: input.customAttributes ?? {},
      isActive: true,
      isDemo: isDemo === 1,
      createdAt: now,
      updatedAt: now,
    };
  }

  updateVariant(
    variantId: string,
    patch: {
      name?: string;
      sku?: string;
      unitCode?: string;
      minStockThreshold?: number;
      criticalStockThreshold?: number;
      reorderQuantity?: number;
      trackBatches?: boolean;
      trackExpiry?: boolean;
      allocationStrategy?: Variant['allocationStrategy'];
      customAttributes?: Record<string, string | number>;
      isActive?: boolean;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Variant {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError('FORBIDDEN', 'Unauthorized to edit variants.', 403);
    }
    const isDemo = this.envFlag(env);
    const row = this.db
      .prepare('SELECT * FROM variants WHERE id = ? AND is_demo = ?')
      .get(variantId, isDemo) as Record<string, unknown> | undefined;
    if (!row) throw new LedgerOperationError('NOT_FOUND', 'Variant not found.', 404);

    const nextName = patch.name !== undefined ? patch.name.trim() : String(row.name);
    const nextSku = patch.sku !== undefined ? patch.sku.trim().toUpperCase() : String(row.sku);
    if (!nextName || !nextSku) {
      throw new LedgerOperationError('INVALID_INPUT', 'Variant name and SKU cannot be empty.');
    }

    if (nextSku !== String(row.sku)) {
      const dup = this.db
        .prepare('SELECT id FROM variants WHERE sku = ? AND is_demo = ? AND id <> ?')
        .get(nextSku, isDemo, variantId);
      if (dup) throw new LedgerOperationError('DUPLICATE_SKU', `SKU "${nextSku}" is already in use.`, 409);
    }

    const nextUnit = patch.unitCode ?? String(row.unit_code);
    const rawNextMin = patch.minStockThreshold ?? Number(row.min_stock_threshold);
    const rawNextCrit = patch.criticalStockThreshold ?? Number(row.critical_stock_threshold);
    if (rawNextMin < 0 || rawNextMin > 100 || rawNextCrit < 0 || rawNextCrit > 100) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Minimum and critical stock percentages must be between 0 and 100.'
      );
    }
    const nextMin = roundQty(Math.min(100, Math.max(0, rawNextMin)));
    const nextCrit = roundQty(Math.min(100, Math.max(0, rawNextCrit)));
    const nextReorder = roundQty(Math.max(0, patch.reorderQuantity ?? Number(row.reorder_quantity)));
    const nextExpiry = patch.trackExpiry !== undefined ? patch.trackExpiry : Number(row.track_expiry) === 1;
    const nextBatches = (patch.trackBatches !== undefined ? patch.trackBatches : Number(row.track_batches) === 1) || nextExpiry;
    const nextStrategy = nextBatches
      ? patch.allocationStrategy && patch.allocationStrategy !== 'NONE'
        ? patch.allocationStrategy
        : nextExpiry
          ? 'FEFO'
          : 'FIFO'
      : 'NONE';
    const nextAttrs = patch.customAttributes ?? JSON.parse(String(row.custom_attributes || '{}'));
    const nextActive = patch.isActive !== undefined ? (patch.isActive ? 1 : 0) : Number(row.is_active);
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE variants
         SET name = ?, sku = ?, unit_code = ?,
             min_stock_threshold = ?, critical_stock_threshold = ?, reorder_quantity = ?,
             track_batches = ?, track_expiry = ?, allocation_strategy = ?,
             custom_attributes = ?, is_active = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        nextName,
        nextSku,
        nextUnit,
        nextMin,
        nextCrit,
        nextReorder,
        nextBatches ? 1 : 0,
        nextExpiry ? 1 : 0,
        nextStrategy,
        JSON.stringify(nextAttrs),
        nextActive,
        now,
        variantId
      );

    const balRow = this.db
      .prepare('SELECT current_quantity FROM stock_balances WHERE variant_id = ?')
      .get(variantId) as { current_quantity: number } | undefined;
    const updatedVariantRow = this.db
      .prepare('SELECT * FROM variants WHERE id = ?')
      .get(variantId) as Record<string, unknown> | undefined;
    if (balRow && updatedVariantRow) {
      this.syncVariantAlerts(
        variantId,
        roundQty(Number(balRow.current_quantity ?? 0)),
        updatedVariantRow,
        isDemo
      );
    }

    return {
      id: variantId,
      productTypeId: String(row.product_type_id),
      name: nextName,
      sku: nextSku,
      unitCode: nextUnit,
      minStockThreshold: nextMin,
      criticalStockThreshold: nextCrit,
      reorderQuantity: nextReorder,
      trackBatches: nextBatches,
      trackExpiry: nextExpiry,
      allocationStrategy: nextStrategy,
      customAttributes: nextAttrs,
      isActive: nextActive === 1,
      isDemo: isDemo === 1,
      createdAt: String(row.created_at),
      updatedAt: now,
    };
  }

  /**
   * Atomic Stock-In Receipt Operation
   */
  recordStockIn(
    payload: StockInPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): StockTransaction {
    if (!canRolePerform(actorRole, 'record_stock_in')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        `Role "${actorRole}" is not authorized to record stock receipts.`,
        403
      );
    }

    const qty = roundQty(payload.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new LedgerOperationError('INVALID_QUANTITY', 'Received quantity must be greater than 0.');
    }

    const isDemo = this.envFlag(env);
    const receivedIso = payload.receivedDate.includes('T')
      ? new Date(payload.receivedDate).toISOString()
      : new Date(`${payload.receivedDate}T12:00:00.000`).toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const variantRow = this.db
        .prepare(`
          SELECT v.*, u.allows_decimal, pt.is_active AS pt_active, c.is_active AS cat_active
          FROM variants v
          JOIN units_of_measure u ON u.code = v.unit_code
          JOIN product_types pt ON pt.id = v.product_type_id
          JOIN categories c ON c.id = pt.category_id
          WHERE v.id = ? AND v.is_demo = ?
        `)
        .get(payload.variantId, isDemo) as Record<string, unknown> | undefined;

      if (!variantRow) {
        throw new LedgerOperationError('NOT_FOUND', 'Variant not found in active ledger.', 404);
      }
      if (
        Number(variantRow.is_active) !== 1 ||
        Number(variantRow.pt_active) !== 1 ||
        Number(variantRow.cat_active) !== 1
      ) {
        throw new LedgerOperationError('INACTIVE_ITEM', 'Cannot receive stock into an inactive product or category.');
      }
      if (Number(variantRow.allows_decimal) === 0 && !Number.isInteger(qty)) {
        throw new LedgerOperationError(
          'INVALID_QUANTITY',
          `Unit "${String(variantRow.unit_code)}" requires a whole number quantity.`
        );
      }

      const trackBatches = Number(variantRow.track_batches) === 1;
      const trackExpiry = Number(variantRow.track_expiry) === 1;
      const trimmedBatch = payload.batchNumber?.trim() || null;

      if (trackBatches && !trimmedBatch) {
        throw new LedgerOperationError(
          'BATCH_REQUIRED',
          `Batch number is required for batch-tracked SKU ${String(variantRow.sku)}.`
        );
      }
      if (trackExpiry && !payload.expiryDate) {
        throw new LedgerOperationError(
          'EXPIRY_REQUIRED',
          `Expiry date is required for expiry-tracked SKU ${String(variantRow.sku)}.`
        );
      }

      const staffRow = this.db
        .prepare('SELECT id, full_name FROM staff_members WHERE id = ? AND is_active = 1')
        .get(payload.performedBy) as { id: string; full_name: string } | undefined;
      if (!staffRow) {
        throw new LedgerOperationError('INVALID_STAFF', 'Acting staff member not found or inactive.');
      }

      let balanceRow = this.db
        .prepare('SELECT * FROM stock_balances WHERE variant_id = ?')
        .get(payload.variantId) as Record<string, unknown> | undefined;
      const nowIso = new Date().toISOString();

      if (!balanceRow) {
        this.db
          .prepare(
            'INSERT INTO stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES (?, 0, 0, 0, 0, NULL, ?, ?)'
          )
          .run(payload.variantId, isDemo, nowIso);
        balanceRow = { current_quantity: 0, total_received: 0, last_transaction_at: null };
      }

      let batchId: string | null = null;
      if (trimmedBatch) {
        const existingBatch = this.db
          .prepare('SELECT id, initial_quantity, remaining_quantity FROM batches WHERE variant_id = ? AND batch_number = ? AND is_demo = ?')
          .get(payload.variantId, trimmedBatch, isDemo) as
          | { id: string; initial_quantity: number; remaining_quantity: number }
          | undefined;

        if (existingBatch) {
          batchId = existingBatch.id;
          this.db
            .prepare(
              `UPDATE batches SET initial_quantity = ?, remaining_quantity = ?, expiry_date = COALESCE(?, expiry_date) WHERE id = ?`
            )
            .run(
              roundQty(existingBatch.initial_quantity + qty),
              roundQty(existingBatch.remaining_quantity + qty),
              payload.expiryDate || null,
              batchId
            );
        } else {
          batchId = `batch-${randomUUID().slice(0, 8)}`;
          this.db
            .prepare(
              `INSERT INTO batches (id, variant_id, batch_number, supplier_id, received_date, expiry_date, initial_quantity, remaining_quantity, notes, is_demo, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              batchId,
              payload.variantId,
              trimmedBatch,
              payload.supplierId || null,
              receivedIso.slice(0, 10),
              payload.expiryDate || null,
              qty,
              qty,
              payload.notes?.trim() || null,
              isDemo,
              nowIso
            );
        }
      }

      const balanceBefore = roundQty(Number(balanceRow.current_quantity));
      const balanceAfter = roundQty(balanceBefore + qty);
      const txType = payload.isOpening ? 'opening' : 'stock_in';
      const ref = makeReferenceNumber(payload.isOpening ? 'TX-OPN' : 'TX-IN', receivedIso);
      const txId = `tx-${randomUUID()}`;

      this.db
        .prepare(
          `INSERT INTO stock_transactions (
            id, reference_number, variant_id, batch_id, transaction_type,
            quantity, signed_quantity, balance_before, balance_after,
            transaction_date, supplier_id, reason, department_or_project, recipient_name,
            notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, NULL, NULL, ?, ?)`
        )
        .run(
          txId,
          ref,
          payload.variantId,
          batchId,
          txType,
          qty,
          qty,
          balanceBefore,
          balanceAfter,
          receivedIso,
          payload.supplierId || null,
          payload.isOpening ? 'Opening Stock Balance' : 'Stock Receipt',
          payload.notes?.trim() || null,
          staffRow.id,
          isDemo,
          nowIso
        );

      const prevLast = balanceRow.last_transaction_at ? String(balanceRow.last_transaction_at) : null;
      const nextLast = !prevLast || receivedIso > prevLast ? receivedIso : prevLast;

      this.db
        .prepare(
          `UPDATE stock_balances
           SET current_quantity = ?, total_received = total_received + ?, last_transaction_at = ?, updated_at = ?
           WHERE variant_id = ?`
        )
        .run(balanceAfter, qty, nextLast, nowIso, payload.variantId);

      this.syncVariantAlerts(payload.variantId, balanceAfter, variantRow, isDemo);

      this.db.exec('COMMIT');

      const created = this.db
        .prepare(
          `SELECT t.*, b.batch_number, s.name AS supplier_name, sm.full_name AS performed_by_name
           FROM stock_transactions t
           LEFT JOIN batches b ON b.id = t.batch_id
           LEFT JOIN suppliers s ON s.id = t.supplier_id
           JOIN staff_members sm ON sm.id = t.performed_by
           WHERE t.id = ?`
        )
        .get(txId) as Record<string, unknown>;

      return this.mapTxRow(created);
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /**
   * Atomic Stock-Out Issuing Operation with strict Negative Stock Guard & FIFO/FEFO Batch Deduction
   */
  recordStockOut(
    payload: StockOutPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): StockTransaction[] {
    if (!canRolePerform(actorRole, 'record_stock_out')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        `Role "${actorRole}" is not authorized to issue stock.`,
        403
      );
    }

    const qty = roundQty(payload.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new LedgerOperationError('INVALID_QUANTITY', 'Issued quantity must be greater than 0.');
    }

    const reason = payload.reason?.trim();
    if (!reason) {
      throw new LedgerOperationError('REASON_REQUIRED', 'Issuing purpose or reason is required.');
    }

    const isDemo = this.envFlag(env);
    const issuedIso = payload.issuedDate.includes('T')
      ? new Date(payload.issuedDate).toISOString()
      : new Date(`${payload.issuedDate}T12:00:00.000`).toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const variantRow = this.db
        .prepare(`
          SELECT v.*, u.allows_decimal, pt.is_active AS pt_active, c.is_active AS cat_active
          FROM variants v
          JOIN units_of_measure u ON u.code = v.unit_code
          JOIN product_types pt ON pt.id = v.product_type_id
          JOIN categories c ON c.id = pt.category_id
          WHERE v.id = ? AND v.is_demo = ?
        `)
        .get(payload.variantId, isDemo) as Record<string, unknown> | undefined;

      if (!variantRow) {
        throw new LedgerOperationError('NOT_FOUND', 'Variant not found in active ledger.', 404);
      }
      if (
        Number(variantRow.is_active) !== 1 ||
        Number(variantRow.pt_active) !== 1 ||
        Number(variantRow.cat_active) !== 1
      ) {
        throw new LedgerOperationError('INACTIVE_ITEM', 'Cannot issue stock from an inactive product or category.');
      }
      if (Number(variantRow.allows_decimal) === 0 && !Number.isInteger(qty)) {
        throw new LedgerOperationError(
          'INVALID_QUANTITY',
          `Unit "${String(variantRow.unit_code)}" requires a whole number quantity.`
        );
      }

      const staffRow = this.db
        .prepare('SELECT id, full_name FROM staff_members WHERE id = ? AND is_active = 1')
        .get(payload.performedBy) as { id: string; full_name: string } | undefined;
      if (!staffRow) {
        throw new LedgerOperationError('INVALID_STAFF', 'Acting staff member not found or inactive.');
      }

      const balanceRow = this.db
        .prepare('SELECT * FROM stock_balances WHERE variant_id = ?')
        .get(payload.variantId) as Record<string, unknown> | undefined;

      const available = roundQty(Number(balanceRow?.current_quantity ?? 0));
      if (qty > available) {
        throw new LedgerOperationError(
          'INSUFFICIENT_STOCK',
          `Cannot issue ${qty} ${String(variantRow.unit_code)}: only ${available} ${String(variantRow.unit_code)} available in store (negative stock is disabled).`,
          422
        );
      }

      const trackBatches = Number(variantRow.track_batches) === 1;
      const strategy = String(variantRow.allocation_strategy) as Variant['allocationStrategy'];

      let slices: Array<{ batchId: string | null; qty: number }> = [{ batchId: null, qty }];

      if (trackBatches || payload.batchId) {
        const batches = this.getVariantBatches(payload.variantId, env);
        const allocation = allocateBatchesForIssue(
          batches,
          qty,
          strategy === 'NONE' ? 'FIFO' : strategy,
          payload.batchId
        );
        if (!allocation.ok) {
          throw new LedgerOperationError(allocation.code, allocation.message, 422);
        }
        slices = allocation.allocations.map((a) => ({
          batchId: a.batchId,
          qty: a.allocatedQuantity,
        }));
      }

      let running = available;
      const createdIds: string[] = [];
      const baseNowMs = Date.now();
      const baseRef = makeReferenceNumber('TX-OUT', issuedIso);

      for (let idx = 0; idx < slices.length; idx++) {
        const slice = slices[idx];
        const before = running;
        const after = roundQty(before - slice.qty);
        if (after < 0) {
          throw new LedgerOperationError('INSUFFICIENT_STOCK', 'Negative stock is not permitted.', 422);
        }

        if (slice.batchId) {
          this.db
            .prepare('UPDATE batches SET remaining_quantity = ROUND(remaining_quantity - ?, 3) WHERE id = ?')
            .run(slice.qty, slice.batchId);
        }

        const txId = `tx-${randomUUID()}`;
        const ref = slices.length > 1 ? `${baseRef}-${String(idx + 1).padStart(2, '0')}` : baseRef;
        const sliceCreatedAt = new Date(baseNowMs + idx).toISOString();

        this.db
          .prepare(
            `INSERT INTO stock_transactions (
              id, reference_number, variant_id, batch_id, transaction_type,
              quantity, signed_quantity, balance_before, balance_after,
              transaction_date, supplier_id, reason, department_or_project, recipient_name,
              notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at
            ) VALUES (?, ?, ?, ?, 'stock_out', ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
          )
          .run(
            txId,
            ref,
            payload.variantId,
            slice.batchId,
            slice.qty,
            -slice.qty,
            before,
            after,
            issuedIso,
            reason,
            payload.departmentOrProject?.trim() || null,
            payload.recipientName?.trim() || null,
            payload.notes?.trim() || null,
            staffRow.id,
            isDemo,
            sliceCreatedAt
          );

        createdIds.push(txId);
        running = after;
      }

      const nowIso = new Date(baseNowMs + slices.length).toISOString();

      const prevLast = balanceRow?.last_transaction_at ? String(balanceRow.last_transaction_at) : null;
      const nextLast = !prevLast || issuedIso > prevLast ? issuedIso : prevLast;

      this.db
        .prepare(
          `UPDATE stock_balances
           SET current_quantity = ?, total_issued = total_issued + ?, last_transaction_at = ?, updated_at = ?
           WHERE variant_id = ?`
        )
        .run(running, qty, nextLast, nowIso, payload.variantId);

      this.syncVariantAlerts(payload.variantId, running, variantRow, isDemo);

      this.db.exec('COMMIT');

      return createdIds.map((txId) => {
        const row = this.db
          .prepare(
            `SELECT t.*, b.batch_number, s.name AS supplier_name, sm.full_name AS performed_by_name
             FROM stock_transactions t
             LEFT JOIN batches b ON b.id = t.batch_id
             LEFT JOIN suppliers s ON s.id = t.supplier_id
             JOIN staff_members sm ON sm.id = t.performed_by
             WHERE t.id = ?`
          )
          .get(txId) as Record<string, unknown>;
        return this.mapTxRow(row);
      });
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private syncVariantAlerts(
    variantId: string,
    balance: number,
    variantRow: Record<string, unknown>,
    isDemo: number
  ): void {
    const txRows = this.db
      .prepare(
        `SELECT transaction_type, quantity, signed_quantity, balance_before, transaction_date, created_at
         FROM stock_transactions
         WHERE variant_id = ?
         ORDER BY transaction_date ASC, created_at ASC`
      )
      .all(variantId) as Array<Record<string, unknown>>;

    const mappedTxs: LedgerReferenceTx[] = txRows.map((tr) => ({
      transactionType: String(tr.transaction_type) as LedgerReferenceTx['transactionType'],
      quantity: roundQty(Number(tr.quantity)),
      signedQuantity: roundQty(Number(tr.signed_quantity)),
      balanceBefore: roundQty(Number(tr.balance_before)),
      transactionDate: String(tr.transaction_date),
      createdAt: String(tr.created_at),
    }));

    const refQty = computeStockReferenceQuantity(
      mappedTxs,
      Number(variantRow.reorder_quantity ?? 0)
    );
    const minPct = Number(variantRow.min_stock_threshold);
    const critPct = Number(variantRow.critical_stock_threshold);
    const resolved = resolvePercentThresholds(minPct, critPct, refQty);
    const remainingPct = computeRemainingStockPercent(balance, refQty);

    const status = computeStockStatus(
      balance,
      resolved.effectiveMinQuantity,
      resolved.effectiveCriticalQuantity,
      Number(variantRow.is_active) === 1
    );

    const targetAlert =
      status === 'out_of_stock' || status === 'critical' || status === 'low_stock'
        ? status === 'critical'
          ? 'critical_stock'
          : status
        : null;

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE notifications
         SET resolved_at = ?
         WHERE variant_id = ? AND batch_id IS NULL
           AND alert_type IN ('low_stock', 'critical_stock', 'out_of_stock')
           AND resolved_at IS NULL
           AND (? IS NULL OR alert_type <> ?)`
      )
      .run(now, variantId, targetAlert, targetAlert);

    if (targetAlert) {
      const exists = this.db
        .prepare(
          `SELECT id FROM notifications
           WHERE variant_id = ? AND batch_id IS NULL AND alert_type = ? AND is_demo = ? AND resolved_at IS NULL`
        )
        .get(variantId, targetAlert, isDemo);

      if (!exists) {
        const ptInfo = this.db
          .prepare(
            `SELECT pt.name AS product_type_name
             FROM variants v
             JOIN product_types pt ON pt.id = v.product_type_id
             WHERE v.id = ?`
          )
          .get(variantId) as { product_type_name: string } | undefined;
        const displayName = ptInfo?.product_type_name
          ? `${ptInfo.product_type_name} — ${String(variantRow.name)}`
          : String(variantRow.name);
        const severity = targetAlert === 'low_stock' ? 'warning' : 'critical';
        const title = `${displayName} (${String(variantRow.sku)}) — ${targetAlert.replaceAll('_', ' ')}`;
        const msg = `Current balance is ${balance} ${String(variantRow.unit_code)} (${remainingPct}% remaining; min level: ${minPct}% / ${resolved.effectiveMinQuantity} ${String(variantRow.unit_code)}).`;
        this.db
          .prepare(
            `INSERT INTO notifications (id, variant_id, batch_id, alert_type, severity, title, message, is_read, email_sent, whatsapp_sent, resolved_at, is_demo, created_at)
             VALUES (?, ?, NULL, ?, ?, ?, ?, 0, 0, 0, NULL, ?, ?)`
          )
          .run(`notif-${randomUUID().slice(0, 8)}`, variantId, targetAlert, severity, title, msg, isDemo, now);
      }
    }
  }

  getDashboardOverview(
    env: DataEnvironment,
    preset: DateFilterPreset = 'this_month',
    customStart?: string | null,
    customEnd?: string | null
  ): DashboardOverviewData {
    const isDemo = this.envFlag(env);
    const dateRange = resolveDateRange(preset, customStart, customEnd);
    const items = this.listCatalogueItems(env, false);

    // KPI aggregations
    const totalStockItems = items.length;
    const totalCategories = this.listCategories(env, false).length;
    let totalUnitsInStore = 0;
    let lowStockItems = 0;
    let outOfStockItems = 0;
    const unitMap = new Map<string, UnitBreakdownEntry>();

    for (const item of items) {
      totalUnitsInStore = roundQty(totalUnitsInStore + item.currentQuantity);
      if (item.stockStatus === 'low_stock' || item.stockStatus === 'critical') {
        lowStockItems += 1;
      } else if (item.stockStatus === 'out_of_stock') {
        outOfStockItems += 1;
      }

      const existing = unitMap.get(item.variant.unitCode) ?? {
        unitCode: item.variant.unitCode,
        totalUnits: 0,
        variantCount: 0,
      };
      existing.totalUnits = roundQty(existing.totalUnits + item.currentQuantity);
      existing.variantCount += 1;
      unitMap.set(item.variant.unitCode, existing);
    }

    // Actual transaction-derived totals across all recorded ledger history
    const allTxAgg = this.db
      .prepare(`
        SELECT
          COALESCE(SUM(CASE WHEN transaction_type IN ('opening', 'stock_in') THEN quantity ELSE 0 END), 0) AS received_total,
          COALESCE(SUM(CASE WHEN transaction_type = 'stock_out' THEN quantity ELSE 0 END), 0) AS issued_total,
          COALESCE(SUM(CASE WHEN transaction_type IN ('adjustment_in', 'adjustment_out', 'reversal') THEN signed_quantity ELSE 0 END), 0) AS adj_total
        FROM stock_transactions
        WHERE is_demo = ?
      `)
      .get(isDemo) as { received_total: number; issued_total: number; adj_total: number };

    const allTimeReceived = roundQty(Number(allTxAgg.received_total ?? 0));
    const allTimeIssued = roundQty(Number(allTxAgg.issued_total ?? 0));
    const allTimeAdjustments = roundQty(Number(allTxAgg.adj_total ?? 0));
    const consumablePool = roundQty(allTimeIssued + totalUnitsInStore);
    const usagePercent =
      consumablePool > 0 ? Math.min(100, Math.round((allTimeIssued / consumablePool) * 1000) / 10) : 0;

    const periodTxs = this.db
      .prepare(`
        SELECT t.*, v.sku, v.name AS variant_name, v.unit_code,
               pt.name AS product_type_name, c.name AS category_name,
               b.batch_number, s.name AS supplier_name, sm.full_name AS performed_by_name
        FROM stock_transactions t
        JOIN variants v ON v.id = t.variant_id
        JOIN product_types pt ON pt.id = v.product_type_id
        JOIN categories c ON c.id = pt.category_id
        LEFT JOIN batches b ON b.id = t.batch_id
        LEFT JOIN suppliers s ON s.id = t.supplier_id
        JOIN staff_members sm ON sm.id = t.performed_by
        WHERE t.is_demo = ? AND t.transaction_date >= ? AND t.transaction_date <= ?
        ORDER BY t.transaction_date DESC, t.created_at DESC
      `)
      .all(isDemo, dateRange.startIso, dateRange.endIso) as Array<Record<string, unknown>>;

    let stockReceivedInPeriod = 0;
    let stockIssuedInPeriod = 0;
    const issuedUnitMap = new Map<string, UnitBreakdownEntry>();
    for (const tx of periodTxs) {
      const type = String(tx.transaction_type);
      const qty = Number(tx.quantity);
      const unitCode = String(tx.unit_code);
      if (type === 'stock_in' || type === 'opening') {
        stockReceivedInPeriod = roundQty(stockReceivedInPeriod + qty);
      } else if (type === 'stock_out') {
        stockIssuedInPeriod = roundQty(stockIssuedInPeriod + qty);
        const entry = issuedUnitMap.get(unitCode) ?? {
          unitCode,
          totalUnits: 0,
          variantCount: 0,
        };
        entry.totalUnits = roundQty(entry.totalUnits + qty);
        entry.variantCount += 1;
        issuedUnitMap.set(unitCode, entry);
      }
    }

    // Build movement chart buckets within period
    const movementChart = this.buildMovementBuckets(periodTxs, dateRange.preset, dateRange.startIso, dateRange.endIso);

    // Build 6-month consumption trend (always 6-month view)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5, 1);
    sixMonthsAgo.setHours(0, 0, 0, 0);
    const sixMonthRows = this.db
      .prepare(
        `SELECT transaction_type, quantity, transaction_date
         FROM stock_transactions
         WHERE is_demo = ? AND transaction_date >= ?
         ORDER BY transaction_date ASC`
      )
      .all(isDemo, sixMonthsAgo.toISOString()) as Array<{
        transaction_type: string;
        quantity: number;
        transaction_date: string;
      }>;

    const monthlyMap = new Map<string, MovementBucketPoint>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      monthlyMap.set(key, { label, dateKey: key, received: 0, issued: 0, netChange: 0 });
    }
    for (const row of sixMonthRows) {
      const key = row.transaction_date.slice(0, 7);
      const bucket = monthlyMap.get(key);
      if (!bucket) continue;
      if (row.transaction_type === 'stock_in' || row.transaction_type === 'opening') {
        bucket.received = roundQty(bucket.received + row.quantity);
      } else if (row.transaction_type === 'stock_out') {
        bucket.issued = roundQty(bucket.issued + row.quantity);
      }
      bucket.netChange = roundQty(bucket.received - bucket.issued);
    }

    // Low stock & out of stock items sorted by urgency
    const severityOrder = { out_of_stock: 0, critical: 1, low_stock: 2, healthy: 3, inactive: 4 };
    const lowStockMaterials = items
      .filter((i) => i.stockStatus === 'out_of_stock' || i.stockStatus === 'critical' || i.stockStatus === 'low_stock')
      .sort((a, b) => severityOrder[a.stockStatus] - severityOrder[b.stockStatus] || a.currentQuantity - b.currentQuantity)
      .slice(0, 8);

    // Recent transactions (all active env transactions, latest 10)
    const recentRows = this.db
      .prepare(`
        SELECT t.*, v.sku, v.name AS variant_name, v.unit_code,
               pt.name AS product_type_name, c.name AS category_name,
               b.batch_number, s.name AS supplier_name, sm.full_name AS performed_by_name
        FROM stock_transactions t
        JOIN variants v ON v.id = t.variant_id
        JOIN product_types pt ON pt.id = v.product_type_id
        JOIN categories c ON c.id = pt.category_id
        LEFT JOIN batches b ON b.id = t.batch_id
        LEFT JOIN suppliers s ON s.id = t.supplier_id
        JOIN staff_members sm ON sm.id = t.performed_by
        WHERE t.is_demo = ?
        ORDER BY t.transaction_date DESC, t.created_at DESC
        LIMIT 10
      `)
      .all(isDemo) as Array<Record<string, unknown>>;

    const recentTransactions: RecentTransactionView[] = recentRows.map((r) => ({
      ...this.mapTxRow(r),
      sku: String(r.sku),
      variantName: String(r.variant_name),
      productTypeName: String(r.product_type_name),
      categoryName: String(r.category_name),
      unitCode: String(r.unit_code),
    }));

    // Most Frequently Issued Materials in selected period
    const freqMap = new Map<string, { total: number; count: number }>();
    for (const tx of periodTxs) {
      if (String(tx.transaction_type) !== 'stock_out') continue;
      const vid = String(tx.variant_id);
      const curr = freqMap.get(vid) ?? { total: 0, count: 0 };
      curr.total = roundQty(curr.total + Number(tx.quantity));
      curr.count += 1;
      freqMap.set(vid, curr);
    }

    const mostFrequentlyIssued: FrequentIssuedMaterial[] = Array.from(freqMap.entries())
      .map(([variantId, stats]) => {
        const item = items.find((i) => i.variant.id === variantId);
        if (!item) return null;
        const txs = this.getVariantTransactions(variantId, env);
        const { estimatedDays } = estimateDaysRemaining(txs, item.currentQuantity);
        return {
          variantId,
          variantName: item.variant.name,
          productTypeName: item.productType.name,
          categoryName: item.category.name,
          sku: item.variant.sku,
          unitCode: item.variant.unitCode,
          totalIssuedInPeriod: stats.total,
          issueCount: stats.count,
          currentQuantity: item.currentQuantity,
          estimatedDaysRemaining: estimatedDays,
        };
      })
      .filter((x): x is FrequentIssuedMaterial => x !== null)
      .sort((a, b) => b.totalIssuedInPeriod - a.totalIssuedInPeriod)
      .slice(0, 6);

    // Inventory Category Breakdown
    const catMap = new Map<string, CategoryBreakdownItem>();
    for (const item of items) {
      const existing = catMap.get(item.category.id) ?? {
        categoryId: item.category.id,
        categoryName: item.category.name,
        variantCount: 0,
        totalUnits: 0,
        lowStockCount: 0,
        outOfStockCount: 0,
        sharePercent: 0,
      };
      existing.variantCount += 1;
      existing.totalUnits = roundQty(existing.totalUnits + item.currentQuantity);
      if (item.stockStatus === 'low_stock' || item.stockStatus === 'critical') existing.lowStockCount += 1;
      if (item.stockStatus === 'out_of_stock') existing.outOfStockCount += 1;
      catMap.set(item.category.id, existing);
    }

    const categoryBreakdown = Array.from(catMap.values())
      .map((c) => ({
        ...c,
        sharePercent:
          totalUnitsInStore > 0 ? Math.round((c.totalUnits / totalUnitsInStore) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.totalUnits - a.totalUnits);

    return {
      environment: env,
      dateRange,
      kpis: {
        totalStockItems,
        totalCategories,
        totalUnitsInStore,
        unitBreakdowns: Array.from(unitMap.values()).sort((a, b) => b.totalUnits - a.totalUnits),
        lowStockItems,
        outOfStockItems,
        stockReceivedInPeriod,
        stockIssuedInPeriod,
        issuedUnitBreakdowns: Array.from(issuedUnitMap.values()).sort((a, b) => b.totalUnits - a.totalUnits),
        allTimeReceived,
        allTimeIssued,
        allTimeAdjustments,
        usagePercent,
      },
      movementChart,
      monthlyConsumptionTrend: Array.from(monthlyMap.values()),
      lowStockMaterials,
      recentTransactions,
      mostFrequentlyIssued,
      categoryBreakdown,
    };
  }

  private buildMovementBuckets(
    txRows: Array<Record<string, unknown>>,
    preset: DateFilterPreset,
    startIso: string,
    endIso: string
  ): MovementBucketPoint[] {
    const start = new Date(startIso);
    const end = new Date(endIso);
    const diffDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86_400_000));
    const useMonthly = preset === 'this_year' || diffDays > 65;

    const buckets = new Map<string, MovementBucketPoint>();

    if (useMonthly) {
      const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
      while (cursor <= end) {
        const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
        buckets.set(key, {
          label: cursor.toLocaleDateString('en-US', { month: 'short' }),
          dateKey: key,
          received: 0,
          issued: 0,
          netChange: 0,
        });
        cursor.setMonth(cursor.getMonth() + 1);
      }
    } else {
      const cursor = new Date(start);
      cursor.setHours(0, 0, 0, 0);
      while (cursor <= end) {
        const key = cursor.toISOString().slice(0, 10);
        const label = cursor.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        buckets.set(key, { label, dateKey: key, received: 0, issued: 0, netChange: 0 });
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    for (const row of txRows) {
      const dt = String(row.transaction_date);
      const key = useMonthly ? dt.slice(0, 7) : dt.slice(0, 10);
      const bucket = buckets.get(key);
      if (!bucket) continue;
      const type = String(row.transaction_type);
      const qty = Number(row.quantity);
      if (type === 'stock_in' || type === 'opening') {
        bucket.received = roundQty(bucket.received + qty);
      } else if (type === 'stock_out') {
        bucket.issued = roundQty(bucket.issued + qty);
      }
      bucket.netChange = roundQty(bucket.received - bucket.issued);
    }

    return Array.from(buckets.values());
  }

  listRecentTransactions(env: DataEnvironment, limit = 30): RecentTransactionView[] {
    const isDemo = this.envFlag(env);
    const rows = this.db
      .prepare(`
        SELECT t.*, v.sku, v.name AS variant_name, v.unit_code,
               pt.name AS product_type_name, c.name AS category_name,
               b.batch_number, s.name AS supplier_name, sm.full_name AS performed_by_name
        FROM stock_transactions t
        JOIN variants v ON v.id = t.variant_id
        JOIN product_types pt ON pt.id = v.product_type_id
        JOIN categories c ON c.id = pt.category_id
        LEFT JOIN batches b ON b.id = t.batch_id
        LEFT JOIN suppliers s ON s.id = t.supplier_id
        JOIN staff_members sm ON sm.id = t.performed_by
        WHERE t.is_demo = ?
        ORDER BY t.transaction_date DESC, t.created_at DESC
        LIMIT ?
      `)
      .all(isDemo, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      ...this.mapTxRow(r),
      sku: String(r.sku),
      variantName: String(r.variant_name),
      productTypeName: String(r.product_type_name),
      categoryName: String(r.category_name),
      unitCode: String(r.unit_code),
    }));
  }

  listNotifications(env: DataEnvironment): NotificationItem[] {
    const isDemo = this.envFlag(env);
    // Synchronize active alerts for all active variants so seed & existing balances stay accurate
    const items = this.listCatalogueItems(env, false);
    for (const item of items) {
      if (
        item.stockStatus === 'out_of_stock' ||
        item.stockStatus === 'critical' ||
        item.stockStatus === 'low_stock'
      ) {
        this.syncVariantAlerts(
          item.variant.id,
          item.currentQuantity,
          {
            name: `${item.productType.name} — ${item.variant.name}`,
            sku: item.variant.sku,
            unit_code: item.variant.unitCode,
            min_stock_threshold: item.variant.minStockThreshold,
            critical_stock_threshold: item.variant.criticalStockThreshold,
            reorder_quantity: item.variant.reorderQuantity,
            is_active: item.variant.isActive ? 1 : 0,
          },
          isDemo
        );
      }
    }

    const rows = this.db
      .prepare(`
        SELECT * FROM notifications
        WHERE is_demo = ? AND resolved_at IS NULL
        ORDER BY
          CASE severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
          created_at DESC
      `)
      .all(isDemo) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      variantId: r.variant_id ? String(r.variant_id) : null,
      batchId: r.batch_id ? String(r.batch_id) : null,
      alertType: String(r.alert_type),
      severity: String(r.severity) as NotificationItem['severity'],
      title: String(r.title),
      message: String(r.message),
      isRead: Number(r.is_read) === 1,
      emailSent: Number(r.email_sent ?? 0) === 1,
      whatsappSent: Number(r.whatsapp_sent ?? 0) === 1,
      createdAt: String(r.created_at),
    }));
  }

  getCriticalAlertState(
    variantId: string,
    env: DataEnvironment
  ): {
    notificationId: string | null;
    alertType: string | null;
    emailSent: boolean;
    whatsappSent: boolean;
  } {
    const isDemo = this.envFlag(env);
    const balRow = this.db
      .prepare('SELECT current_quantity FROM stock_balances WHERE variant_id = ?')
      .get(variantId) as { current_quantity: number } | undefined;
    const varRow = this.db
      .prepare('SELECT * FROM variants WHERE id = ? AND is_demo = ?')
      .get(variantId, isDemo) as Record<string, unknown> | undefined;

    if (balRow && varRow) {
      this.syncVariantAlerts(
        variantId,
        roundQty(Number(balRow.current_quantity ?? 0)),
        varRow,
        isDemo
      );
    }

    const row = this.db
      .prepare(
        `SELECT id, alert_type, email_sent, whatsapp_sent
         FROM notifications
         WHERE variant_id = ?
           AND batch_id IS NULL
           AND is_demo = ?
           AND resolved_at IS NULL
           AND alert_type IN ('low_stock', 'critical_stock', 'out_of_stock')
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .get(variantId, isDemo) as
      | { id: string; alert_type: string; email_sent: number; whatsapp_sent: number }
      | undefined;

    if (!row) {
      return {
        notificationId: null,
        alertType: null,
        emailSent: false,
        whatsappSent: false,
      };
    }

    return {
      notificationId: row.id,
      alertType: row.alert_type,
      emailSent: Number(row.email_sent ?? 0) === 1,
      whatsappSent: Number(row.whatsapp_sent ?? 0) === 1,
    };
  }

  markCriticalAlertSent(
    variantId: string,
    env: DataEnvironment,
    channel: 'email' | 'whatsapp'
  ): void {
    const col = channel === 'email' ? 'email_sent' : 'whatsapp_sent';
    this.db
      .prepare(
        `UPDATE notifications
         SET ${col} = 1
         WHERE variant_id = ?
           AND batch_id IS NULL
           AND is_demo = ?
           AND resolved_at IS NULL
           AND alert_type IN ('low_stock', 'critical_stock', 'out_of_stock')`
      )
      .run(variantId, this.envFlag(env));
  }

  markNotificationRead(notificationId: string, env: DataEnvironment): void {
    this.db
      .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND is_demo = ?')
      .run(notificationId, this.envFlag(env));
  }

  markAllNotificationsRead(env: DataEnvironment): void {
    this.db
      .prepare('UPDATE notifications SET is_read = 1 WHERE is_demo = ? AND resolved_at IS NULL')
      .run(this.envFlag(env));
  }

  getReportSummary(
    env: DataEnvironment,
    preset: ReportDatePreset = 'this_month',
    customStart?: string | null,
    customEnd?: string | null,
    filters?: ReportFiltersInput,
    reportType: ReportType = 'stock_usage'
  ): ReportSummaryData {
    const resolved = resolveReportDateRange(preset, customStart, customEnd);
    const { startIso, endIso, label } = resolved;
    const startMs = Date.parse(startIso);
    const endMs = Date.parse(endIso);

    const catalogueItems = this.listCatalogueItems(env, true).filter((item) => {
      if (filters?.categoryId && item.category.id !== filters.categoryId) return false;
      if (filters?.productTypeId && item.productType.id !== filters.productTypeId) return false;
      if (filters?.variantId && item.variant.id !== filters.variantId) return false;
      return true;
    });

    const rows: ReportVariantRow[] = [];
    const receivedRows: ReportReceivedRow[] = [];
    const usedRows: ReportUsedRow[] = [];
    const transactionRows: RecentTransactionView[] = [];
    const unitMap = new Map<string, UnitPeriodSummary>();

    const staffList = this.listStaff();
    const staffAccumMap = new Map<
      string,
      {
        staff: StaffMember;
        receiptsCount: number;
        issuesCount: number;
        adjustmentsCount: number;
        receivedByUnit: Map<string, number>;
        usedByUnit: Map<string, number>;
        lastActivityAt: string | null;
      }
    >();
    for (const s of staffList) {
      staffAccumMap.set(s.id, {
        staff: s,
        receiptsCount: 0,
        issuesCount: 0,
        adjustmentsCount: 0,
        receivedByUnit: new Map<string, number>(),
        usedByUnit: new Map<string, number>(),
        lastActivityAt: null,
      });
    }

    let openingStock = 0;
    let received = 0;
    let used = 0;
    let adjustments = 0;
    let closingStock = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const matchingVariantIds = new Set<string>();
    const txFilterStaffId = filters?.staffId || undefined;
    const txFilterType =
      filters?.transactionType && filters.transactionType !== 'all'
        ? filters.transactionType
        : undefined;

    for (const item of catalogueItems) {
      const allTxs = this.getVariantTransactions(item.variant.id, env);
      const periodSummary = computePeriodLedgerSummary(allTxs, startIso, endIso);
      const cumulativeSummary = computePeriodLedgerSummary(allTxs, undefined, endIso);
      const refAtClosing = computeStockReferenceQuantity(
        allTxs,
        item.variant.reorderQuantity,
        endIso
      );
      const resolvedAtClosing = resolvePercentThresholds(
        item.variant.minStockThreshold,
        item.variant.criticalStockThreshold,
        refAtClosing
      );
      const remainingPctAtClosing = computeRemainingStockPercent(
        periodSummary.closingQuantity,
        refAtClosing
      );

      // Historical / period-closing stock status evaluated at exact closing balance on endIso
      const statusAtClosing = computeStockStatus(
        periodSummary.closingQuantity,
        resolvedAtClosing.effectiveMinQuantity,
        resolvedAtClosing.effectiveCriticalQuantity,
        item.variant.isActive && item.productType.isActive && item.category.isActive
      );

      if (filters?.stockStatus && filters.stockStatus !== 'all') {
        if (filters.stockStatus === 'low_stock') {
          if (statusAtClosing !== 'low_stock' && statusAtClosing !== 'critical') continue;
        } else if (statusAtClosing !== filters.stockStatus) {
          continue;
        }
      }

      // Period transactions for this item respecting optional staff / transactionType filters
      const itemPeriodTxs = allTxs.filter((tx) => {
        const ms = Date.parse(tx.transactionDate);
        if (ms < startMs || ms > endMs) return false;
        if (txFilterStaffId && tx.performedBy !== txFilterStaffId) return false;
        if (txFilterType && tx.transactionType !== txFilterType) return false;
        return true;
      });

      // If user explicitly filtered by staff member or tx type, restrict variant rows to items with matching movements
      if ((txFilterStaffId || txFilterType) && itemPeriodTxs.length === 0) {
        continue;
      }

      matchingVariantIds.add(item.variant.id);

      // When filtered by staff/txType, compute received/used/adjustments for the filtered subset while preserving true ledger opening/closing
      let rowReceived = periodSummary.stockReceived;
      let rowUsed = periodSummary.stockIssued;
      let rowAdjustments = periodSummary.netAdjustments;
      if (txFilterStaffId || txFilterType) {
        rowReceived = 0;
        rowUsed = 0;
        rowAdjustments = 0;
        for (const tx of itemPeriodTxs) {
          if (tx.transactionType === 'opening' || tx.transactionType === 'stock_in') {
            rowReceived = roundQty(rowReceived + tx.quantity);
          } else if (tx.transactionType === 'stock_out') {
            rowUsed = roundQty(rowUsed + tx.quantity);
          } else {
            rowAdjustments = roundQty(rowAdjustments + tx.signedQuantity);
          }
        }
      }

      openingStock = roundQty(openingStock + periodSummary.openingQuantity);
      received = roundQty(received + rowReceived);
      used = roundQty(used + rowUsed);
      adjustments = roundQty(adjustments + rowAdjustments);
      closingStock = roundQty(closingStock + periodSummary.closingQuantity);

      if (statusAtClosing === 'low_stock' || statusAtClosing === 'critical') {
        lowStockCount += 1;
      } else if (statusAtClosing === 'out_of_stock') {
        outOfStockCount += 1;
      }

      const uSummary = unitMap.get(item.variant.unitCode) ?? {
        unitCode: item.variant.unitCode,
        variantCount: 0,
        openingStock: 0,
        received: 0,
        used: 0,
        adjustments: 0,
        closingStock: 0,
      };
      uSummary.variantCount += 1;
      uSummary.openingStock = roundQty(uSummary.openingStock + periodSummary.openingQuantity);
      uSummary.received = roundQty(uSummary.received + rowReceived);
      uSummary.used = roundQty(uSummary.used + rowUsed);
      uSummary.adjustments = roundQty(uSummary.adjustments + rowAdjustments);
      uSummary.closingStock = roundQty(uSummary.closingStock + periodSummary.closingQuantity);
      unitMap.set(item.variant.unitCode, uSummary);

      rows.push({
        variantId: item.variant.id,
        sku: item.variant.sku,
        variantName: item.productType.isStandalone
          ? item.productType.name
          : item.variant.name,
        productTypeName: item.productType.name,
        categoryName: item.category.name,
        isStandalone: item.productType.isStandalone,
        unitCode: item.variant.unitCode,
        minStockThreshold: item.variant.minStockThreshold,
        stockReferenceQuantity: refAtClosing,
        effectiveMinQuantity: resolvedAtClosing.effectiveMinQuantity,
        remainingPercent: remainingPctAtClosing,
        openingStock: periodSummary.openingQuantity,
        received: rowReceived,
        used: rowUsed,
        adjustments: rowAdjustments,
        closingStock: periodSummary.closingQuantity,
        cumulativeReceived: cumulativeSummary.stockReceived,
        cumulativeUsed: cumulativeSummary.stockIssued,
        cumulativeAdjustments: cumulativeSummary.netAdjustments,
        stockStatus: statusAtClosing,
      });

      for (const tx of itemPeriodTxs) {
        transactionRows.push({
          ...tx,
          sku: item.variant.sku,
          variantName: item.productType.isStandalone
            ? item.productType.name
            : item.variant.name,
          productTypeName: item.productType.name,
          categoryName: item.category.name,
          unitCode: item.variant.unitCode,
        });

        if (tx.transactionType === 'stock_in' || tx.transactionType === 'opening') {
          receivedRows.push({
            id: tx.id,
            date: tx.transactionDate,
            categoryName: item.category.name,
            productTypeName: item.productType.name,
            variantName: item.productType.isStandalone
              ? item.productType.name
              : item.variant.name,
            sku: item.variant.sku,
            quantity: tx.quantity,
            unitCode: item.variant.unitCode,
            supplierName: tx.supplierName ?? null,
            performedByName: tx.performedByName,
            referenceNumber: tx.referenceNumber,
            notes: tx.notes,
          });
        } else if (tx.transactionType === 'stock_out') {
          usedRows.push({
            id: tx.id,
            date: tx.transactionDate,
            categoryName: item.category.name,
            productTypeName: item.productType.name,
            variantName: item.productType.isStandalone
              ? item.productType.name
              : item.variant.name,
            sku: item.variant.sku,
            quantity: tx.quantity,
            unitCode: item.variant.unitCode,
            reason: tx.reason,
            performedByName: tx.performedByName,
            referenceNumber: tx.referenceNumber,
            notes: tx.notes,
          });
        }

        const staffEntry = staffAccumMap.get(tx.performedBy);
        if (staffEntry) {
          if (tx.transactionType === 'stock_in' || tx.transactionType === 'opening') {
            staffEntry.receiptsCount += 1;
            staffEntry.receivedByUnit.set(
              item.variant.unitCode,
              roundQty((staffEntry.receivedByUnit.get(item.variant.unitCode) ?? 0) + tx.quantity)
            );
          } else if (tx.transactionType === 'stock_out') {
            staffEntry.issuesCount += 1;
            staffEntry.usedByUnit.set(
              item.variant.unitCode,
              roundQty((staffEntry.usedByUnit.get(item.variant.unitCode) ?? 0) + tx.quantity)
            );
          } else {
            staffEntry.adjustmentsCount += 1;
          }
          if (!staffEntry.lastActivityAt || tx.transactionDate > staffEntry.lastActivityAt) {
            staffEntry.lastActivityAt = tx.transactionDate;
          }
        }
      }
    }

    receivedRows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    usedRows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    transactionRows.sort(
      (a, b) =>
        Date.parse(b.transactionDate) - Date.parse(a.transactionDate) ||
        Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );

    const staffRows: ReportStaffRow[] = Array.from(staffAccumMap.values())
      .filter((s) => !txFilterStaffId || s.staff.id === txFilterStaffId)
      .map((s) => ({
        staffId: s.staff.id,
        staffName: s.staff.fullName,
        role: s.staff.role,
        receiptsCount: s.receiptsCount,
        issuesCount: s.issuesCount,
        adjustmentsCount: s.adjustmentsCount,
        receivedByUnit: Array.from(s.receivedByUnit.entries()).map(([unitCode, quantity]) => ({
          unitCode,
          quantity,
        })),
        usedByUnit: Array.from(s.usedByUnit.entries()).map(([unitCode, quantity]) => ({
          unitCode,
          quantity,
        })),
        lastActivityAt: s.lastActivityAt,
      }));

    const isDemo = this.envFlag(env);
    const periodRows = (
      this.db
        .prepare(
          `SELECT variant_id, transaction_type, quantity, transaction_date, performed_by
           FROM stock_transactions
           WHERE is_demo = ? AND transaction_date >= ? AND transaction_date <= ?
           ORDER BY transaction_date ASC`
        )
        .all(isDemo, startIso, endIso) as Array<Record<string, unknown>>
    ).filter((r) => {
      if (!matchingVariantIds.has(String(r.variant_id))) return false;
      if (txFilterStaffId && String(r.performed_by) !== txFilterStaffId) return false;
      if (txFilterType && String(r.transaction_type) !== txFilterType) return false;
      return true;
    });

    const chartPreset: DateFilterPreset =
      preset === 'this_year' ||
        preset === 'last_year' ||
        preset === 'last_3_months'
        ? 'this_year'
        : 'this_month';

    const chart = this.buildMovementBuckets(
      periodRows,
      chartPreset,
      startIso,
      endIso
    );

    const unitSummaries = Array.from(unitMap.values()).sort(
      (a, b) => b.variantCount - a.variantCount
    );

    return {
      environment: env,
      reportType,
      dateRange: { preset, startIso, endIso, label },
      summary: {
        totalUniqueItems: rows.length,
        lowStockCount,
        outOfStockCount,
        unitSummaries,
      },
      totals: {
        openingStock,
        received,
        used,
        adjustments,
        closingStock,
      },
      chart,
      rows,
      receivedRows,
      usedRows,
      staffRows,
      transactionRows,
    };
  }

  recordReportLog(
    input: {
      generatedBy: string;
      reportType: ReportType;
      format: 'preview' | 'xlsx' | 'pdf';
      dateRangeLabel: string;
      filtersSummary: string;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): ReportAuditLogEntry {
    if (!canRolePerform(actorRole, 'view_reports')) {
      throw new LedgerOperationError('FORBIDDEN', 'Unauthorized to generate reports.', 403);
    }
    if ((input.format === 'xlsx' || input.format === 'pdf') && !canRolePerform(actorRole, 'export_reports')) {
      throw new LedgerOperationError('FORBIDDEN', 'Unauthorized to export reports.', 403);
    }

    const id = `rep-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const isDemo = this.envFlag(env);

    this.db
      .prepare(
        `INSERT INTO report_logs (id, generated_by, report_type, export_format, date_range_label, filters_summary, is_demo, generated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.generatedBy,
        input.reportType,
        input.format,
        input.dateRangeLabel,
        input.filtersSummary,
        isDemo,
        now
      );

    const staff = this.listStaff().find((s) => s.id === input.generatedBy);
    return {
      id,
      generatedBy: input.generatedBy,
      generatedByName: staff?.fullName ?? 'Staff',
      reportType: input.reportType,
      format: input.format,
      dateRangeLabel: input.dateRangeLabel,
      filtersSummary: input.filtersSummary,
      generatedAt: now,
    };
  }

  listReportLogs(env: DataEnvironment, limit = 15): ReportAuditLogEntry[] {
    const rows = this.db
      .prepare(`
        SELECT l.*, sm.full_name AS generated_by_name
        FROM report_logs l
        JOIN staff_members sm ON sm.id = l.generated_by
        WHERE l.is_demo = ?
        ORDER BY l.generated_at DESC
        LIMIT ?
      `)
      .all(this.envFlag(env), limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      generatedBy: String(r.generated_by),
      generatedByName: String(r.generated_by_name ?? 'Staff'),
      reportType: String(r.report_type) as ReportType,
      format: String(r.export_format) as ReportAuditLogEntry['format'],
      dateRangeLabel: String(r.date_range_label),
      filtersSummary: String(r.filters_summary),
      generatedAt: String(r.generated_at),
    }));
  }

  private generateUniqueSku(
    categoryName: string,
    productName: string,
    variantName: string,
    isDemo: number
  ): string {
    const codeOf = (txt: string, len: number) =>
      txt
        .replace(/[^a-zA-Z0-9\s]/g, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.slice(0, len))
        .join('')
        .toUpperCase()
        .slice(0, len) || 'ITM';

    const base = `${codeOf(categoryName, 3)}-${codeOf(productName, 4)}-${codeOf(variantName || productName, 3)}`;
    let candidate = base;
    let suffix = 1;
    while (
      this.db
        .prepare('SELECT id FROM variants WHERE sku = ? AND is_demo = ?')
        .get(candidate, isDemo)
    ) {
      suffix += 1;
      candidate = `${base}-${suffix}`;
    }
    return candidate;
  }

  /**
   * Simple 1-step "Add New Item" flow: finds or creates Category, finds or creates Product Type
   * (standalone or multi-variant), auto-generates unique SKU if blank, and records optional opening stock.
   */
  createQuickItem(
    input: QuickItemPayload & { performedBy: string },
    env: DataEnvironment,
    actorRole: StaffRole
  ): { category: Category; productType: ProductType; variant: Variant } {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Only Administrators or Inventory Managers can add inventory items.',
        403
      );
    }

    const isDemo = this.envFlag(env);
    let category: Category;
    if (input.newCategoryName?.trim()) {
      const catName = input.newCategoryName.trim();
      const slug = slugify(catName);
      const existingCat = this.listCategories(env, true).find((c) => c.slug === slug);
      category = existingCat ?? this.createCategory({ name: catName }, env, actorRole);
    } else if (input.categoryId) {
      const found = this.listCategories(env, true).find((c) => c.id === input.categoryId);
      if (!found) {
        throw new LedgerOperationError('NOT_FOUND', 'Selected category not found.', 404);
      }
      category = found;
    } else {
      throw new LedgerOperationError('INVALID_INPUT', 'Select or enter a category.');
    }

    const ptName = input.productTypeName.trim();
    if (!ptName) {
      throw new LedgerOperationError('INVALID_INPUT', 'Product name is required.');
    }

    const ptSlug = slugify(ptName);
    let productType = this.listProductTypes(env, category.id, true).find(
      (pt) => pt.slug === ptSlug
    );
    if (!productType) {
      productType = this.createProductType(
        {
          categoryId: category.id,
          name: ptName,
          isStandalone: input.isStandalone,
        },
        env,
        actorRole
      );
    }

    const variantName = input.isStandalone
      ? ptName
      : input.variantName?.trim() || 'Standard';
    const sku = input.sku?.trim()
      ? input.sku.trim().toUpperCase()
      : this.generateUniqueSku(category.name, ptName, variantName, isDemo);

    const variant = this.createVariant(
      {
        productTypeId: productType.id,
        name: variantName,
        sku,
        unitCode: input.unitCode,
        minStockThreshold: input.minStockThreshold,
        reorderQuantity: input.reorderQuantity ?? Math.max(input.openingQuantity ?? 0, 100),
        openingQuantity: input.openingQuantity ?? 0,
        performedBy: input.performedBy,
      },
      env,
      actorRole
    );

    return { category, productType, variant };
  }

  /**
   * Authorized Stock Adjustment (Administrator only)
   */
  recordAdjustment(
    payload: AdjustmentPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): StockTransaction {
    if (!canRolePerform(actorRole, 'approve_adjustment')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Only Administrators may record authorized stock adjustments.',
        403
      );
    }

    const qty = roundQty(payload.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new LedgerOperationError('INVALID_QUANTITY', 'Adjustment quantity must be greater than 0.');
    }
    const reason = payload.reason.trim();
    if (!reason) {
      throw new LedgerOperationError('REASON_REQUIRED', 'Adjustment reason is required.');
    }

    const isDemo = this.envFlag(env);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const variantRow = this.db
        .prepare('SELECT * FROM variants WHERE id = ? AND is_demo = ?')
        .get(payload.variantId, isDemo) as Record<string, unknown> | undefined;
      if (!variantRow) {
        throw new LedgerOperationError('NOT_FOUND', 'Variant not found.', 404);
      }

      const staffRow = this.db
        .prepare('SELECT id FROM staff_members WHERE id = ? AND is_active = 1')
        .get(payload.performedBy) as { id: string } | undefined;
      if (!staffRow) {
        throw new LedgerOperationError('INVALID_STAFF', 'Staff member not found.');
      }

      const balRow = this.db
        .prepare('SELECT * FROM stock_balances WHERE variant_id = ?')
        .get(payload.variantId) as Record<string, unknown> | undefined;
      const before = roundQty(Number(balRow?.current_quantity ?? 0));
      const signed = payload.direction === 'increase' ? qty : -qty;
      const after = roundQty(before + signed);
      if (after < 0) {
        throw new LedgerOperationError(
          'INSUFFICIENT_STOCK',
          `Adjustment would cause negative stock (${after}).`,
          422
        );
      }

      const nowIso = new Date().toISOString();
      const txId = `tx-${randomUUID()}`;
      const ref = makeReferenceNumber('TX-ADJ', nowIso);
      const txType = payload.direction === 'increase' ? 'adjustment_in' : 'adjustment_out';

      this.db
        .prepare(
          `INSERT INTO stock_transactions (
            id, reference_number, variant_id, batch_id, transaction_type,
            quantity, signed_quantity, balance_before, balance_after,
            transaction_date, supplier_id, reason, department_or_project, recipient_name,
            notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at
          ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, ?, ?, ?, NULL, ?, ?)`
        )
        .run(
          txId,
          ref,
          payload.variantId,
          txType,
          qty,
          signed,
          before,
          after,
          nowIso,
          reason,
          payload.notes?.trim() || null,
          staffRow.id,
          staffRow.id,
          isDemo,
          nowIso
        );

      this.db
        .prepare(
          `UPDATE stock_balances
           SET current_quantity = ?, net_adjustments = net_adjustments + ?, last_transaction_at = ?, updated_at = ?
           WHERE variant_id = ?`
        )
        .run(after, signed, nowIso, nowIso, payload.variantId);

      this.syncVariantAlerts(payload.variantId, after, variantRow, isDemo);
      this.db.exec('COMMIT');

      const created = this.db
        .prepare(
          `SELECT t.*, b.batch_number, s.name AS supplier_name, sm.full_name AS performed_by_name, 0 AS is_reversed
           FROM stock_transactions t
           LEFT JOIN batches b ON b.id = t.batch_id
           LEFT JOIN suppliers s ON s.id = t.supplier_id
           JOIN staff_members sm ON sm.id = t.performed_by
           WHERE t.id = ?`
        )
        .get(txId) as Record<string, unknown>;
      return this.mapTxRow(created);
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /**
   * Authorized Transaction Reversal (Administrator only; immutable ledger correction)
   */
  reverseTransaction(
    payload: ReversalPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): StockTransaction {
    if (!canRolePerform(actorRole, 'reverse_transaction')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Only Administrators may reverse completed transactions.',
        403
      );
    }
    const reason = payload.reason.trim();
    if (!reason) {
      throw new LedgerOperationError('REASON_REQUIRED', 'Reversal reason is required.');
    }

    const isDemo = this.envFlag(env);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const orig = this.db
        .prepare('SELECT * FROM stock_transactions WHERE id = ? AND is_demo = ?')
        .get(payload.transactionId, isDemo) as Record<string, unknown> | undefined;
      if (!orig) {
        throw new LedgerOperationError('NOT_FOUND', 'Transaction not found.', 404);
      }
      if (String(orig.transaction_type) === 'reversal') {
        throw new LedgerOperationError('INVALID_OPERATION', 'Cannot reverse a reversal entry.');
      }

      const alreadyReversed = this.db
        .prepare('SELECT id FROM stock_transactions WHERE reversed_transaction_id = ?')
        .get(payload.transactionId);
      if (alreadyReversed) {
        throw new LedgerOperationError(
          'ALREADY_REVERSED',
          `Transaction ${String(orig.reference_number)} has already been reversed.`,
          409
        );
      }

      const variantId = String(orig.variant_id);
      const variantRow = this.db
        .prepare('SELECT * FROM variants WHERE id = ?')
        .get(variantId) as Record<string, unknown>;
      const balRow = this.db
        .prepare('SELECT * FROM stock_balances WHERE variant_id = ?')
        .get(variantId) as Record<string, unknown>;

      const before = roundQty(Number(balRow.current_quantity));
      const signed = roundQty(-Number(orig.signed_quantity));
      const after = roundQty(before + signed);

      if (after < 0) {
        throw new LedgerOperationError(
          'INSUFFICIENT_STOCK',
          `Reversing ${String(orig.reference_number)} would cause negative stock (${after}).`,
          422
        );
      }

      const staffRow = this.db
        .prepare('SELECT id FROM staff_members WHERE id = ? AND is_active = 1')
        .get(payload.performedBy) as { id: string } | undefined;
      if (!staffRow) {
        throw new LedgerOperationError('INVALID_STAFF', 'Staff member not found.');
      }

      const nowIso = new Date().toISOString();
      const txId = `tx-${randomUUID()}`;
      const ref = makeReferenceNumber('TX-REV', nowIso);

      this.db
        .prepare(
          `INSERT INTO stock_transactions (
            id, reference_number, variant_id, batch_id, transaction_type,
            quantity, signed_quantity, balance_before, balance_after,
            transaction_date, supplier_id, reason, department_or_project, recipient_name,
            notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at
          ) VALUES (?, ?, ?, ?, 'reversal', ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          txId,
          ref,
          variantId,
          orig.batch_id ? String(orig.batch_id) : null,
          Math.abs(signed),
          signed,
          before,
          after,
          nowIso,
          `Reversal of ${String(orig.reference_number)}: ${reason}`,
          orig.notes ? String(orig.notes) : null,
          staffRow.id,
          staffRow.id,
          payload.transactionId,
          isDemo,
          nowIso
        );

      this.db
        .prepare(
          `UPDATE stock_balances
           SET current_quantity = ?, net_adjustments = net_adjustments + ?, last_transaction_at = ?, updated_at = ?
           WHERE variant_id = ?`
        )
        .run(after, signed, nowIso, nowIso, variantId);

      this.syncVariantAlerts(variantId, after, variantRow, isDemo);
      this.db.exec('COMMIT');

      const created = this.db
        .prepare(
          `SELECT t.*, b.batch_number, s.name AS supplier_name, sm.full_name AS performed_by_name, 0 AS is_reversed
           FROM stock_transactions t
           LEFT JOIN batches b ON b.id = t.batch_id
           LEFT JOIN suppliers s ON s.id = t.supplier_id
           JOIN staff_members sm ON sm.id = t.performed_by
           WHERE t.id = ?`
        )
        .get(txId) as Record<string, unknown>;
      return this.mapTxRow(created);
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }
}

let singletonStore: InventorySqliteStore | null = null;

export function getInventoryStore(): InventorySqliteStore {
  if (!singletonStore) {
    singletonStore = new InventorySqliteStore();
  }
  return singletonStore;
}
