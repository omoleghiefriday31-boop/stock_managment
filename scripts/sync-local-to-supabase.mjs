import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toUuid(ns, id) {
  if (!id) return null;
  if (UUID_REGEX.test(id)) return id.toLowerCase();
  const h = crypto.createHash('sha256').update(`${ns}:${id}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function main() {
  const root = process.cwd();
  loadEnvFile(path.join(root, '.env.local'));
  loadEnvFile(path.join(root, '.env'));

  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  if (!url || !serviceKey) {
    console.error(
      'Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment / .env.local'
    );
    process.exit(1);
  }

  const dbPath = path.join(root, '.local-data', 'inventory.db');
  if (!fs.existsSync(dbPath)) {
    console.error(`Local SQLite database not found at ${dbPath}`);
    process.exit(1);
  }

  const db = new DatabaseSync(dbPath, { readOnly: true });
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Sync Staff Profiles
  const staff = db.prepare('SELECT * FROM staff_members').all();
  for (const s of staff) {
    const { error } = await supabase.from('profiles').upsert(
      {
        id: toUuid('staff', s.id),
        legacy_id: s.id,
        full_name: s.full_name,
        email: s.email,
        role: s.role,
        department: s.department,
        is_active: Number(s.is_active) === 1,
      },
      { onConflict: 'email' }
    );
    if (error) throw new Error(`Profile sync failed (${s.email}): ${error.message}`);
  }

  // 2. Sync Live Store Categories (is_demo = 0)
  const categories = db
    .prepare('SELECT * FROM categories WHERE is_demo = 0 ORDER BY sort_order, name')
    .all();
  if (categories.length > 0) {
    const { error } = await supabase.from('categories').upsert(
      categories.map((c) => ({
        id: toUuid('cat', c.id),
        name: c.name,
        slug: c.slug,
        description: c.description,
        custom_field_schema: JSON.parse(c.custom_field_schema || '[]'),
        sort_order: Number(c.sort_order),
        is_active: Number(c.is_active) === 1,
        is_demo: false,
        created_at: c.created_at,
        updated_at: c.updated_at,
      })),
      { onConflict: 'slug,is_demo', ignoreDuplicates: true }
    );
    if (error) throw new Error(`Categories sync failed: ${error.message}`);
  }

  // 3. Sync Product Types
  const productTypes = db
    .prepare('SELECT * FROM product_types WHERE is_demo = 0')
    .all();
  if (productTypes.length > 0) {
    const { error } = await supabase.from('product_types').upsert(
      productTypes.map((pt) => ({
        id: toUuid('pt', pt.id),
        category_id: toUuid('cat', pt.category_id),
        name: pt.name,
        slug: pt.slug,
        description: pt.description,
        is_standalone: Number(pt.is_standalone) === 1,
        is_active: Number(pt.is_active) === 1,
        is_demo: false,
        created_at: pt.created_at,
        updated_at: pt.updated_at,
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (error) throw new Error(`Product types sync failed: ${error.message}`);
  }

  // 4. Sync Suppliers
  const suppliers = db
    .prepare('SELECT * FROM suppliers WHERE is_demo = 0')
    .all();
  if (suppliers.length > 0) {
    const { error } = await supabase.from('suppliers').upsert(
      suppliers.map((s) => ({
        id: toUuid('sup', s.id),
        name: s.name,
        contact_name: s.contact_name,
        email: s.email,
        phone: s.phone,
        notes: s.notes,
        is_active: Number(s.is_active) === 1,
        is_demo: false,
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (error) throw new Error(`Suppliers sync failed: ${error.message}`);
  }

  // 5. Sync Variants
  const variants = db.prepare('SELECT * FROM variants WHERE is_demo = 0').all();
  if (variants.length > 0) {
    const { error } = await supabase.from('variants').upsert(
      variants.map((v) => ({
        id: toUuid('var', v.id),
        product_type_id: toUuid('pt', v.product_type_id),
        name: v.name,
        sku: v.sku,
        unit_code: v.unit_code,
        min_stock_threshold: Number(v.min_stock_threshold),
        critical_stock_threshold: Number(v.critical_stock_threshold),
        threshold_mode: v.threshold_mode || 'percent',
        reorder_quantity: Number(v.reorder_quantity),
        track_batches: Number(v.track_batches) === 1,
        track_expiry: Number(v.track_expiry) === 1,
        allocation_strategy: v.allocation_strategy || 'NONE',
        custom_attributes: JSON.parse(v.custom_attributes || '{}'),
        is_active: Number(v.is_active) === 1,
        is_demo: false,
        created_at: v.created_at,
        updated_at: v.updated_at,
      })),
      { onConflict: 'sku,is_demo', ignoreDuplicates: true }
    );
    if (error) throw new Error(`Variants sync failed: ${error.message}`);
  }

  // 6. Sync Batches
  const batches = db.prepare('SELECT * FROM batches WHERE is_demo = 0').all();
  if (batches.length > 0) {
    const { error } = await supabase.from('batches').upsert(
      batches.map((b) => ({
        id: toUuid('batch', b.id),
        variant_id: toUuid('var', b.variant_id),
        batch_number: b.batch_number,
        supplier_id: toUuid('sup', b.supplier_id),
        received_date: b.received_date,
        expiry_date: b.expiry_date,
        initial_quantity: Number(b.initial_quantity),
        remaining_quantity: Number(b.remaining_quantity),
        notes: b.notes,
        is_demo: false,
        created_at: b.created_at,
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (error) throw new Error(`Batches sync failed: ${error.message}`);
  }

  // 7. Sync Transactions & Initial Balances
  const txs = db
    .prepare(
      'SELECT * FROM stock_transactions WHERE is_demo = 0 ORDER BY transaction_date ASC, created_at ASC'
    )
    .all();
  if (txs.length > 0) {
    const { error } = await supabase.from('stock_transactions').upsert(
      txs.map((t) => ({
        id: toUuid('tx', t.id),
        reference_number: t.reference_number,
        variant_id: toUuid('var', t.variant_id),
        batch_id: toUuid('batch', t.batch_id),
        transaction_type: t.transaction_type,
        quantity: Number(t.quantity),
        signed_quantity: Number(t.signed_quantity),
        balance_before: Number(t.balance_before),
        balance_after: Number(t.balance_after),
        transaction_date: t.transaction_date,
        supplier_id: toUuid('sup', t.supplier_id),
        reason: t.reason,
        department_or_project: t.department_or_project,
        recipient_name: t.recipient_name,
        notes: t.notes,
        performed_by: toUuid('staff', t.performed_by),
        approved_by: toUuid('staff', t.approved_by),
        reversed_transaction_id: toUuid('tx', t.reversed_transaction_id),
        is_demo: false,
        created_at: t.created_at,
      })),
      { onConflict: 'reference_number', ignoreDuplicates: true }
    );
    if (error) throw new Error(`Transactions sync failed: ${error.message}`);
  }

  const balances = db
    .prepare('SELECT * FROM stock_balances WHERE is_demo = 0')
    .all();
  for (const b of balances) {
    const vid = toUuid('var', b.variant_id);
    const { data: existingBal } = await supabase
      .from('stock_balances')
      .select('last_transaction_at')
      .eq('variant_id', vid)
      .maybeSingle();
    if (!existingBal || !existingBal.last_transaction_at) {
      const { error } = await supabase.from('stock_balances').upsert({
        variant_id: vid,
        current_quantity: Number(b.current_quantity),
        total_received: Number(b.total_received),
        total_issued: Number(b.total_issued),
        net_adjustments: Number(b.net_adjustments),
        last_transaction_at: b.last_transaction_at,
        is_demo: false,
        updated_at: b.updated_at,
      });
      if (error) throw new Error(`Balance sync failed: ${error.message}`);
    }
  }

  // 8. Sync Report Logs
  const logs = db.prepare('SELECT * FROM report_logs WHERE is_demo = 0').all();
  if (logs.length > 0) {
    const { error } = await supabase.from('report_logs').upsert(
      logs.map((l) => ({
        id: toUuid('rep', l.id),
        generated_by: toUuid('staff', l.generated_by),
        report_type: l.report_type,
        export_format: l.export_format,
        date_range_label: l.date_range_label,
        filters_summary: l.filters_summary,
        is_demo: false,
        generated_at: l.generated_at,
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (error) throw new Error(`Report logs sync failed: ${error.message}`);
  }

  console.log(
    `Supabase sync complete: ${categories.length} category, ${productTypes.length} product types, ${variants.length} variants, ${txs.length} transactions, ${logs.length} report logs.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
