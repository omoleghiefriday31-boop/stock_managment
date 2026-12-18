import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { buildDemoDataset } from '@/lib/data/demo-seed';
import { LedgerOperationError } from '@/lib/data/sqlite-store';
import {
  buildCatalogueViewItem,
  computeDashboardOverviewFromRecords,
  computeReportSummaryFromRecords,
  deterministicUuid,
  generateUniqueSkuFromSet,
  slugifyName,
} from '@/lib/data/store-analytics';
import type { AsyncInventoryStore } from '@/lib/data/store-types';
import { estimateDaysRemaining, roundQty } from '@/lib/ledger/calculator';
import { resolveDateRange } from '@/lib/ledger/date-ranges';
import { canRolePerform, isAdminPortalMember } from '@/lib/ledger/permissions';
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
  CustomFieldDefinition,
  DashboardOverviewData,
  DataEnvironment,
  DateFilterPreset,
  NotificationItem,
  ProductType,
  QuickItemPayload,
  RecentTransactionView,
  ReportAuditLogEntry,
  ReportDatePreset,
  ReportFiltersInput,
  ReportSummaryData,
  ReportType,
  ReversalPayload,
  StaffMember,
  StaffRole,
  StockInPayload,
  StockOutPayload,
  StockTransaction,
  Supplier,
  UnitOfMeasure,
  Variant,
  VariantDetailView,
} from '@/lib/types/inventory';

const FALLBACK_STAFF_SEEDS: Array<{
  id: string;
  legacyId: string;
  fullName: string;
  email: string;
  phone?: string | null;
  role: StaffRole;
  department: string;
}> = [
    {
      id: deterministicUuid('staff', 'staff-admin-1'),
      legacyId: 'staff-admin-1',
      fullName: 'FRIDAY',
      email: 'omoleghiefriday31@gmail.com',
      phone: '07081041603',
      role: 'administrator',
      department: 'Operations & Governance',
    },
    {
      id: deterministicUuid('staff', 'staff-mgr-1'),
      legacyId: 'staff-mgr-1',
      fullName: 'Favour',
      email: 'ifeoluwamichael448@gmail.com',
      phone: '09064373491',
      role: 'inventory_manager',
      department: 'Inventory Control',
    },
    {
      id: deterministicUuid('staff', 'staff-off-1'),
      legacyId: 'staff-off-1',
      fullName: 'LOVE',
      email: 'loveolaoye2@gmail.com',
      phone: '+234 814 970 6739',
      role: 'store_officer',
      department: 'Main Store Room',
    },
    {
      id: deterministicUuid('staff', 'staff-mgmt-1'),
      legacyId: 'staff-mgmt-1',
      fullName: 'Mr Paul',
      email: 'mr.paul@xtremecardz.internal',
      role: 'management',
      department: 'Executive Leadership',
    },
  ];

