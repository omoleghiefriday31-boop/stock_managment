import type { DatabaseSync } from 'node:sqlite';

function daysAgoIso(days: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

function daysAgoDate(days: number): string {
  return daysAgoIso(days).slice(0, 10);
}

interface SeedVariantSpec {
  id: string;
  productTypeId: string;
  name: string;
  sku: string;
  unitCode?: string;
  min: number;
  critical?: number;
  reorder?: number;
  openingQty: number;
  movements: Array<{
    type: 'stock_in' | 'stock_out';
    qty: number;
    daysAgo: number;
    supplierId?: string;
    reason?: string;
    dept?: string;
    recipient?: string;
    staffId: string;
    notes?: string;
  }>;
}

function makeStandardFour(
  prefixId: string,
  productTypeId: string,
  skuPrefix: string,
  baseQty: number,
  lowVariant?: 'Classic Lustre' | 'Egg Shell' | 'Translux' | 'Nubis',
  outVariant?: 'Classic Lustre' | 'Egg Shell' | 'Translux' | 'Nubis'
): SeedVariantSpec[] {
  const finishes: Array<{ label: 'Classic Lustre' | 'Egg Shell' | 'Translux' | 'Nubis'; code: string }> = [
    { label: 'Classic Lustre', code: 'CLS' },
    { label: 'Egg Shell', code: 'EGG' },
    { label: 'Translux', code: 'TRX' },
    { label: 'Nubis', code: 'NUB' },
  ];

  return finishes.map((f, idx) => {
    const id = `${prefixId}-${f.code.toLowerCase()}`;
    const sku = `${skuPrefix}-${f.code}`;
    if (outVariant === f.label) {
      return {
        id,
        productTypeId,
        name: f.label,
        sku,
        min: 20,
        critical: 5,
        reorder: 400,
        openingQty: 200,
        movements: [
          {
            type: 'stock_out',
            qty: 200,
            daysAgo: 4,
            reason: 'Client Order Fulfillment',
            dept: 'Card Personalization',
            recipient: 'Batch Fulfillment',
            staffId: 'staff-off-1',
          },
        ],
      };
    }

    if (lowVariant === f.label) {
      return {
        id,
        productTypeId,
        name: f.label,
        sku,
        min: 20,
        critical: 5,
        reorder: 500,
        openingQty: 420,
        movements: [
          {
            type: 'stock_out',
            qty: 350,
            daysAgo: 3,
            reason: 'Client Order Fulfillment',
            dept: 'UV Print Floor',
            recipient: 'Print Desk',
            staffId: 'staff-off-1',
          },
        ], // remaining: 70 / 420 = 16.7% (Running Low <= 20%)
      };
    }

    return {
      id,
      productTypeId,
      name: f.label,
      sku,
      min: 20,
      critical: 5,
      reorder: 500,
      openingQty: baseQty + idx * 60,
      movements:
        idx === 0
          ? [
            {
              type: 'stock_out',
              qty: 120,
              daysAgo: 18,
              reason: 'Production / Printing',
              dept: 'UV Line 1',
              staffId: 'staff-off-1',
            },
            {
              type: 'stock_in',
              qty: 250,
              daysAgo: 6,
              supplierId: 'sup-demo-1',
              staffId: 'staff-mgr-1',
              notes: 'Restock shipment',
            },
            {
              type: 'stock_out',
              qty: 80,
              daysAgo: 1,
              reason: 'Client Order Fulfillment',
              dept: 'Express Desk',
              staffId: 'staff-off-1',
            },
          ]
          : idx === 1
            ? [
              {
                type: 'stock_out',
                qty: 90,
                daysAgo: 5,
                reason: 'Client Order Fulfillment',
                dept: 'Card Floor',
                staffId: 'staff-off-1',
              },
            ]
            : [],
    };
  });
}

export interface DemoDataset {
  nowIso: string;
  units: Array<[string, string, number]>;
  staff: Array<[string, string, string, string, string, string?]>;
  suppliers: Array<[string, string, string, string, string, string]>;
  categories: Array<[string, string, string, string, number]>;
  productTypes: Array<[string, string, string, string, string, number]>;
  variants: SeedVariantSpec[];
  resolvedTransactions: Array<{
    id: string;
    referenceNumber: string;
    variantId: string;
    transactionType: 'opening' | 'stock_in' | 'stock_out';
    quantity: number;
    signedQuantity: number;
    balanceBefore: number;
    balanceAfter: number;
    transactionDate: string;
    supplierId: string | null;
    reason: string;
    departmentOrProject: string | null;
    recipientName: string | null;
    notes: string | null;
    performedBy: string;
    createdAt: string;
  }>;
  resolvedBalances: Array<{
    variantId: string;
    currentQuantity: number;
    totalReceived: number;
    totalIssued: number;
    lastTransactionAt: string | null;
    updatedAt: string;
  }>;
}

export function buildDemoDataset(): DemoDataset {
  const nowIso = new Date().toISOString();

  const units: Array<[string, string, number]> = [
    ['pieces', 'Pieces', 0],
    ['bottles', 'Bottles', 0],
    ['packs', 'Packs', 0],
    ['rolls', 'Rolls', 1],
    ['sheets', 'Sheets', 0],
    ['litres', 'Litres', 1],
  ];

  const staff: Array<[string, string, string, string, string, string?]> = [
    ['staff-admin-1', 'FRIDAY', 'omoleghiefriday31@gmail.com', 'administrator', 'Operations & Governance', '07081041603'],
    ['staff-mgr-1', 'Favour', 'ifeoluwamichael448@gmail.com', 'inventory_manager', 'Inventory Control', '09064373491'],
    ['staff-off-1', 'LOVE', 'loveolaoye2@gmail.com', 'store_officer', 'Main Store Room', '+234 814 970 6739'],
    ['staff-mgmt-1', 'Mr Paul', 'mr.paul@xtremecardz.internal', 'management', 'Executive Leadership'],
  ];

  const suppliers: Array<[string, string, string, string, string, string]> = [
    ['sup-demo-1', 'Apex SmartCard Tech Ltd', 'Kelvin Zhou', 'orders@apexsmartcard.example', '+234-800-110-2200', 'RFID, NFC, Mifare & Metal card stock'],
    ['sup-demo-2', 'Heritage Craft & Print Co.', 'Daniel Kalu', 'sales@heritagepaper.example', '+234-800-550-6600', 'Vintage notepads, crafts & holders'],
    ['sup-demo-3', 'Studio Trim & Holders Ltd', 'Amaka Nwosu', 'dispatch@studiotrim.example', '+234-800-770-8800', 'Card holders and specialty sleeves'],
  ];

  const categories: Array<[string, string, string, string, number]> = [
    ['cat-cards', 'Cards', 'cards', 'RFID, NFC, Mifare, Metal, Acrylic, Gold, Dual Chip, and Normal card blanks.', 1],
    ['cat-holders', 'Card Holders', 'card-holders', 'Plastic, Metal, Big Metal, Silicon, and Leather card holders.', 2],
    ['cat-crafts', 'Crafts', 'crafts', 'Iron statues, iron cars, display pieces, and craft items.', 3],
    ['cat-vintage-pads', 'Vintage Notepads', 'vintage-notepads', 'Timeless, Generic, and Small Size vintage notepads.', 4],
  ];

  const productTypes: Array<[string, string, string, string, string, number]> = [
    ['pt-rfid', 'cat-cards', 'RFID', 'rfid', 'Standard RFID contactless cards across 4 finishes', 0],
    ['pt-nfc-cards', 'cat-cards', 'NFC Cards', 'nfc-cards', 'Programmable NFC cards across 4 finishes', 0],
    ['pt-mifare-cards', 'cat-cards', 'Mifare Cards', 'mifare-cards', 'Mifare smart cards across 4 finishes', 0],
    ['pt-metal-cards', 'cat-cards', 'Metal Cards', 'metal-cards', 'Engraved luxury metal card styles', 0],
    ['pt-acrylic-cards', 'cat-cards', 'Acrylic Cards', 'acrylic-cards', 'Custom rigid acrylic card formats', 0],
    ['pt-gold-cards', 'cat-cards', 'Gold', 'gold', 'Metallic gold finish cards across 4 variants', 0],
    ['pt-normal-cards', 'cat-cards', 'Normal Cards', 'normal-cards', 'Standard printable PVC cards', 0],
    ['pt-rfid-dual-chip', 'cat-cards', 'RFID Dual Chip', 'rfid-dual-chip', 'Dual-frequency standalone RFID card stock', 1],
    ['pt-mifara', 'cat-cards', 'Mifara', 'mifara', 'Mifara card line across 4 finishes', 0],
    ['pt-hld-plastic', 'cat-holders', 'Plastic', 'plastic', 'Durable plastic card holder', 1],
    ['pt-hld-metal', 'cat-holders', 'Metal', 'metal', 'Slim brushed metal card holder', 1],
    ['pt-hld-big-metal', 'cat-holders', 'Big Metal', 'big-metal', 'Heavy-duty oversized metal holder', 1],
    ['pt-hld-silicon', 'cat-holders', 'Silicon', 'silicon', 'Flexible silicone protective sleeve', 1],
    ['pt-hld-leather', 'cat-holders', 'Leather', 'leather', 'Executive stitched leather card holder', 1],
    ['pt-crf-iron-black', 'cat-crafts', 'Iron Black', 'iron-black', 'Matte black iron craft sculpture', 1],
    ['pt-crf-iron-statue', 'cat-crafts', 'Iron Statue', 'iron-statue', 'Handcrafted iron statue piece', 1],
    ['pt-crf-iron-car', 'cat-crafts', 'Iron Car', 'iron-car', 'Desktop iron model car craft', 1],
    ['pt-crf-iron-big-statue', 'cat-crafts', 'Iron Big Statue', 'iron-big-statue', 'Large decorative iron statue', 1],
    ['pt-crf-cart-horse', 'cat-crafts', 'Cart Horse', 'cart-horse', 'Decorative iron cart horse craft', 1],
    ['pt-vnp-timeless', 'cat-vintage-pads', 'Timeless', 'timeless', 'Signature Timeless vintage hardcover notepad', 1],
    ['pt-vnp-generic', 'cat-vintage-pads', 'Generic', 'generic', 'Classic Generic vintage kraft notepad', 1],
    ['pt-vnp-small', 'cat-vintage-pads', 'Small Size', 'small-size', 'Compact pocket vintage notepad', 1],
  ];

  const variants: SeedVariantSpec[] = [
    ...makeStandardFour('var-rfid', 'pt-rfid', 'CRD-RFD', 700, 'Translux'),
    ...makeStandardFour('var-nfc', 'pt-nfc-cards', 'CRD-NFC', 900, 'Egg Shell'),
    ...makeStandardFour('var-mfr', 'pt-mifare-cards', 'CRD-MFR', 550),
    ...[
      { code: 'PLK', name: 'Polka', qty: 320, low: false },
      { code: 'KIA', name: 'Kiaudio Base', qty: 280, low: false },
      { code: 'PLX', name: 'Plexus', qty: 190, low: false },
      { code: 'HNC', name: 'Honey Comb', qty: 85, low: true },
      { code: 'DCO', name: 'Deco', qty: 240, low: false },
      { code: 'STD', name: 'Standard', qty: 500, low: false },
      { code: 'HLD', name: 'Haldio', qty: 210, low: false },
      { code: 'FLR', name: 'Fleur', qty: 175, low: false },
      { code: 'BMB', name: 'Bamboo', qty: 0, low: false, out: true },
    ].map((m): SeedVariantSpec => ({
      id: `var-mtl-${m.code.toLowerCase()}`,
      productTypeId: 'pt-metal-cards',
      name: m.name,
      sku: `CRD-MTL-${m.code}`,
      min: 20,
      critical: 5,
      reorder: 250,
      openingQty: m.out ? 120 : m.low ? 220 : m.qty,
      movements: m.out
        ? [{ type: 'stock_out', qty: 120, daysAgo: 2, reason: 'Client Order Fulfillment', dept: 'Laser Engraving', staffId: 'staff-off-1' }]
        : m.low
          ? [{ type: 'stock_out', qty: 185, daysAgo: 1, reason: 'Client Order Fulfillment', dept: 'Laser Engraving', staffId: 'staff-off-1' }]
          : [],
    })),
    ...[
      { code: 'BIG', name: 'Big Size', qty: 400 },
      { code: 'SML', name: 'Small Size', qty: 350 },
      { code: 'CRV', name: 'Small Curve', qty: 270 },
      { code: 'WHT', name: 'White', qty: 460 },
    ].map((a, idx): SeedVariantSpec => ({
      id: `var-acr-${a.code.toLowerCase()}`,
      productTypeId: 'pt-acrylic-cards',
      name: a.name,
      sku: `CRD-ACR-${a.code}`,
      min: 20,
      critical: 5,
      reorder: 300,
      openingQty: a.qty,
      movements: idx === 0 ? [{ type: 'stock_out', qty: 65, daysAgo: 3, reason: 'Production / Printing', dept: 'UV Line 2', staffId: 'staff-off-1' }] : [],
    })),
    ...makeStandardFour('var-gld', 'pt-gold-cards', 'CRD-GLD', 420, undefined, 'Nubis'),
    ...makeStandardFour('var-nrm', 'pt-normal-cards', 'CRD-NRM', 1200),
    {
      id: 'var-rfid-dual',
      productTypeId: 'pt-rfid-dual-chip',
      name: 'RFID Dual Chip',
      sku: 'CRD-RFD-DUAL',
      min: 20,
      critical: 5,
      reorder: 400,
      openingQty: 540,
      movements: [
        { type: 'stock_out', qty: 90, daysAgo: 4, reason: 'Client Order Fulfillment', dept: 'Access Systems', staffId: 'staff-off-1' },
      ],
    },
    ...makeStandardFour('var-mfa', 'pt-mifara', 'CRD-MFA', 480),
    {
      id: 'var-hld-plastic',
      productTypeId: 'pt-hld-plastic',
      name: 'Plastic',
      sku: 'HLD-PLS',
      min: 20,
      critical: 5,
      reorder: 300,
      openingQty: 450,
      movements: [{ type: 'stock_out', qty: 75, daysAgo: 2, reason: 'Client Order Fulfillment', dept: 'Dispatch Bay', staffId: 'staff-off-1' }],
    },
    {
      id: 'var-hld-metal',
      productTypeId: 'pt-hld-metal',
      name: 'Metal',
      sku: 'HLD-MTL',
      min: 20,
      critical: 5,
      reorder: 200,
      openingQty: 260,
      movements: [],
    },
    {
      id: 'var-hld-big-metal',
      productTypeId: 'pt-hld-big-metal',
      name: 'Big Metal',
      sku: 'HLD-BMT',
      min: 20,
      critical: 5,
      reorder: 150,
      openingQty: 140,
      movements: [{ type: 'stock_out', qty: 115, daysAgo: 1, reason: 'Client Order Fulfillment', dept: 'Dispatch Bay', staffId: 'staff-off-1' }],
    },
    {
      id: 'var-hld-silicon',
      productTypeId: 'pt-hld-silicon',
      name: 'Silicon',
      sku: 'HLD-SIL',
      min: 20,
      critical: 5,
      reorder: 300,
      openingQty: 380,
      movements: [],
    },
    {
      id: 'var-hld-leather',
      productTypeId: 'pt-hld-leather',
      name: 'Leather',
      sku: 'HLD-LTH',
      min: 20,
      critical: 5,
      reorder: 200,
      openingQty: 210,
      movements: [],
    },
    {
      id: 'var-crf-iron-black',
      productTypeId: 'pt-crf-iron-black',
      name: 'Iron Black',
      sku: 'CRF-IRN-BLK',
      min: 20,
      critical: 5,
      reorder: 50,
      openingQty: 64,
      movements: [{ type: 'stock_out', qty: 12, daysAgo: 5, reason: 'Client Order Fulfillment', dept: 'Gift Studio', staffId: 'staff-off-1' }],
    },
    {
      id: 'var-crf-iron-statue',
      productTypeId: 'pt-crf-iron-statue',
      name: 'Iron Statue',
      sku: 'CRF-IRN-STT',
      min: 20,
      critical: 5,
      reorder: 40,
      openingQty: 42,
      movements: [],
    },
    {
      id: 'var-crf-iron-car',
      productTypeId: 'pt-crf-iron-car',
      name: 'Iron Car',
      sku: 'CRF-IRN-CAR',
      min: 20,
      critical: 5,
      reorder: 40,
      openingQty: 36,
      movements: [],
    },
    {
      id: 'var-crf-iron-big-statue',
      productTypeId: 'pt-crf-iron-big-statue',
      name: 'Iron Big Statue',
      sku: 'CRF-IRN-BST',
      min: 20,
      critical: 5,
      reorder: 25,
      openingQty: 18,
      movements: [{ type: 'stock_out', qty: 15, daysAgo: 2, reason: 'Client Order Fulfillment', dept: 'VIP Gifts', staffId: 'staff-off-1' }],
    },
    {
      id: 'var-crf-cart-horse',
      productTypeId: 'pt-crf-cart-horse',
      name: 'Cart Horse',
      sku: 'CRF-CRT-HRS',
      min: 20,
      critical: 5,
      reorder: 35,
      openingQty: 30,
      movements: [],
    },
    {
      id: 'var-vnp-timeless',
      productTypeId: 'pt-vnp-timeless',
      name: 'Timeless',
      sku: 'VNP-TML',
      min: 20,
      critical: 5,
      reorder: 300,
      openingQty: 340,
      movements: [{ type: 'stock_out', qty: 45, daysAgo: 3, reason: 'Client Order Fulfillment', dept: 'Gift Sets', staffId: 'staff-off-1' }],
    },
    {
      id: 'var-vnp-generic',
      productTypeId: 'pt-vnp-generic',
      name: 'Generic',
      sku: 'VNP-GEN',
      min: 20,
      critical: 5,
      reorder: 300,
      openingQty: 420,
      movements: [],
    },
    {
      id: 'var-vnp-small',
      productTypeId: 'pt-vnp-small',
      name: 'Small Size',
      sku: 'VNP-SML',
      min: 20,
      critical: 5,
      reorder: 250,
      openingQty: 220,
      movements: [],
    },
  ];

  let seq = 2000;
  const nextRef = (prefix: string, daysAgo: number) => {
    seq += 1;
    const dStr = daysAgoDate(daysAgo).replaceAll('-', '');
    return `${prefix}-${dStr}-${seq}`;
  };

  const resolvedTransactions: DemoDataset['resolvedTransactions'] = [];
  const resolvedBalances: DemoDataset['resolvedBalances'] = [];

  for (const spec of variants) {
    let running = 0;
    let totalIn = 0;
    let totalOut = 0;
    let lastTxIso: string | null = null;

    if (spec.openingQty > 0) {
      const txIso = daysAgoIso(45, 9);
      resolvedTransactions.push({
        id: `tx-demo-${seq + 1}`,
        referenceNumber: nextRef('TX-OPN', 45),
        variantId: spec.id,
        transactionType: 'opening',
        quantity: spec.openingQty,
        signedQuantity: spec.openingQty,
        balanceBefore: 0,
        balanceAfter: spec.openingQty,
        transactionDate: txIso,
        supplierId: null,
        reason: 'Opening Stock Balance',
        departmentOrProject: null,
        recipientName: null,
        notes: 'Initial store opening balance',
        performedBy: 'staff-admin-1',
        createdAt: txIso,
      });
      running = spec.openingQty;
      totalIn += spec.openingQty;
      lastTxIso = txIso;
    }

    const sortedMovements = [...spec.movements].sort((a, b) => b.daysAgo - a.daysAgo);
    for (const mv of sortedMovements) {
      const txIso = daysAgoIso(mv.daysAgo, mv.type === 'stock_in' ? 10 : 14);
      const before = running;
      if (mv.type === 'stock_in') {
        running = Math.round((before + mv.qty) * 1000) / 1000;
        totalIn = Math.round((totalIn + mv.qty) * 1000) / 1000;
        resolvedTransactions.push({
          id: `tx-demo-${seq + 1}`,
          referenceNumber: nextRef('TX-IN', mv.daysAgo),
          variantId: spec.id,
          transactionType: 'stock_in',
          quantity: mv.qty,
          signedQuantity: mv.qty,
          balanceBefore: before,
          balanceAfter: running,
          transactionDate: txIso,
          supplierId: mv.supplierId ?? null,
          reason: 'Stock Receipt',
          departmentOrProject: null,
          recipientName: null,
          notes: mv.notes ?? null,
          performedBy: mv.staffId,
          createdAt: txIso,
        });
      } else {
        running = Math.round((before - mv.qty) * 1000) / 1000;
        totalOut = Math.round((totalOut + mv.qty) * 1000) / 1000;
        resolvedTransactions.push({
          id: `tx-demo-${seq + 1}`,
          referenceNumber: nextRef('TX-OUT', mv.daysAgo),
          variantId: spec.id,
          transactionType: 'stock_out',
          quantity: mv.qty,
          signedQuantity: -mv.qty,
          balanceBefore: before,
          balanceAfter: running,
          transactionDate: txIso,
          supplierId: null,
          reason: mv.reason ?? 'Production / Printing',
          departmentOrProject: mv.dept ?? null,
          recipientName: mv.recipient ?? null,
          notes: mv.notes ?? null,
          performedBy: mv.staffId,
          createdAt: txIso,
        });
      }
      lastTxIso = txIso;
    }

    resolvedBalances.push({
      variantId: spec.id,
      currentQuantity: running,
      totalReceived: totalIn,
      totalIssued: totalOut,
      lastTransactionAt: lastTxIso,
      updatedAt: nowIso,
    });
  }

  return {
    nowIso,
    units,
    staff,
    suppliers,
    categories,
    productTypes,
    variants,
    resolvedTransactions,
    resolvedBalances,
  };
}

export function seedDemoData(db: DatabaseSync): void {
  const dataset = buildDemoDataset();
  const { nowIso } = dataset;

  const insertUnit = db.prepare(`
    INSERT OR IGNORE INTO units_of_measure (code, label, allows_decimal, is_active)
    VALUES (?, ?, ?, 1)
  `);
  for (const u of dataset.units) insertUnit.run(...u);

  const insertStaff = db.prepare(`
    INSERT OR IGNORE INTO staff_members (id, full_name, email, phone, role, department, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);
  for (const [id, fullName, email, role, department, phone] of dataset.staff) {
    insertStaff.run(id, fullName, email, phone ?? null, role, department);
  }

  const insertSupplier = db.prepare(`
    INSERT OR IGNORE INTO suppliers (id, name, contact_name, email, phone, notes, is_active, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 1, 1)
  `);
  for (const sup of dataset.suppliers) insertSupplier.run(...sup);

  const insertCat = db.prepare(`
    INSERT OR IGNORE INTO categories (id, name, slug, description, custom_field_schema, sort_order, is_active, is_demo, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
  `);
  for (const [id, name, slug, desc, sort] of dataset.categories) {
    insertCat.run(id, name, slug, desc, '[]', sort, nowIso, nowIso);
  }

  const insertPt = db.prepare(`
    INSERT OR IGNORE INTO product_types (id, category_id, name, slug, description, is_standalone, is_active, is_demo, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
  `);
  for (const [id, catId, name, slug, desc, standalone] of dataset.productTypes) {
    insertPt.run(id, catId, name, slug, desc, standalone, nowIso, nowIso);
  }

  const insertVar = db.prepare(`
    INSERT INTO variants (
      id, product_type_id, name, sku, unit_code,
      min_stock_threshold, critical_stock_threshold, reorder_quantity,
      track_batches, track_expiry, allocation_strategy, custom_attributes,
      is_active, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'NONE', '{}', 1, 1, ?, ?)
  `);
  for (const spec of dataset.variants) {
    const createdAt = daysAgoIso(60, 8);
    insertVar.run(
      spec.id,
      spec.productTypeId,
      spec.name,
      spec.sku,
      spec.unitCode ?? 'pieces',
      spec.min,
      spec.critical ?? Math.max(1, Math.floor(spec.min * 0.25)),
      spec.reorder ?? spec.min * 2,
      createdAt,
      nowIso
    );
  }

  const insertBal = db.prepare(`
    INSERT INTO stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at)
    VALUES (?, ?, ?, ?, 0, ?, 1, ?)
  `);
  for (const bal of dataset.resolvedBalances) {
    insertBal.run(
      bal.variantId,
      bal.currentQuantity,
      bal.totalReceived,
      bal.totalIssued,
      bal.lastTransactionAt,
      bal.updatedAt
    );
  }

  const insertTx = db.prepare(`
    INSERT INTO stock_transactions (
      id, reference_number, variant_id, batch_id, transaction_type,
      quantity, signed_quantity, balance_before, balance_after,
      transaction_date, supplier_id, reason, department_or_project, recipient_name,
      notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at
    ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1, ?)
  `);
  for (const tx of dataset.resolvedTransactions) {
    insertTx.run(
      tx.id,
      tx.referenceNumber,
      tx.variantId,
      tx.transactionType,
      tx.quantity,
      tx.signedQuantity,
      tx.balanceBefore,
      tx.balanceAfter,
      tx.transactionDate,
      tx.supplierId,
      tx.reason,
      tx.departmentOrProject,
      tx.recipientName,
      tx.notes,
      tx.performedBy,
      tx.createdAt
    );
  }
}