export function resolveSupabaseServerConfig(): {
  url: string;
  serviceRoleKey: string;
} | null {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const serviceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

export function isSupabaseStoreConfigured(): boolean {
  if (process.env.VITEST) {
    return false;
  }
  return Boolean(resolveSupabaseServerConfig());
}

function mapRpcError(error: { message: string; code?: string }): LedgerOperationError {
  const raw = error.message || 'Database operation failed.';
  const colonIdx = raw.indexOf(':');
  if (colonIdx > 0 && colonIdx < 32) {
    const code = raw.slice(0, colonIdx).trim();
    const msg = raw.slice(colonIdx + 1).trim();
    const statusMap: Record<string, number> = {
      FORBIDDEN: 403,
      NOT_FOUND: 404,
      DUPLICATE: 409,
      DUPLICATE_SKU: 409,
      ALREADY_REVERSED: 409,
      INSUFFICIENT_STOCK: 422,
      INSUFFICIENT_BATCH_STOCK: 422,
      INVALID_QUANTITY: 400,
      INVALID_INPUT: 400,
      INVALID_OPERATION: 400,
      INACTIVE_ITEM: 400,
      BATCH_REQUIRED: 400,
      EXPIRY_REQUIRED: 400,
      REASON_REQUIRED: 400,
    };
    if (statusMap[code]) {
      return new LedgerOperationError(code, msg, statusMap[code]);
    }
  }
  if (error.code === '23505') {
    return new LedgerOperationError('DUPLICATE', raw, 409);
  }
  return new LedgerOperationError('DB_ERROR', raw, 500);
}

/**
 * Persistent PostgreSQL store backed by Supabase service-role client & row-locked RPCs.
 */
export class SupabaseInventoryStore implements AsyncInventoryStore {
  private client: SupabaseClient;
  private demoCheckPromise: Promise<void> | null = null;
  private fallbackWhatsappSent = new Map<string, string>();

  constructor(clientOverride?: SupabaseClient) {
    if (clientOverride) {
      this.client = clientOverride;
      return;
    }
    const cfg = resolveSupabaseServerConfig();
    if (!cfg) {
      throw new Error(
        'Supabase persistence requires NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.'
      );
    }
    this.client = createClient(cfg.url, cfg.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  private async ensureDemoReady(env: DataEnvironment): Promise<void> {
    if (env !== 'demo') return;
    if (!this.demoCheckPromise) {
      this.demoCheckPromise = (async () => {
        const { data } = await this.client
          .from('categories')
          .select('id')
          .eq('is_demo', true)
          .limit(1);
        if (!data || data.length === 0) {
          await this.resetDemoSandbox();
        }
      })().catch((err) => {
        this.demoCheckPromise = null;
        throw err;
      });
    }
    await this.demoCheckPromise;
  }

  private async getStaffMaps(): Promise<{
    list: StaffMember[];
    aliasToUuid: Map<string, string>;
    uuidToAlias: Map<string, string>;
    uuidToName: Map<string, string>;
    pinHashMap: Map<string, string | null>;
    pinColumnAvailable: boolean;
  }> {
    let hasPhoneColumn = true;
    let hasLegacyIdColumn = true;
    let hasPinColumn = true;

    const queryProfiles = () => {
      const cols = ['id', 'full_name', 'email', 'role', 'department', 'is_active'];
      if (hasLegacyIdColumn) cols.push('legacy_id');
      if (hasPhoneColumn) cols.push('phone');
      if (hasPinColumn) cols.push('pin_hash');
      return this.client
        .from('profiles')
        .select(cols.join(', '))
        .order('full_name');
    };

    let result = await queryProfiles();
    for (let attempt = 0; attempt < 3 && result.error; attempt += 1) {
      const msg = result.error.message;
      if (hasPinColumn && msg.includes('pin_hash')) {
        hasPinColumn = false;
      } else if (hasPhoneColumn && msg.includes('phone')) {
        hasPhoneColumn = false;
      } else if (hasLegacyIdColumn && msg.includes('legacy_id')) {
        hasLegacyIdColumn = false;
      } else {
        break;
      }
      result = await queryProfiles();
    }

    if (result.error) {
      throw mapRpcError(result.error);
    }

    const fallbackPinMap = new Map<string, string>();
    const { data: fallbackPins } = await this.client
      .from('units_of_measure')
      .select('code, label')
      .eq('is_active', false)
      .like('code', '__pin:%');
    for (const fp of fallbackPins ?? []) {
      const code = String(fp.code ?? '');
      if (code.startsWith('__pin:') && fp.label) {
        fallbackPinMap.set(code.slice('__pin:'.length), String(fp.label));
      }
    }

    const rows = ((result.data ?? []) as unknown as Array<Record<string, unknown>>).map(
      (r) => ({
        id: String(r.id),
        legacy_id: hasLegacyIdColumn && r.legacy_id ? String(r.legacy_id) : null,
        full_name: String(r.full_name),
        email: String(r.email),
        phone: hasPhoneColumn && r.phone ? String(r.phone) : null,
        role: String(r.role),
        department: r.department ? String(r.department) : null,
        is_active: Boolean(r.is_active),
        pin_hash: hasPinColumn && r.pin_hash ? String(r.pin_hash) : null,
      })
    );
    for (const r of rows) {
      const uuid = String(r.id);
      const isDefaultAdmin =
        r.legacy_id === 'staff-admin-1' ||
        uuid === deterministicUuid('staff', 'staff-admin-1') ||
        r.email === 'friday@xtremecardz.internal' ||
        r.email === 'adaeze.okafor@atelierstock.internal' ||
        r.email === 'adaeze.okafor@xtremecardz.internal';
      if (
        isDefaultAdmin &&
        (String(r.full_name) === 'Adaeze Okafor' ||
          String(r.email) === 'friday@xtremecardz.internal' ||
          String(r.email).startsWith('adaeze.okafor@') ||
          (hasPhoneColumn && r.phone !== '07081041603'))
      ) {
        r.full_name = 'FRIDAY';
        r.email = 'omoleghiefriday31@gmail.com';
        r.phone = '07081041603';
        const adminUpdate: Record<string, unknown> = {
          full_name: 'FRIDAY',
          email: 'omoleghiefriday31@gmail.com',
          updated_at: new Date().toISOString(),
        };
        if (hasPhoneColumn) {
          adminUpdate.phone = '07081041603';
        }
        const { error: syncErr } = await this.client
          .from('profiles')
          .update(adminUpdate)
          .eq('id', uuid);
        if (syncErr?.code === '23505') {
          delete adminUpdate.email;
          await this.client
            .from('profiles')
            .update(adminUpdate)
            .eq('id', uuid);
        }
      }

      const isInventoryManager =
        r.legacy_id === 'staff-mgr-1' ||
        uuid === deterministicUuid('staff', 'staff-mgr-1') ||
        r.email === 'tunde.balogun@atelierstock.internal' ||
        r.email === 'tunde.balogun@xtremecardz.internal';
      if (
        isInventoryManager &&
        (String(r.full_name) === 'Tunde Balogun' ||
          String(r.email).startsWith('tunde.balogun@') ||
          (hasPhoneColumn && r.phone !== '09064373491'))
      ) {
        r.full_name = 'Favour';
        r.email = 'ifeoluwamichael448@gmail.com';
        r.phone = '09064373491';
        const mgrUpdate: Record<string, unknown> = {
          full_name: 'Favour',
          email: 'ifeoluwamichael448@gmail.com',
          updated_at: new Date().toISOString(),
        };
        if (hasPhoneColumn) {
          mgrUpdate.phone = '09064373491';
        }
        const { error: mgrErr } = await this.client
          .from('profiles')
          .update(mgrUpdate)
          .eq('id', uuid);
        if (mgrErr?.code === '23505') {
          delete mgrUpdate.email;
          await this.client.from('profiles').update(mgrUpdate).eq('id', uuid);
        }
      }

      const isManagementProfile =
        r.legacy_id === 'staff-mgmt-1' ||
        uuid === deterministicUuid('staff', 'staff-mgmt-1') ||
        r.email === 'ngozi.adeyemi@atelierstock.internal' ||
        r.email === 'ngozi.adeyemi@xtremecardz.internal';
      if (
        isManagementProfile &&
        (String(r.full_name) === 'Ngozi Adeyemi' ||
          String(r.email).startsWith('ngozi.adeyemi@'))
      ) {
        const nextEmail = String(r.email).startsWith('ngozi.adeyemi@')
          ? 'mr.paul@xtremecardz.internal'
          : String(r.email);
        r.full_name = 'Mr Paul';
        r.email = nextEmail;
        const { error: mgmtErr } = await this.client
          .from('profiles')
          .update({
            full_name: 'Mr Paul',
            email: nextEmail,
            updated_at: new Date().toISOString(),
          })
          .eq('id', uuid);
        if (mgmtErr?.code === '23505') {
          await this.client
            .from('profiles')
            .update({
              full_name: 'Mr Paul',
              updated_at: new Date().toISOString(),
            })
            .eq('id', uuid);
        }
      }

      const isLoveProfile =
        r.legacy_id === 'staff-off-1' ||
        uuid === deterministicUuid('staff', 'staff-off-1') ||
        r.email === 'loveolaoye2@gmail.com' ||
        r.email === 'chisom.eze@atelierstock.internal' ||
        r.email === 'chisom.eze@xtremecardz.internal';
      if (
        isLoveProfile &&
        (String(r.full_name) === 'Chisom Eze' ||
          String(r.email).startsWith('chisom.eze@') ||
          String(r.role) !== 'store_officer' ||
          (hasPhoneColumn && r.phone !== '+234 814 970 6739'))
      ) {
        r.full_name = 'LOVE';
        r.email = 'loveolaoye2@gmail.com';
        r.phone = '+234 814 970 6739';
        r.role = 'store_officer';
        r.department = 'Main Store Room';
        const loveUpdate: Record<string, unknown> = {
          full_name: 'LOVE',
          email: 'loveolaoye2@gmail.com',
          role: 'store_officer',
          department: 'Main Store Room',
          updated_at: new Date().toISOString(),
        };
        if (hasPhoneColumn) {
          loveUpdate.phone = '+234 814 970 6739';
        }
        const { error: loveErr } = await this.client
          .from('profiles')
          .update(loveUpdate)
          .eq('id', uuid);
        if (loveErr?.code === '23505') {
          delete loveUpdate.email;
          await this.client.from('profiles').update(loveUpdate).eq('id', uuid);
        }
      }

      const isRemovedSampleOfficer =
        r.legacy_id === 'staff-off-2' ||
        uuid === deterministicUuid('staff', 'staff-off-2') ||
        r.email === 'ibrahim.musa@atelierstock.internal' ||
        r.email === 'ibrahim.musa@xtremecardz.internal';
      if (isRemovedSampleOfficer && Boolean(r.is_active)) {
        r.is_active = false;
        await this.client
          .from('profiles')
          .update({
            is_active: false,
            updated_at: new Date().toISOString(),
          })
          .eq('id', uuid);
      }
    }

    const aliasToUuid = new Map<string, string>();
    const uuidToAlias = new Map<string, string>();
    const uuidToName = new Map<string, string>();
    const pinHashMap = new Map<string, string | null>();

    const list: StaffMember[] = [];
    for (const r of rows) {
      const uuid = String(r.id);
      const fallbackSeed = FALLBACK_STAFF_SEEDS.find(
        (s) =>
          s.email === r.email ||
          (r.legacy_id ? s.legacyId === r.legacy_id : false) ||
          s.id === uuid
      );
      const publicId =
        (r.legacy_id ? String(r.legacy_id) : null) ??
        fallbackSeed?.legacyId ??
        uuid;
      aliasToUuid.set(uuid, uuid);
      aliasToUuid.set(publicId, uuid);
      uuidToAlias.set(uuid, publicId);
      uuidToName.set(uuid, String(r.full_name));

      const pinHash =
        (hasPinColumn && r.pin_hash ? String(r.pin_hash) : null) ??
        fallbackPinMap.get(uuid) ??
        fallbackPinMap.get(publicId) ??
        null;
      pinHashMap.set(uuid, pinHash);
      pinHashMap.set(publicId, pinHash);

      if (Boolean(r.is_active)) {
        const defaultPin = resolveDefaultStaffPin({
          id: publicId,
          email: String(r.email),
          fullName: String(r.full_name),
        });
        list.push({
          id: publicId,
          fullName: String(r.full_name),
          email: String(r.email),
          phone: (r.phone ? String(r.phone) : null) ?? fallbackSeed?.phone ?? null,
          role: String(r.role) as StaffRole,
          department: r.department ? String(r.department) : null,
          isActive: true,
          hasCustomPin: hasCustomStaffPin(pinHash, defaultPin),
        });
      }
    }

    if (list.length === 0) {
      for (const s of FALLBACK_STAFF_SEEDS) {
        aliasToUuid.set(s.id, s.id);
        aliasToUuid.set(s.legacyId, s.id);
        uuidToAlias.set(s.id, s.legacyId);
        uuidToName.set(s.id, s.fullName);
        pinHashMap.set(s.id, null);
        pinHashMap.set(s.legacyId, null);
        list.push({
          id: s.legacyId,
          fullName: s.fullName,
          email: s.email,
          phone: s.phone ?? null,
          role: s.role,
          department: s.department,
          isActive: true,
          hasCustomPin: false,
        });
      }
    }

    return {
      list,
      aliasToUuid,
      uuidToAlias,
      uuidToName,
      pinHashMap,
      pinColumnAvailable: hasPinColumn,
    };
  }

  private async resolveProfileUuid(staffId: string): Promise<string> {
    const { aliasToUuid } = await this.getStaffMaps();
    return aliasToUuid.get(staffId) ?? deterministicUuid('staff', staffId);
  }

  async resetDemoSandbox(): Promise<void> {
    const clearRes = await this.client.rpc('app_clear_demo_sandbox');
    if (clearRes.error) {
      throw mapRpcError(clearRes.error);
    }

    const dataset = buildDemoDataset();
    for (const [legacyId, fullName, email, role, department] of dataset.staff) {
      await this.client
        .from('profiles')
        .upsert(
          {
            id: deterministicUuid('staff', legacyId),
            legacy_id: legacyId,
            full_name: fullName,
            email,
            role,
            department,
            is_active: true,
          },
          { onConflict: 'email' }
        );
    }

    const { aliasToUuid } = await this.getStaffMaps();

    await this.client.from('suppliers').insert(
      dataset.suppliers.map(([id, name, contactName, email, phone, notes]) => ({
        id: deterministicUuid('sup', id),
        name,
        contact_name: contactName,
        email,
        phone,
        notes,
        is_active: true,
        is_demo: true,
      }))
    );

    await this.client.from('categories').insert(
      dataset.categories.map(([id, name, slug, description, sortOrder]) => ({
        id: deterministicUuid('cat', id),
        name,
        slug,
        description,
        custom_field_schema: [],
        sort_order: sortOrder,
        is_active: true,
        is_demo: true,
        created_at: dataset.nowIso,
        updated_at: dataset.nowIso,
      }))
    );

    await this.client.from('product_types').insert(
      dataset.productTypes.map(
        ([id, catId, name, slug, description, standalone]) => ({
          id: deterministicUuid('pt', id),
          category_id: deterministicUuid('cat', catId),
          name,
          slug,
          description,
          is_standalone: standalone === 1,
          is_active: true,
          is_demo: true,
          created_at: dataset.nowIso,
          updated_at: dataset.nowIso,
        })
      )
    );

    await this.client.from('variants').insert(
      dataset.variants.map((spec) => ({
        id: deterministicUuid('var', spec.id),
        product_type_id: deterministicUuid('pt', spec.productTypeId),
        name: spec.name,
        sku: spec.sku,
        unit_code: spec.unitCode ?? 'pieces',
        min_stock_threshold: spec.min,
        critical_stock_threshold:
          spec.critical ?? Math.max(1, Math.floor(spec.min * 0.25)),
        threshold_mode: 'percent',
        reorder_quantity: spec.reorder ?? spec.min * 2,
        track_batches: false,
        track_expiry: false,
        allocation_strategy: 'NONE',
        custom_attributes: {},
        is_active: true,
        is_demo: true,
      }))
    );

    await this.client.from('stock_transactions').insert(
      dataset.resolvedTransactions.map((tx) => ({
        id: deterministicUuid('tx', tx.id),
        reference_number: tx.referenceNumber,
        variant_id: deterministicUuid('var', tx.variantId),
        batch_id: null,
        transaction_type: tx.transactionType,
        quantity: tx.quantity,
        signed_quantity: tx.signedQuantity,
        balance_before: tx.balanceBefore,
        balance_after: tx.balanceAfter,
        transaction_date: tx.transactionDate,
        supplier_id: tx.supplierId
          ? deterministicUuid('sup', tx.supplierId)
          : null,
        reason: tx.reason,
        department_or_project: tx.departmentOrProject,
        recipient_name: tx.recipientName,
        notes: tx.notes,
        performed_by:
          aliasToUuid.get(tx.performedBy) ??
          deterministicUuid('staff', tx.performedBy),
        approved_by: null,
        reversed_transaction_id: null,
        is_demo: true,
        created_at: tx.createdAt,
      }))
    );

    for (const bal of dataset.resolvedBalances) {
      await this.client
        .from('stock_balances')
        .update({
          current_quantity: bal.currentQuantity,
          total_received: bal.totalReceived,
          total_issued: bal.totalIssued,
          net_adjustments: 0,
          last_transaction_at: bal.lastTransactionAt,
          updated_at: bal.updatedAt,
        })
        .eq('variant_id', deterministicUuid('var', bal.variantId));
    }

    for (const spec of dataset.variants) {
      await this.client.rpc('app_sync_variant_stock_alerts', {
        p_variant_id: deterministicUuid('var', spec.id),
      });
    }

    this.demoCheckPromise = Promise.resolve();
  }

  async listUnits(): Promise<UnitOfMeasure[]> {
    const { data, error } = await this.client
      .from('units_of_measure')
      .select('code, label, allows_decimal, is_active')
      .eq('is_active', true)
      .order('code');
    if (error) throw mapRpcError(error);
    return (data ?? []).map((r) => ({
      code: String(r.code),
      label: String(r.label),
      allowsDecimal: Boolean(r.allows_decimal),
      isActive: Boolean(r.is_active),
    }));
  }

  async listStaff(): Promise<StaffMember[]> {
    const { list } = await this.getStaffMaps();
    return list;
  }

  async verifyStaffPin(
    staffId: string,
    pin: string,
    portalType?: 'admin' | 'staff'
  ): Promise<{
    ok: boolean;
    reason?: 'not_found' | 'wrong_portal' | 'invalid_pin';
    staff: StaffMember | null;
  }> {
    const { list, pinHashMap } = await this.getStaffMaps();
    const staff = list.find((s) => s.id === staffId) ?? null;
    if (!staff) {
      return { ok: false, reason: 'not_found', staff: null };
    }
    if (portalType) {
      const belongsToAdmin = isAdminPortalMember(staff);
      if (
        (portalType === 'admin' && !belongsToAdmin) ||
        (portalType === 'staff' && belongsToAdmin)
      ) {
        return { ok: false, reason: 'wrong_portal', staff };
      }
    }
    const storedHash = pinHashMap.get(staff.id) ?? null;
    const defaultPin = resolveDefaultStaffPin(staff);
    if (!verifyStaffPin(pin, storedHash, defaultPin)) {
      return { ok: false, reason: 'invalid_pin', staff };
    }
    return {
      ok: true,
      staff,
    };
  }

  async setStaffPin(
    staffId: string,
    pin: string | null,
    actorRole: StaffRole
  ): Promise<StaffMember> {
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
    const { list, aliasToUuid, pinColumnAvailable } = await this.getStaffMaps();
    const target = list.find((s) => s.id === staffId);
    if (!target) {
      throw new LedgerOperationError('NOT_FOUND', 'Team member not found.', 404);
    }
    const uuid = aliasToUuid.get(staffId) ?? deterministicUuid('staff', staffId);
    const nextHash = pin ? hashStaffPin(pin) : null;
    const fallbackCode = `__pin:${uuid}`;

    if (pinColumnAvailable) {
      const { error } = await this.client
        .from('profiles')
        .update({
          pin_hash: nextHash,
          updated_at: new Date().toISOString(),
        })
        .eq('id', uuid);
      if (error) throw mapRpcError(error);
      if (!nextHash) {
        await this.client
          .from('units_of_measure')
          .delete()
          .eq('code', fallbackCode);
      }
    } else if (nextHash) {
      const { error } = await this.client
        .from('units_of_measure')
        .upsert(
          {
            code: fallbackCode,
            label: nextHash,
            allows_decimal: false,
            is_active: false,
          },
          { onConflict: 'code' }
        );
      if (error) throw mapRpcError(error);
    } else {
      const { error } = await this.client
        .from('units_of_measure')
        .delete()
        .eq('code', fallbackCode);
      if (error) throw mapRpcError(error);
    }

    const refreshed = (await this.listStaff()).find((s) => s.id === staffId);
    if (!refreshed) {
      throw new LedgerOperationError('NOT_FOUND', 'Team member not found.', 404);
    }
    return refreshed;
  }

  async isPinStorageReady(): Promise<boolean> {
    return true;
  }

  async listSuppliers(env: DataEnvironment): Promise<Supplier[]> {
    await this.ensureDemoReady(env);
    const { data, error } = await this.client
      .from('suppliers')
      .select('*')
      .eq('is_demo', env === 'demo')
      .eq('is_active', true)
      .order('name');
    if (error) throw mapRpcError(error);
    return (data ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      contactName: r.contact_name ? String(r.contact_name) : null,
      email: r.email ? String(r.email) : null,
      phone: r.phone ? String(r.phone) : null,
      notes: r.notes ? String(r.notes) : null,
      isActive: Boolean(r.is_active),
      isDemo: Boolean(r.is_demo),
    }));
  }

  async createSupplier(
    input: { name: string; contactName?: string; email?: string; phone?: string },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<Supplier> {
    if (
      !canRolePerform(actorRole, 'manage_catalogue') &&
      !canRolePerform(actorRole, 'record_stock_in')
    ) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Role cannot create suppliers.',
        403
      );
    }
    const name = input.name.trim();
    if (!name) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Supplier name is required.'
      );
    }

    const { data, error } = await this.client
      .from('suppliers')
      .insert({
        name,
        contact_name: input.contactName?.trim() || null,
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        notes: null,
        is_active: true,
        is_demo: env === 'demo',
      })
      .select()
      .single();
    if (error) throw mapRpcError(error);

    return {
      id: String(data.id),
      name: String(data.name),
      contactName: data.contact_name ? String(data.contact_name) : null,
      email: data.email ? String(data.email) : null,
      phone: data.phone ? String(data.phone) : null,
      notes: null,
      isActive: true,
      isDemo: Boolean(data.is_demo),
    };
  }

  async listCategories(
    env: DataEnvironment,
    includeInactive = false
  ): Promise<Category[]> {
    await this.ensureDemoReady(env);
    let q = this.client
      .from('categories')
      .select('*')
      .eq('is_demo', env === 'demo')
      .order('sort_order')
      .order('name');
    if (!includeInactive) {
      q = q.eq('is_active', true);
    }
    const { data, error } = await q;
    if (error) throw mapRpcError(error);
    return (data ?? []).map((r) => this.mapCategoryRow(r));
  }

  async listProductTypes(
    env: DataEnvironment,
    categoryId?: string,
    includeInactive = false
  ): Promise<ProductType[]> {
    await this.ensureDemoReady(env);
    let q = this.client
      .from('product_types')
      .select('*')
      .eq('is_demo', env === 'demo')
      .order('name');
    if (!includeInactive) q = q.eq('is_active', true);
    if (categoryId) q = q.eq('category_id', categoryId);
    const { data, error } = await q;
    if (error) throw mapRpcError(error);
    return (data ?? []).map((r) => this.mapProductTypeRow(r));
  }

  private mapCategoryRow(r: Record<string, unknown>): Category {
    return {
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      description: r.description ? String(r.description) : null,
      customFieldSchema: Array.isArray(r.custom_field_schema)
        ? (r.custom_field_schema as CustomFieldDefinition[])
        : [],
      sortOrder: Number(r.sort_order ?? 0),
      isActive: Boolean(r.is_active),
      isDemo: Boolean(r.is_demo),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private mapProductTypeRow(r: Record<string, unknown>): ProductType {
    return {
      id: String(r.id),
      categoryId: String(r.category_id),
      name: String(r.name),
      slug: String(r.slug),
      description: r.description ? String(r.description) : null,
      isStandalone: Boolean(r.is_standalone),
      isActive: Boolean(r.is_active),
      isDemo: Boolean(r.is_demo),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private mapVariantRow(r: Record<string, unknown>): Variant {
    return {
      id: String(r.id),
      productTypeId: String(r.product_type_id),
      name: String(r.name),
      sku: String(r.sku),
      unitCode: String(r.unit_code),
      minStockThreshold: Number(r.min_stock_threshold ?? 0),
      criticalStockThreshold: Number(r.critical_stock_threshold ?? 0),
      reorderQuantity: Number(r.reorder_quantity ?? 0),
      trackBatches: Boolean(r.track_batches),
      trackExpiry: Boolean(r.track_expiry),
      allocationStrategy: String(
        r.allocation_strategy ?? 'NONE'
      ) as Variant['allocationStrategy'],
      customAttributes:
        r.custom_attributes && typeof r.custom_attributes === 'object'
          ? (r.custom_attributes as Record<string, string | number>)
          : {},
      isActive: Boolean(r.is_active),
      isDemo: Boolean(r.is_demo),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private async fetchAllTransactions(
    env: DataEnvironment
  ): Promise<{
    allDesc: StockTransaction[];
    byVariantDesc: Map<string, StockTransaction[]>;
    byVariantAsc: Map<string, StockTransaction[]>;
  }> {
    const isDemo = env === 'demo';
    const [txRes, batchRes, supRes, staffMaps] = await Promise.all([
      this.client
        .from('stock_transactions')
        .select('*')
        .eq('is_demo', isDemo)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(10000),
      this.client
        .from('batches')
        .select('id, batch_number')
        .eq('is_demo', isDemo)
        .limit(10000),
      this.client
        .from('suppliers')
        .select('id, name')
        .eq('is_demo', isDemo)
        .limit(5000),
      this.getStaffMaps(),
    ]);

    if (txRes.error) throw mapRpcError(txRes.error);
    if (batchRes.error) throw mapRpcError(batchRes.error);
    if (supRes.error) throw mapRpcError(supRes.error);

    const batchNames = new Map<string, string>();
    for (const b of batchRes.data ?? []) {
      batchNames.set(String(b.id), String(b.batch_number));
    }

    const supplierNames = new Map<string, string>();
    for (const s of supRes.data ?? []) {
      supplierNames.set(String(s.id), String(s.name));
    }

    const rawTxs = txRes.data ?? [];
    const reversedIds = new Set<string>();
    for (const r of rawTxs) {
      if (r.reversed_transaction_id) {
        reversedIds.add(String(r.reversed_transaction_id));
      }
    }

    const allDesc: StockTransaction[] = rawTxs.map((r) => {
      const staffUuid = String(r.performed_by);
      return {
        id: String(r.id),
        referenceNumber: String(r.reference_number),
        variantId: String(r.variant_id),
        batchId: r.batch_id ? String(r.batch_id) : null,
        batchNumber: r.batch_id ? (batchNames.get(String(r.batch_id)) ?? null) : null,
        transactionType: String(
          r.transaction_type
        ) as StockTransaction['transactionType'],
        quantity: roundQty(Number(r.quantity)),
        signedQuantity: roundQty(Number(r.signed_quantity)),
        balanceBefore: roundQty(Number(r.balance_before)),
        balanceAfter: roundQty(Number(r.balance_after)),
        transactionDate: String(r.transaction_date),
        supplierId: r.supplier_id ? String(r.supplier_id) : null,
        supplierName: r.supplier_id
          ? (supplierNames.get(String(r.supplier_id)) ?? null)
          : null,
        reason: r.reason ? String(r.reason) : null,
        departmentOrProject: r.department_or_project
          ? String(r.department_or_project)
          : null,
        recipientName: r.recipient_name ? String(r.recipient_name) : null,
        notes: r.notes ? String(r.notes) : null,
        performedBy: staffMaps.uuidToAlias.get(staffUuid) ?? staffUuid,
        performedByName: staffMaps.uuidToName.get(staffUuid) ?? 'Staff',
        approvedBy: r.approved_by
          ? (staffMaps.uuidToAlias.get(String(r.approved_by)) ??
            String(r.approved_by))
          : null,
        reversedTransactionId: r.reversed_transaction_id
          ? String(r.reversed_transaction_id)
          : null,
        isReversed: reversedIds.has(String(r.id)),
        isDemo: Boolean(r.is_demo),
        createdAt: String(r.created_at),
      };
    });

    const byVariantDesc = new Map<string, StockTransaction[]>();
    const byVariantAsc = new Map<string, StockTransaction[]>();

    for (const tx of allDesc) {
      const desc = byVariantDesc.get(tx.variantId) ?? [];
      desc.push(tx);
      byVariantDesc.set(tx.variantId, desc);
    }

    for (const [vid, descList] of byVariantDesc.entries()) {
      byVariantAsc.set(vid, [...descList].reverse());
    }

    return { allDesc, byVariantDesc, byVariantAsc };
  }

  async listCatalogueItems(
    env: DataEnvironment,
    includeInactive = true
  ): Promise<CatalogueItemView[]> {
    await this.ensureDemoReady(env);
    const isDemo = env === 'demo';
    const [catRes, ptRes, varRes, balRes, batchRes, txData] = await Promise.all([
      this.client
        .from('categories')
        .select('*')
        .eq('is_demo', isDemo)
        .order('sort_order')
        .order('name')
        .limit(5000),
      this.client
        .from('product_types')
        .select('*')
        .eq('is_demo', isDemo)
        .order('name')
        .limit(5000),
      this.client
        .from('variants')
        .select('*')
        .eq('is_demo', isDemo)
        .order('name')
        .limit(10000),
      this.client
        .from('stock_balances')
        .select('*')
        .eq('is_demo', isDemo)
        .limit(10000),
      this.client
        .from('batches')
        .select('variant_id, remaining_quantity, expiry_date')
        .eq('is_demo', isDemo)
        .gt('remaining_quantity', 0)
        .limit(10000),
      this.fetchAllTransactions(env),
    ]);

    if (catRes.error) throw mapRpcError(catRes.error);
    if (ptRes.error) throw mapRpcError(ptRes.error);
    if (varRes.error) throw mapRpcError(varRes.error);
    if (balRes.error) throw mapRpcError(balRes.error);
    if (batchRes.error) throw mapRpcError(batchRes.error);

    const catsById = new Map<string, Category>();
    for (const r of catRes.data ?? []) {
      catsById.set(String(r.id), this.mapCategoryRow(r));
    }

    const ptsById = new Map<string, ProductType>();
    for (const r of ptRes.data ?? []) {
      ptsById.set(String(r.id), this.mapProductTypeRow(r));
    }

    const balByVariant = new Map<string, Record<string, unknown>>();
    for (const r of balRes.data ?? []) {
      balByVariant.set(String(r.variant_id), r);
    }

    const batchAgg = new Map<
      string,
      { count: number; nearestExpiry: string | null }
    >();
    for (const b of batchRes.data ?? []) {
      const vid = String(b.variant_id);
      const curr = batchAgg.get(vid) ?? { count: 0, nearestExpiry: null };
      curr.count += 1;
      const exp = b.expiry_date ? String(b.expiry_date) : null;
      if (exp && (!curr.nearestExpiry || exp < curr.nearestExpiry)) {
        curr.nearestExpiry = exp;
      }
      batchAgg.set(vid, curr);
    }

    const result: CatalogueItemView[] = [];
    for (const r of varRes.data ?? []) {
      const variant = this.mapVariantRow(r);
      const productType = ptsById.get(variant.productTypeId);
      const category = productType ? catsById.get(productType.categoryId) : null;
      if (!productType || !category) continue;
      if (
        !includeInactive &&
        (!variant.isActive || !productType.isActive || !category.isActive)
      ) {
        continue;
      }
      const bal = balByVariant.get(variant.id);
      const bMeta = batchAgg.get(variant.id);
      result.push(
        buildCatalogueViewItem({
          variant,
          productType,
          category,
          currentQuantity: Number(bal?.current_quantity ?? 0),
          totalReceived: Number(bal?.total_received ?? 0),
          totalIssued: Number(bal?.total_issued ?? 0),
          netAdjustments: Number(bal?.net_adjustments ?? 0),
          lastTransactionAt: bal?.last_transaction_at
            ? String(bal.last_transaction_at)
            : null,
          activeBatchCount: bMeta?.count ?? 0,
          nearestExpiryDate: bMeta?.nearestExpiry ?? null,
          txsAsc: txData.byVariantAsc.get(variant.id) ?? [],
        })
      );
    }

    return result.sort(
      (a, b) =>
        a.category.sortOrder - b.category.sortOrder ||
        a.category.name.localeCompare(b.category.name) ||
        a.productType.name.localeCompare(b.productType.name) ||
        a.variant.name.localeCompare(b.variant.name)
    );
  }

  async getVariantBatches(
    variantId: string,
    env: DataEnvironment
  ): Promise<Batch[]> {
    await this.ensureDemoReady(env);
    const isDemo = env === 'demo';
    const [batchRes, supRes] = await Promise.all([
      this.client
        .from('batches')
        .select('*')
        .eq('variant_id', variantId)
        .eq('is_demo', isDemo)
        .order('expiry_date', { ascending: true, nullsFirst: false })
        .order('received_date', { ascending: true }),
      this.client.from('suppliers').select('id, name').eq('is_demo', isDemo),
    ]);
    if (batchRes.error) throw mapRpcError(batchRes.error);
    if (supRes.error) throw mapRpcError(supRes.error);

    const supNames = new Map<string, string>();
    for (const s of supRes.data ?? []) {
      supNames.set(String(s.id), String(s.name));
    }

    return (batchRes.data ?? []).map((r) => ({
      id: String(r.id),
      variantId: String(r.variant_id),
      batchNumber: String(r.batch_number),
      supplierId: r.supplier_id ? String(r.supplier_id) : null,
      supplierName: r.supplier_id
        ? (supNames.get(String(r.supplier_id)) ?? null)
        : null,
      receivedDate: String(r.received_date),
      expiryDate: r.expiry_date ? String(r.expiry_date) : null,
      initialQuantity: roundQty(Number(r.initial_quantity)),
      remainingQuantity: roundQty(Number(r.remaining_quantity)),
      notes: r.notes ? String(r.notes) : null,
      isDemo: Boolean(r.is_demo),
      createdAt: String(r.created_at),
    }));
  }

  async getVariantTransactions(
    variantId: string,
    env: DataEnvironment
  ): Promise<StockTransaction[]> {
    const txData = await this.fetchAllTransactions(env);
    return txData.byVariantDesc.get(variantId) ?? [];
  }

  async getVariantDetail(
    variantId: string,
    env: DataEnvironment,
    preset?: DateFilterPreset,
    customStart?: string | null,
    customEnd?: string | null
  ): Promise<VariantDetailView | null> {
    const items = await this.listCatalogueItems(env, true);
    const match = items.find((i) => i.variant.id === variantId);
    if (!match) return null;

    const [allTransactions, batches] = await Promise.all([
      this.getVariantTransactions(variantId, env),
      this.getVariantBatches(variantId, env),
    ]);

    let transactions = allTransactions;
    const { computePeriodLedgerSummary } = await import('@/lib/ledger/calculator');
    let ledgerSummary = computePeriodLedgerSummary(allTransactions);

    if (preset) {
      const range = resolveDateRange(preset, customStart, customEnd);
      const startMs = Date.parse(range.startIso);
      const endMs = Date.parse(range.endIso);
      ledgerSummary = computePeriodLedgerSummary(
        allTransactions,
        range.startIso,
        range.endIso
      );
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

  async createCategory(
    input: {
      name: string;
      description?: string;
      customFieldSchema?: CustomFieldDefinition[];
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<Category> {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Only Administrators or Inventory Managers can manage categories.',
        403
      );
    }
    const name = input.name.trim();
    if (!name) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Category name is required.'
      );
    }
    const slug = slugifyName(name);
    const isDemo = env === 'demo';

    const existing = await this.client
      .from('categories')
      .select('id')
      .eq('slug', slug)
      .eq('is_demo', isDemo)
      .maybeSingle();
    if (existing.data) {
      throw new LedgerOperationError(
        'DUPLICATE',
        `Category "${name}" already exists.`,
        409
      );
    }

    const maxRes = await this.client
      .from('categories')
      .select('sort_order')
      .eq('is_demo', isDemo)
      .order('sort_order', { ascending: false })
      .limit(1);
    const maxSort = Number(maxRes.data?.[0]?.sort_order ?? 0);

    const { data, error } = await this.client
      .from('categories')
      .insert({
        name,
        slug,
        description: input.description?.trim() || null,
        custom_field_schema: input.customFieldSchema ?? [],
        sort_order: maxSort + 1,
        is_active: true,
        is_demo: isDemo,
      })
      .select()
      .single();
    if (error) throw mapRpcError(error);
    return this.mapCategoryRow(data);
  }

  async updateCategory(
    categoryId: string,
    patch: { name?: string; description?: string | null; isActive?: boolean },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<Category> {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Unauthorized to edit categories.',
        403
      );
    }
    const isDemo = env === 'demo';
    const { data: row, error: fetchErr } = await this.client
      .from('categories')
      .select('*')
      .eq('id', categoryId)
      .eq('is_demo', isDemo)
      .maybeSingle();
    if (fetchErr) throw mapRpcError(fetchErr);
    if (!row) {
      throw new LedgerOperationError('NOT_FOUND', 'Category not found.', 404);
    }

    const nextName =
      patch.name !== undefined ? patch.name.trim() : String(row.name);
    if (!nextName) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Category name cannot be empty.'
      );
    }

    const { data, error } = await this.client
      .from('categories')
      .update({
        name: nextName,
        slug: slugifyName(nextName),
        description:
          patch.description !== undefined ? patch.description : row.description,
        is_active:
          patch.isActive !== undefined ? patch.isActive : row.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq('id', categoryId)
      .select()
      .single();
    if (error) throw mapRpcError(error);
    return this.mapCategoryRow(data);
  }

  async createProductType(
    input: {
      categoryId: string;
      name: string;
      description?: string;
      isStandalone?: boolean;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<ProductType> {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Unauthorized to create product types.',
        403
      );
    }
    const isDemo = env === 'demo';
    const cat = await this.client
      .from('categories')
      .select('id')
      .eq('id', input.categoryId)
      .eq('is_demo', isDemo)
      .maybeSingle();
    if (!cat.data) {
      throw new LedgerOperationError(
        'NOT_FOUND',
        'Parent category not found.',
        404
      );
    }

    const name = input.name.trim();
    if (!name) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Product type name is required.'
      );
    }
    const slug = slugifyName(name);
    const dup = await this.client
      .from('product_types')
      .select('id')
      .eq('category_id', input.categoryId)
      .eq('slug', slug)
      .eq('is_demo', isDemo)
      .maybeSingle();
    if (dup.data) {
      throw new LedgerOperationError(
        'DUPLICATE',
        `Product type "${name}" already exists in this category.`,
        409
      );
    }

    const { data, error } = await this.client
      .from('product_types')
      .insert({
        category_id: input.categoryId,
        name,
        slug,
        description: input.description?.trim() || null,
        is_standalone: Boolean(input.isStandalone),
        is_active: true,
        is_demo: isDemo,
      })
      .select()
      .single();
    if (error) throw mapRpcError(error);
    return this.mapProductTypeRow(data);
  }

  async updateProductType(
    productTypeId: string,
    patch: {
      name?: string;
      description?: string | null;
      isStandalone?: boolean;
      isActive?: boolean;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<ProductType> {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Unauthorized to edit product types.',
        403
      );
    }
    const isDemo = env === 'demo';
    const { data: row, error: fetchErr } = await this.client
      .from('product_types')
      .select('*')
      .eq('id', productTypeId)
      .eq('is_demo', isDemo)
      .maybeSingle();
    if (fetchErr) throw mapRpcError(fetchErr);
    if (!row) {
      throw new LedgerOperationError(
        'NOT_FOUND',
        'Product type not found.',
        404
      );
    }

    const nextName =
      patch.name !== undefined ? patch.name.trim() : String(row.name);
    if (!nextName) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Product type name cannot be empty.'
      );
    }

    const { data, error } = await this.client
      .from('product_types')
      .update({
        name: nextName,
        slug: slugifyName(nextName),
        description:
          patch.description !== undefined ? patch.description : row.description,
        is_standalone:
          patch.isStandalone !== undefined
            ? patch.isStandalone
            : row.is_standalone,
        is_active:
          patch.isActive !== undefined ? patch.isActive : row.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq('id', productTypeId)
      .select()
      .single();
    if (error) throw mapRpcError(error);
    return this.mapProductTypeRow(data);
  }

  async createVariant(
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
  ): Promise<Variant> {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Unauthorized to create variants.',
        403
      );
    }
    const isDemo = env === 'demo';

    const [ptRes, unitRes, dupRes] = await Promise.all([
      this.client
        .from('product_types')
        .select('id')
        .eq('id', input.productTypeId)
        .eq('is_demo', isDemo)
        .maybeSingle(),
      this.client
        .from('units_of_measure')
        .select('code, allows_decimal')
        .eq('code', input.unitCode)
        .eq('is_active', true)
        .maybeSingle(),
      this.client
        .from('variants')
        .select('id')
        .eq('sku', input.sku.trim().toUpperCase())
        .eq('is_demo', isDemo)
        .maybeSingle(),
    ]);

    if (!ptRes.data) {
      throw new LedgerOperationError(
        'NOT_FOUND',
        'Parent product type not found.',
        404
      );
    }
    const name = input.name.trim();
    const sku = input.sku.trim().toUpperCase();
    if (!name || !sku) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Variant name and SKU are required.'
      );
    }
    if (!unitRes.data) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        `Unsupported unit "${input.unitCode}".`
      );
    }
    if (dupRes.data) {
      throw new LedgerOperationError(
        'DUPLICATE_SKU',
        `SKU "${sku}" already exists in this ledger.`,
        409
      );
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

    const openingQty = roundQty(input.openingQuantity ?? 0);
    if (
      openingQty > 0 &&
      !unitRes.data.allows_decimal &&
      !Number.isInteger(openingQty)
    ) {
      throw new LedgerOperationError(
        'INVALID_QUANTITY',
        `Unit "${unitRes.data.code}" does not support fractional quantities.`
      );
    }

    const trackExpiry = Boolean(input.trackExpiry);
    const trackBatches = Boolean(input.trackBatches) || trackExpiry;
    const strategy: Variant['allocationStrategy'] = trackBatches
      ? input.allocationStrategy && input.allocationStrategy !== 'NONE'
        ? input.allocationStrategy
        : trackExpiry
          ? 'FEFO'
          : 'FIFO'
      : 'NONE';

    const { data, error } = await this.client
      .from('variants')
      .insert({
        product_type_id: input.productTypeId,
        name,
        sku,
        unit_code: input.unitCode,
        min_stock_threshold: roundQty(
          Math.min(100, Math.max(0, input.minStockThreshold))
        ),
        critical_stock_threshold: roundQty(
          Math.min(100, Math.max(0, rawCrit))
        ),
        threshold_mode: 'percent',
        reorder_quantity: roundQty(Math.max(0, input.reorderQuantity)),
        track_batches: trackBatches,
        track_expiry: trackExpiry,
        allocation_strategy: strategy,
        custom_attributes: input.customAttributes ?? {},
        is_active: true,
        is_demo: isDemo,
      })
      .select()
      .single();
    if (error) throw mapRpcError(error);

    const variant = this.mapVariantRow(data);

    if (openingQty > 0) {
      const actorUuid = await this.resolveProfileUuid(
        input.performedBy ?? 'staff-admin-1'
      );
      const rpcRes = await this.client.rpc('app_record_stock_in', {
        p_variant_id: variant.id,
        p_quantity: openingQty,
        p_performed_by: actorUuid,
        p_supplier_id: null,
        p_received_date: new Date().toISOString(),
        p_batch_number: null,
        p_expiry_date: null,
        p_notes: 'Opening balance recorded upon SKU creation',
        p_is_opening: true,
      });
      if (rpcRes.error) {
        throw mapRpcError(rpcRes.error);
      }
    }

    return variant;
  }

  async updateVariant(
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
  ): Promise<Variant> {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Unauthorized to edit variants.',
        403
      );
    }
    const isDemo = env === 'demo';
    const { data: row, error: fetchErr } = await this.client
      .from('variants')
      .select('*')
      .eq('id', variantId)
      .eq('is_demo', isDemo)
      .maybeSingle();
    if (fetchErr) throw mapRpcError(fetchErr);
    if (!row) {
      throw new LedgerOperationError('NOT_FOUND', 'Variant not found.', 404);
    }

    const nextName =
      patch.name !== undefined ? patch.name.trim() : String(row.name);
    const nextSku =
      patch.sku !== undefined
        ? patch.sku.trim().toUpperCase()
        : String(row.sku);
    if (!nextName || !nextSku) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Variant name and SKU cannot be empty.'
      );
    }
    if (nextSku !== String(row.sku)) {
      const dup = await this.client
        .from('variants')
        .select('id')
        .eq('sku', nextSku)
        .eq('is_demo', isDemo)
        .neq('id', variantId)
        .maybeSingle();
      if (dup.data) {
        throw new LedgerOperationError(
          'DUPLICATE_SKU',
          `SKU "${nextSku}" is already in use.`,
          409
        );
      }
    }

    const rawNextMin =
      patch.minStockThreshold ?? Number(row.min_stock_threshold);
    const rawNextCrit =
      patch.criticalStockThreshold ?? Number(row.critical_stock_threshold);
    if (
      rawNextMin < 0 ||
      rawNextMin > 100 ||
      rawNextCrit < 0 ||
      rawNextCrit > 100
    ) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Minimum and critical stock percentages must be between 0 and 100.'
      );
    }

    const nextExpiry =
      patch.trackExpiry !== undefined
        ? patch.trackExpiry
        : Boolean(row.track_expiry);
    const nextBatches =
      (patch.trackBatches !== undefined
        ? patch.trackBatches
        : Boolean(row.track_batches)) || nextExpiry;
    const nextStrategy: Variant['allocationStrategy'] = nextBatches
      ? patch.allocationStrategy && patch.allocationStrategy !== 'NONE'
        ? patch.allocationStrategy
        : nextExpiry
          ? 'FEFO'
          : 'FIFO'
      : 'NONE';

    const { data, error } = await this.client
      .from('variants')
      .update({
        name: nextName,
        sku: nextSku,
        unit_code: patch.unitCode ?? String(row.unit_code),
        min_stock_threshold: roundQty(Math.min(100, Math.max(0, rawNextMin))),
        critical_stock_threshold: roundQty(
          Math.min(100, Math.max(0, rawNextCrit))
        ),
        reorder_quantity: roundQty(
          Math.max(0, patch.reorderQuantity ?? Number(row.reorder_quantity))
        ),
        track_batches: nextBatches,
        track_expiry: nextExpiry,
        allocation_strategy: nextStrategy,
        custom_attributes: patch.customAttributes ?? row.custom_attributes,
        is_active:
          patch.isActive !== undefined ? patch.isActive : row.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq('id', variantId)
      .select()
      .single();
    if (error) throw mapRpcError(error);

    await this.client.rpc('app_sync_variant_stock_alerts', {
      p_variant_id: variantId,
    });
    return this.mapVariantRow(data);
  }

  async createQuickItem(
    input: QuickItemPayload & { performedBy: string },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<{ category: Category; productType: ProductType; variant: Variant }> {
    if (!canRolePerform(actorRole, 'manage_catalogue')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Only Administrators or Inventory Managers can add inventory items.',
        403
      );
    }

    const allCats = await this.listCategories(env, true);
    let category: Category;
    if (input.newCategoryName?.trim()) {
      const catName = input.newCategoryName.trim();
      const slug = slugifyName(catName);
      const found = allCats.find((c) => c.slug === slug);
      category =
        found ?? (await this.createCategory({ name: catName }, env, actorRole));
    } else if (input.categoryId) {
      const found = allCats.find((c) => c.id === input.categoryId);
      if (!found) {
        throw new LedgerOperationError(
          'NOT_FOUND',
          'Selected category not found.',
          404
        );
      }
      category = found;
    } else {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Select or enter a category.'
      );
    }

    const ptName = input.productTypeName.trim();
    if (!ptName) {
      throw new LedgerOperationError(
        'INVALID_INPUT',
        'Product name is required.'
      );
    }
    const ptSlug = slugifyName(ptName);
    const pts = await this.listProductTypes(env, category.id, true);
    let productType = pts.find((pt) => pt.slug === ptSlug);
    if (!productType) {
      productType = await this.createProductType(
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

    let sku = input.sku?.trim().toUpperCase() ?? '';
    if (!sku) {
      const { data: skuRows } = await this.client
        .from('variants')
        .select('sku')
        .eq('is_demo', env === 'demo')
        .limit(10000);
      const existingSkus = new Set(
        (skuRows ?? []).map((r) => String(r.sku).toUpperCase())
      );
      sku = generateUniqueSkuFromSet(
        category.name,
        ptName,
        variantName,
        existingSkus
      );
    }

    const variant = await this.createVariant(
      {
        productTypeId: productType.id,
        name: variantName,
        sku,
        unitCode: input.unitCode,
        minStockThreshold: input.minStockThreshold,
        reorderQuantity:
          input.reorderQuantity ?? Math.max(input.openingQuantity ?? 0, 100),
        openingQuantity: input.openingQuantity ?? 0,
        performedBy: input.performedBy,
      },
      env,
      actorRole
    );

    return { category, productType, variant };
  }

  private async hydrateTransactions(
    rows: Array<Record<string, unknown>>,
    env: DataEnvironment
  ): Promise<StockTransaction[]> {
    const ids = rows.map((r) => String(r.id));
    if (ids.length === 0) return [];
    const { byVariantDesc } = await this.fetchAllTransactions(env);
    const map = new Map<string, StockTransaction>();
    for (const list of byVariantDesc.values()) {
      for (const tx of list) {
        map.set(tx.id, tx);
      }
    }
    return ids
      .map((id) => map.get(id))
      .filter((x): x is StockTransaction => Boolean(x));
  }

  async recordStockIn(
    payload: StockInPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<StockTransaction> {
    if (!canRolePerform(actorRole, 'record_stock_in')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        `Role "${actorRole}" is not authorized to record stock receipts.`,
        403
      );
    }
    const receivedIso = payload.receivedDate.includes('T')
      ? new Date(payload.receivedDate).toISOString()
      : new Date(`${payload.receivedDate}T12:00:00.000`).toISOString();

    const actorUuid = await this.resolveProfileUuid(payload.performedBy);
    const { data, error } = await this.client.rpc('app_record_stock_in', {
      p_variant_id: payload.variantId,
      p_quantity: roundQty(payload.quantity),
      p_performed_by: actorUuid,
      p_supplier_id: payload.supplierId || null,
      p_received_date: receivedIso,
      p_batch_number: payload.batchNumber?.trim() || null,
      p_expiry_date: payload.expiryDate || null,
      p_notes: payload.notes?.trim() || null,
      p_is_opening: Boolean(payload.isOpening),
    });
    if (error) throw mapRpcError(error);

    const hydrated = await this.hydrateTransactions(
      [data as Record<string, unknown>],
      env
    );
    if (!hydrated[0]) {
      throw new LedgerOperationError(
        'NOT_FOUND',
        'Recorded transaction could not be loaded.',
        500
      );
    }
    return hydrated[0];
  }

  async recordStockOut(
    payload: StockOutPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<StockTransaction[]> {
    if (!canRolePerform(actorRole, 'record_stock_out')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        `Role "${actorRole}" is not authorized to issue stock.`,
        403
      );
    }
    const issuedIso = payload.issuedDate.includes('T')
      ? new Date(payload.issuedDate).toISOString()
      : new Date(`${payload.issuedDate}T12:00:00.000`).toISOString();

    const actorUuid = await this.resolveProfileUuid(payload.performedBy);
    const { data, error } = await this.client.rpc('app_record_stock_out', {
      p_variant_id: payload.variantId,
      p_quantity: roundQty(payload.quantity),
      p_reason: payload.reason?.trim() ?? '',
      p_performed_by: actorUuid,
      p_department_or_project: payload.departmentOrProject?.trim() || null,
      p_recipient_name: payload.recipientName?.trim() || null,
      p_batch_id: payload.batchId || null,
      p_issued_date: issuedIso,
      p_notes: payload.notes?.trim() || null,
    });
    if (error) throw mapRpcError(error);

    const rows = Array.isArray(data)
      ? (data as Array<Record<string, unknown>>)
      : data
        ? [data as Record<string, unknown>]
        : [];
    return this.hydrateTransactions(rows, env);
  }

  async recordAdjustment(
    payload: AdjustmentPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<StockTransaction> {
    if (!canRolePerform(actorRole, 'approve_adjustment')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Only Administrators may record authorized stock adjustments.',
        403
      );
    }
    const actorUuid = await this.resolveProfileUuid(payload.performedBy);
    const { data, error } = await this.client.rpc(
      'app_record_stock_adjustment',
      {
        p_variant_id: payload.variantId,
        p_direction: payload.direction,
        p_quantity: roundQty(payload.quantity),
        p_reason: payload.reason.trim(),
        p_performed_by: actorUuid,
        p_notes: payload.notes?.trim() || null,
      }
    );
    if (error) throw mapRpcError(error);

    const hydrated = await this.hydrateTransactions(
      [data as Record<string, unknown>],
      env
    );
    if (!hydrated[0]) {
      throw new LedgerOperationError(
        'NOT_FOUND',
        'Adjustment record could not be loaded.',
        500
      );
    }
    return hydrated[0];
  }

  async reverseTransaction(
    payload: ReversalPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<StockTransaction> {
    if (!canRolePerform(actorRole, 'reverse_transaction')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Only Administrators may reverse completed transactions.',
        403
      );
    }
    const actorUuid = await this.resolveProfileUuid(payload.performedBy);
    const { data, error } = await this.client.rpc(
      'app_reverse_stock_transaction',
      {
        p_transaction_id: payload.transactionId,
        p_reason: payload.reason.trim(),
        p_performed_by: actorUuid,
      }
    );
    if (error) throw mapRpcError(error);

    const hydrated = await this.hydrateTransactions(
      [data as Record<string, unknown>],
      env
    );
    if (!hydrated[0]) {
      throw new LedgerOperationError(
        'NOT_FOUND',
        'Reversal transaction could not be loaded.',
        500
      );
    }
    return hydrated[0];
  }

  private enrichTransactions(
    txs: StockTransaction[],
    items: CatalogueItemView[]
  ): RecentTransactionView[] {
    const byId = new Map(items.map((i) => [i.variant.id, i]));
    const out: RecentTransactionView[] = [];
    for (const tx of txs) {
      const item = byId.get(tx.variantId);
      if (!item) continue;
      out.push({
        ...tx,
        sku: item.variant.sku,
        variantName: item.variant.name,
        productTypeName: item.productType.name,
        categoryName: item.category.name,
        unitCode: item.variant.unitCode,
      });
    }
    return out;
  }

  async getDashboardOverview(
    env: DataEnvironment,
    preset: DateFilterPreset = 'this_month',
    customStart?: string | null,
    customEnd?: string | null
  ): Promise<DashboardOverviewData> {
    const [allItems, activeCategories, txData] = await Promise.all([
      this.listCatalogueItems(env, true),
      this.listCategories(env, false),
      this.fetchAllTransactions(env),
    ]);

    const activeItems = allItems.filter(
      (i) => i.variant.isActive && i.productType.isActive && i.category.isActive
    );
    const allTransactionsDesc = this.enrichTransactions(
      txData.allDesc,
      allItems
    );

    return computeDashboardOverviewFromRecords({
      environment: env,
      preset,
      customStart,
      customEnd,
      activeItems,
      allCategoriesCount: activeCategories.length,
      allTransactionsDesc,
      txByVariantDesc: txData.byVariantDesc,
    });
  }

  async listRecentTransactions(
    env: DataEnvironment,
    limit = 30
  ): Promise<RecentTransactionView[]> {
    const [items, txData] = await Promise.all([
      this.listCatalogueItems(env, true),
      this.fetchAllTransactions(env),
    ]);
    return this.enrichTransactions(txData.allDesc, items).slice(0, limit);
  }

  async listNotifications(env: DataEnvironment): Promise<NotificationItem[]> {
    await this.ensureDemoReady(env);
    const items = await this.listCatalogueItems(env, false);
    const lowVariantIds = items
      .filter(
        (i) =>
          i.stockStatus === 'out_of_stock' ||
          i.stockStatus === 'critical' ||
          i.stockStatus === 'low_stock'
      )
      .map((i) => i.variant.id);

    if (lowVariantIds.length > 0) {
      await Promise.all(
        lowVariantIds.map((vid) =>
          this.client.rpc('app_sync_variant_stock_alerts', {
            p_variant_id: vid,
          })
        )
      );
    }

    const { data, error } = await this.client
      .from('notifications')
      .select('*')
      .eq('is_demo', env === 'demo')
      .is('resolved_at', null)
      .order('created_at', { ascending: false });
    if (error) throw mapRpcError(error);

    const sevWeight: Record<string, number> = {
      critical: 0,
      warning: 1,
      info: 2,
    };
    return (data ?? [])
      .sort(
        (a, b) =>
          (sevWeight[String(a.severity)] ?? 9) -
          (sevWeight[String(b.severity)] ?? 9)
      )
      .map((r) => ({
        id: String(r.id),
        variantId: r.variant_id ? String(r.variant_id) : null,
        batchId: r.batch_id ? String(r.batch_id) : null,
        alertType: String(r.alert_type),
        severity: String(r.severity) as NotificationItem['severity'],
        title: String(r.title),
        message: String(r.message),
        isRead: Boolean(r.is_read),
        emailSent: Boolean(r.email_sent),
        whatsappSent: Boolean((r as Record<string, unknown>).whatsapp_sent),
        createdAt: String(r.created_at),
      }));
  }

  async getCriticalAlertState(
    variantId: string,
    env: DataEnvironment
  ): Promise<{
    notificationId: string | null;
    alertType: string | null;
    emailSent: boolean;
    whatsappSent: boolean;
  }> {
    const detail = await this.getVariantDetail(variantId, env);
    if (
      !detail ||
      !detail.variant.isActive ||
      (detail.stockStatus !== 'low_stock' &&
        detail.stockStatus !== 'critical' &&
        detail.stockStatus !== 'out_of_stock')
    ) {
      this.fallbackWhatsappSent.delete(`${env}:${variantId}`);
      return {
        notificationId: null,
        alertType: null,
        emailSent: false,
        whatsappSent: false,
      };
    }

    const expectedAlertType =
      detail.stockStatus === 'out_of_stock'
        ? 'out_of_stock'
        : detail.stockStatus === 'low_stock'
          ? 'low_stock'
          : 'critical_stock';
    const isDemo = env === 'demo';

    await this.client.rpc('app_sync_variant_stock_alerts', {
      p_variant_id: variantId,
    });

    const { data: activeRows } = await this.client
      .from('notifications')
      .select('*')
      .eq('variant_id', variantId)
      .is('batch_id', null)
      .eq('is_demo', isDemo)
      .is('resolved_at', null);

    const matching = (activeRows ?? []).find(
      (r) => String(r.alert_type) === expectedAlertType
    );

    if (!matching) {
      // Handle variants whose critical threshold is auto-derived (25% of min) even if older SQL RPC is still present
      await this.client
        .from('notifications')
        .update({ resolved_at: new Date().toISOString() })
        .eq('variant_id', variantId)
        .is('batch_id', null)
        .eq('is_demo', isDemo)
        .is('resolved_at', null)
        .in('alert_type', ['low_stock', 'critical_stock', 'out_of_stock'])
        .neq('alert_type', expectedAlertType);

      const title = `${detail.productType.name} — ${detail.variant.name} (${detail.variant.sku}) — ${expectedAlertType.replaceAll('_', ' ')}`;
      const msg = `Current balance is ${detail.currentQuantity} ${detail.variant.unitCode} (${detail.remainingPercent}% remaining; min level: ${detail.variant.minStockThreshold}% / ${detail.effectiveMinQuantity} ${detail.variant.unitCode}).`;

      const { data: inserted } = await this.client
        .from('notifications')
        .insert({
          variant_id: variantId,
          alert_type: expectedAlertType,
          severity: 'critical',
          title,
          message: msg,
          is_demo: isDemo,
        })
        .select('*')
        .maybeSingle();

      if (inserted) {
        const nid = String(inserted.id);
        return {
          notificationId: nid,
          alertType: expectedAlertType,
          emailSent: Boolean(inserted.email_sent),
          whatsappSent:
            Boolean((inserted as Record<string, unknown>).whatsapp_sent) ||
            this.fallbackWhatsappSent.get(`${env}:${variantId}`) === nid,
        };
      }

      const { data: retryRows } = await this.client
        .from('notifications')
        .select('*')
        .eq('variant_id', variantId)
        .is('batch_id', null)
        .eq('is_demo', isDemo)
        .is('resolved_at', null)
        .eq('alert_type', expectedAlertType)
        .limit(1);
      const retryRow = retryRows?.[0];
      if (!retryRow) {
        return {
          notificationId: null,
          alertType: expectedAlertType,
          emailSent: false,
          whatsappSent: false,
        };
      }
      const retryId = String(retryRow.id);
      return {
        notificationId: retryId,
        alertType: expectedAlertType,
        emailSent: Boolean(retryRow.email_sent),
        whatsappSent:
          Boolean((retryRow as Record<string, unknown>).whatsapp_sent) ||
          this.fallbackWhatsappSent.get(`${env}:${variantId}`) === retryId,
      };
    }

    const nid = String(matching.id);
    return {
      notificationId: nid,
      alertType: String(matching.alert_type),
      emailSent: Boolean(matching.email_sent),
      whatsappSent:
        Boolean((matching as Record<string, unknown>).whatsapp_sent) ||
        this.fallbackWhatsappSent.get(`${env}:${variantId}`) === nid,
    };
  }

  async markCriticalAlertSent(
    variantId: string,
    env: DataEnvironment,
    channel: 'email' | 'whatsapp'
  ): Promise<void> {
    const isDemo = env === 'demo';
    if (channel === 'email') {
      const { error } = await this.client
        .from('notifications')
        .update({ email_sent: true })
        .eq('variant_id', variantId)
        .is('batch_id', null)
        .eq('is_demo', isDemo)
        .is('resolved_at', null)
        .in('alert_type', ['low_stock', 'critical_stock', 'out_of_stock']);
      if (error) throw mapRpcError(error);
      return;
    }

    const { data, error } = await this.client
      .from('notifications')
      .update({ whatsapp_sent: true } as Record<string, unknown>)
      .eq('variant_id', variantId)
      .is('batch_id', null)
      .eq('is_demo', isDemo)
      .is('resolved_at', null)
      .in('alert_type', ['low_stock', 'critical_stock', 'out_of_stock'])
      .select('id');

    if (error && error.message.includes('whatsapp_sent')) {
      const { data: active } = await this.client
        .from('notifications')
        .select('id')
        .eq('variant_id', variantId)
        .is('batch_id', null)
        .eq('is_demo', isDemo)
        .is('resolved_at', null)
        .in('alert_type', ['low_stock', 'critical_stock', 'out_of_stock'])
        .limit(1);
      if (active?.[0]) {
        this.fallbackWhatsappSent.set(`${env}:${variantId}`, String(active[0].id));
      }
      return;
    }
    if (error) throw mapRpcError(error);
    if (data?.[0]) {
      this.fallbackWhatsappSent.set(`${env}:${variantId}`, String(data[0].id));
    }
  }

  async markNotificationRead(
    notificationId: string,
    env: DataEnvironment
  ): Promise<void> {
    const { error } = await this.client
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('is_demo', env === 'demo');
    if (error) throw mapRpcError(error);
  }

  async markAllNotificationsRead(env: DataEnvironment): Promise<void> {
    const { error } = await this.client
      .from('notifications')
      .update({ is_read: true })
      .eq('is_demo', env === 'demo')
      .is('resolved_at', null);
    if (error) throw mapRpcError(error);
  }

  async getReportSummary(
    env: DataEnvironment,
    preset: ReportDatePreset = 'this_month',
    customStart?: string | null,
    customEnd?: string | null,
    filters?: ReportFiltersInput,
    reportType: ReportType = 'stock_usage'
  ): Promise<ReportSummaryData> {
    const [allCatalogueItems, staffList, txData] = await Promise.all([
      this.listCatalogueItems(env, true),
      this.listStaff(),
      this.fetchAllTransactions(env),
    ]);

    return computeReportSummaryFromRecords({
      environment: env,
      preset,
      customStart,
      customEnd,
      filters,
      reportType,
      allCatalogueItems,
      staffList,
      txByVariantDesc: txData.byVariantDesc,
    });
  }

  async recordReportLog(
    input: {
      generatedBy: string;
      reportType: ReportType;
      format: 'preview' | 'xlsx' | 'pdf';
      dateRangeLabel: string;
      filtersSummary: string;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promise<ReportAuditLogEntry> {
    if (!canRolePerform(actorRole, 'view_reports')) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Unauthorized to generate reports.',
        403
      );
    }
    if (
      (input.format === 'xlsx' || input.format === 'pdf') &&
      !canRolePerform(actorRole, 'export_reports')
    ) {
      throw new LedgerOperationError(
        'FORBIDDEN',
        'Unauthorized to export reports.',
        403
      );
    }

    const staffMaps = await this.getStaffMaps();
    const actorUuid =
      staffMaps.aliasToUuid.get(input.generatedBy) ??
      deterministicUuid('staff', input.generatedBy);

    const { data, error } = await this.client
      .from('report_logs')
      .insert({
        generated_by: actorUuid,
        report_type: input.reportType,
        export_format: input.format,
        date_range_label: input.dateRangeLabel,
        filters_summary: input.filtersSummary,
        is_demo: env === 'demo',
      })
      .select()
      .single();
    if (error) throw mapRpcError(error);

    return {
      id: String(data.id),
      generatedBy: input.generatedBy,
      generatedByName: staffMaps.uuidToName.get(actorUuid) ?? 'Staff',
      reportType: String(data.report_type) as ReportType,
      format: String(data.export_format) as ReportAuditLogEntry['format'],
      dateRangeLabel: String(data.date_range_label),
      filtersSummary: String(data.filters_summary),
      generatedAt: String(data.generated_at),
    };
  }

  async listReportLogs(
    env: DataEnvironment,
    limit = 15
  ): Promise<ReportAuditLogEntry[]> {
    await this.ensureDemoReady(env);
    const [logsRes, staffMaps] = await Promise.all([
      this.client
        .from('report_logs')
        .select('*')
        .eq('is_demo', env === 'demo')
        .order('generated_at', { ascending: false })
        .limit(limit),
      this.getStaffMaps(),
    ]);
    if (logsRes.error) throw mapRpcError(logsRes.error);

    return (logsRes.data ?? []).map((r) => {
      const uuid = String(r.generated_by);
      return {
        id: String(r.id),
        generatedBy: staffMaps.uuidToAlias.get(uuid) ?? uuid,
        generatedByName: staffMaps.uuidToName.get(uuid) ?? 'Staff',
        reportType: String(r.report_type) as ReportType,
        format: String(r.export_format) as ReportAuditLogEntry['format'],
        dateRangeLabel: String(r.date_range_label),
        filtersSummary: String(r.filters_summary),
        generatedAt: String(r.generated_at),
      };
    });
  }
}

let singletonSupabaseStore: SupabaseInventoryStore | null = null;

export function getSupabaseStore(): SupabaseInventoryStore {
  if (!singletonSupabaseStore) {
    singletonSupabaseStore = new SupabaseInventoryStore();
  }
  return singletonSupabaseStore;
}
