import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {hashPassword, normalizeBdPhone} from './auth.ts';

const dbFilePath = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.resolve(process.cwd(), 'data', 'rms.sqlite');

fs.mkdirSync(path.dirname(dbFilePath), {recursive: true});

export const db = new DatabaseSync(dbFilePath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function dhakaDateString(isoString?: string): string {
  const dt = isoString ? new Date(isoString) : new Date();
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export function runTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore secondary rollback errors
    }
    throw err;
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_templates (
      slug TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_bn TEXT NOT NULL,
      description_en TEXT NOT NULL,
      description_bn TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      address TEXT NOT NULL,
      monthly_fee_paisa INTEGER NOT NULL DEFAULT 0,
      active_template_slug TEXT NOT NULL DEFAULT 'modern_cards' REFERENCES menu_templates(slug),
      timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
      qr_style_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_profiles (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_platform_admin INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      session_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurant_memberships (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      user_id TEXT NOT NULL REFERENCES user_profiles(id),
      role TEXT NOT NULL CHECK (role IN ('owner', 'waiter', 'chef')),
      short_address TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (restaurant_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS subscription_records (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      period_month TEXT NOT NULL,
      amount_paisa INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('paid', 'due', 'waived')),
      note TEXT NOT NULL DEFAULT '',
      recorded_by_user_id TEXT REFERENCES user_profiles(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurant_tables (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      table_number TEXT NOT NULL,
      display_name TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 4,
      is_active INTEGER NOT NULL DEFAULT 1,
      current_session_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (restaurant_id, table_number)
    );

    CREATE TABLE IF NOT EXISTS table_sessions (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id),
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
      opened_by_user_id TEXT NOT NULL REFERENCES user_profiles(id),
      closed_by_user_id TEXT REFERENCES user_profiles(id),
      opened_at TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS menu_categories (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      name_bn TEXT NOT NULL,
      name_en TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      category_id TEXT NOT NULL REFERENCES menu_categories(id),
      name_bn TEXT NOT NULL,
      name_en TEXT NOT NULL,
      description_bn TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      price_paisa INTEGER NOT NULL CHECK (price_paisa >= 0),
      image_url TEXT,
      artwork_key TEXT NOT NULL DEFAULT 'biryani',
      is_available INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id),
      session_id TEXT NOT NULL REFERENCES table_sessions(id),
      order_number INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'preparing', 'ready', 'picked_up', 'cancelled')),
      created_by_user_id TEXT NOT NULL REFERENCES user_profiles(id),
      picked_up_by_user_id TEXT REFERENCES user_profiles(id),
      picked_up_at TEXT,
      bill_id TEXT,
      has_kitchen_modification INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (restaurant_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      menu_item_id TEXT NOT NULL REFERENCES menu_items(id),
      item_name_bn TEXT NOT NULL,
      item_name_en TEXT NOT NULL,
      unit_price_paisa INTEGER NOT NULL,
      original_quantity INTEGER NOT NULL,
      current_quantity INTEGER NOT NULL,
      customizations_json TEXT NOT NULL DEFAULT '[]',
      custom_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_status_events (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_user_id TEXT NOT NULL REFERENCES user_profiles(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_item_adjustments (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      order_item_id TEXT NOT NULL REFERENCES order_items(id),
      previous_qty INTEGER NOT NULL,
      new_qty INTEGER NOT NULL,
      reason TEXT NOT NULL,
      was_already_served INTEGER NOT NULL DEFAULT 0,
      adjusted_by_user_id TEXT NOT NULL REFERENCES user_profiles(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bills (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      table_id TEXT NOT NULL REFERENCES restaurant_tables(id),
      session_id TEXT NOT NULL REFERENCES table_sessions(id),
      bill_number INTEGER NOT NULL,
      original_total_paisa INTEGER NOT NULL,
      discount_paisa INTEGER NOT NULL DEFAULT 0,
      final_total_paisa INTEGER NOT NULL,
      paid_amount_paisa INTEGER NOT NULL DEFAULT 0,
      due_amount_paisa INTEGER NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
      due_note TEXT NOT NULL DEFAULT '',
      created_by_user_id TEXT NOT NULL REFERENCES user_profiles(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bill_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      bill_id TEXT NOT NULL REFERENCES bills(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      order_item_id TEXT NOT NULL REFERENCES order_items(id),
      item_name_bn TEXT NOT NULL,
      item_name_en TEXT NOT NULL,
      unit_price_paisa INTEGER NOT NULL,
      original_quantity INTEGER NOT NULL,
      billed_quantity INTEGER NOT NULL,
      line_total_paisa INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      bill_id TEXT REFERENCES bills(id),
      direct_sale_id TEXT,
      amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
      method TEXT NOT NULL CHECK (method IN ('cash', 'bkash', 'nagad', 'card', 'other')),
      collected_by_user_id TEXT NOT NULL REFERENCES user_profiles(id),
      note TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT NOT NULL,
      collected_at TEXT NOT NULL,
      UNIQUE (restaurant_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS due_records (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      bill_id TEXT REFERENCES bills(id),
      direct_sale_id TEXT,
      customer_label TEXT NOT NULL DEFAULT '',
      due_amount_paisa INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled')),
      recorded_by_user_id TEXT NOT NULL REFERENCES user_profiles(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS direct_sales (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      sale_number INTEGER NOT NULL,
      items_json TEXT NOT NULL DEFAULT '[]',
      total_paisa INTEGER NOT NULL,
      paid_amount_paisa INTEGER NOT NULL,
      due_amount_paisa INTEGER NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bkash', 'nagad', 'card', 'other')),
      due_reason TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_by_user_id TEXT NOT NULL REFERENCES user_profiles(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      order_id TEXT REFERENCES orders(id),
      type TEXT NOT NULL,
      title_bn TEXT NOT NULL,
      title_en TEXT NOT NULL,
      target_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT REFERENCES restaurants(id),
      actor_user_id TEXT REFERENCES user_profiles(id),
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_memberships_user ON restaurant_memberships(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_memberships_rest ON restaurant_memberships(restaurant_id, role, status);
    CREATE INDEX IF NOT EXISTS idx_orders_rest_status ON orders(restaurant_id, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_bills_rest_created ON bills(restaurant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_payments_rest_collector ON payments(restaurant_id, collected_by_user_id, collected_at);
    CREATE INDEX IF NOT EXISTS idx_menu_items_rest ON menu_items(restaurant_id, is_archived, sort_order);
  `);

  const insertTemplate = db.prepare(`
    INSERT OR IGNORE INTO menu_templates (slug, name_en, name_bn, description_en, description_bn, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const templates = [
    [
      'classic',
      'Classic Restaurant',
      'ক্লাসিক রেস্তোরাঁ',
      'Elegant editorial layout with serif course headers and dotted price leaders.',
      'ঐতিহ্যবাহী ও মার্জিত রেস্তোরাঁ মেনু ডিজাইন',
      1,
    ],
    [
      'modern_cards',
      'Modern Cards',
      'মডার্ন কার্ডস',
      'Appetizing dish photography cards with clear categories and pricing.',
      'ছবিসহ আধুনিক ও আকর্ষণীয় কার্ড ডিজাইন',
      2,
    ],
    [
      'minimal',
      'Minimal Menu',
      'মিনিমাল মেনু',
      'Ultra-fast, clean typographic list built for quick mobile scanning.',
      'খুব দ্রুত লোড হওয়া সাধারণ ও পরিষ্কার তালিকা',
      3,
    ],
    [
      'premium_dark',
      'Premium Dark',
      'প্রিমিয়াম ডার্ক',
      'Luxurious obsidian and warm champagne-gold fine dining presentation.',
      'বিলাসবহুল ডার্ক ও গোল্ডেন ফাইন-ডাইনিং মেনু',
      4,
    ],
    [
      'bengali_heritage',
      'Bengali Heritage',
      'বাঙালি ঐতিহ্য',
      'Warm Bangladeshi terracotta and Jamdani-inspired motif with modern clarity.',
      'জামদানি ও দেশীয় আবহে আধুনিক বাংলা মেনু',
      5,
    ],
  ] as const;

  for (const t of templates) {
    insertTemplate.run(t[0], t[1], t[2], t[3], t[4], t[5]);
  }

  // Sync environment-configured Platform Admin if provided via server-side env vars
  const envPhone = process.env.PLATFORM_ADMIN_PHONE?.trim();
  const envPassword = process.env.PLATFORM_ADMIN_PASSWORD?.trim();
  if (envPhone && envPassword) {
    try {
      const normPhone = normalizeBdPhone(envPhone);
      const existing = db.prepare('SELECT id FROM user_profiles WHERE phone = ?').get(normPhone) as
        | {id: string}
        | undefined;
      const now = nowIso();
      if (existing) {
        db.prepare(
          'UPDATE user_profiles SET password_hash = ?, is_platform_admin = 1, is_active = 1, updated_at = ? WHERE id = ?'
        ).run(hashPassword(envPassword), now, existing.id);
      } else {
        db.prepare(
          `INSERT INTO user_profiles (id, phone, full_name, password_hash, is_platform_admin, is_active, session_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, 1, 1, ?, ?)`
        ).run(newId(), normPhone, 'Platform Admin', hashPassword(envPassword), now, now);
      }
    } catch (err) {
      console.error('Failed to sync PLATFORM_ADMIN_PHONE from environment:', err);
    }
  }
}

export function writeAuditLog(params: {
  restaurantId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}): void {
  db.prepare(
    `INSERT INTO audit_logs (id, restaurant_id, actor_user_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    params.restaurantId ?? null,
    params.actorUserId ?? null,
    params.action,
    params.entityType,
    params.entityId,
    JSON.stringify(params.metadata ?? {}),
    nowIso()
  );
}

export function seedDemoRestaurantWithPassword(sharedPasswordHash: string, adminUserId: string): void {
  const existing = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get('dhaka-spice-kitchen') as
    | {id: string}
    | undefined;
  if (existing) return;

  const now = nowIso();
  const restaurantId = newId();

  db.prepare(
    `INSERT INTO restaurants (id, slug, name, contact_phone, address, monthly_fee_paisa, active_template_slug, timezone, status, qr_style_version, created_at, updated_at)
     VALUES (?, 'dhaka-spice-kitchen', 'ঢাকা স্পাইস কিচেন / Dhaka Spice Kitchen', '+8801711000001', 'House 14, Road 11, Dhanmondi, Dhaka 1209', 150000, 'bengali_heritage', 'Asia/Dhaka', 'active', 1, ?, ?)`
  ).run(restaurantId, now, now);

  db.prepare(
    `INSERT INTO subscription_records (id, restaurant_id, period_month, amount_paisa, status, note, recorded_by_user_id, created_at)
     VALUES (?, ?, ?, 150000, 'paid', 'Initial monthly subscription (Demo)', ?, ?)`
  ).run(newId(), restaurantId, now.slice(0, 7), adminUserId, now);

  const staffSpecs = [
    {
      phone: '+8801711000001',
      name: 'রহিম উদ্দিন (Rahim Uddin)',
      role: 'owner',
      addr: 'ধানমন্ডি, ঢাকা',
    },
    {
      phone: '+8801711000002',
      name: 'হাসান মিয়া (Hasan Mia)',
      role: 'waiter',
      addr: 'মোহাম্মদপুর, ঢাকা',
    },
    {
      phone: '+8801711000003',
      name: 'সুমন আলী (Sumon Ali)',
      role: 'waiter',
      addr: 'ফার্মগেট, ঢাকা',
    },
    {
      phone: '+8801711000004',
      name: 'শেফ করিম (Chef Karim)',
      role: 'chef',
      addr: 'কলাবাগান, ঢাকা',
    },
  ] as const;

  const userIdsByRole: Record<string, string[]> = {owner: [], waiter: [], chef: []};

  for (const s of staffSpecs) {
    let userRow = db.prepare('SELECT id FROM user_profiles WHERE phone = ?').get(s.phone) as
      | {id: string}
      | undefined;
    if (!userRow) {
      const uid = newId();
      db.prepare(
        `INSERT INTO user_profiles (id, phone, full_name, password_hash, is_platform_admin, is_active, session_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, 1, 1, ?, ?)`
      ).run(uid, s.phone, s.name, sharedPasswordHash, now, now);
      userRow = {id: uid};
    }
    db.prepare(
      `INSERT INTO restaurant_memberships (id, restaurant_id, user_id, role, short_address, avatar_url, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, 'active', ?, ?)`
    ).run(newId(), restaurantId, userRow.id, s.role, s.addr, now, now);
    userIdsByRole[s.role].push(userRow.id);
  }

  // Create 8 dining tables
  const tableIds: string[] = [];
  for (let i = 1; i <= 8; i++) {
    const tid = newId();
    const num = String(i).padStart(2, '0');
    const cap = i <= 4 ? 4 : i <= 6 ? 6 : 2;
    db.prepare(
      `INSERT INTO restaurant_tables (id, restaurant_id, table_number, display_name, capacity, is_active, current_session_id, created_at)
       VALUES (?, ?, ?, ?, ?, 1, NULL, ?)`
    ).run(tid, restaurantId, num, `টেবিল ${num} / Table ${num}`, cap, now);
    tableIds.push(tid);
  }

  // Categories
  const categories = [
    {id: newId(), bn: 'বিরিয়ানি ও পোলাও', en: 'Biryani & Rice', sort: 1},
    {id: newId(), bn: 'কাবাব ও তন্দুরি', en: 'Kebab & Grill', sort: 2},
    {id: newId(), bn: 'দেশি কারি ও ভর্তা', en: 'Deshi Curry & Classics', sort: 3},
    {id: newId(), bn: 'স্ন্যাকস ও মোমো', en: 'Snacks & Momo', sort: 4},
    {id: newId(), bn: 'পানীয় ও মিষ্টি', en: 'Drinks & Desserts', sort: 5},
  ];

  for (const c of categories) {
    db.prepare(
      `INSERT INTO menu_categories (id, restaurant_id, name_bn, name_en, sort_order, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(c.id, restaurantId, c.bn, c.en, c.sort, now);
  }

  const items = [
    {
      cat: 0,
      bn: 'শাহী মাটন কাচ্চি বিরিয়ানি',
      en: 'Shahi Mutton Kacchi Biryani',
      descBn: 'বাসমতি চাল, নরম খাসির মাংস, আলু বোখারা ও জাফরানের সুবাসে দমে রান্না',
      descEn: 'Slow-cooked basmati rice layered with tender spiced mutton and potato.',
      taka: 380,
      art: 'biryani',
    },
    {
      cat: 0,
      bn: 'মোরগ পোলাও',
      en: 'Old Dhaka Morog Polao',
      descBn: 'চিনিগুঁড়া চালের পোলাও, দেশি রোস্ট মুরগি ও সিদ্ধ ডিম',
      descEn: 'Fragrant chinigura pilaf served with Quarter roast chicken and egg.',
      taka: 260,
      art: 'biryani',
    },
    {
      cat: 0,
      bn: 'পুরান ঢাকার বিফ তেহারি',
      en: 'Puran Dhaka Beef Tehari',
      descBn: 'সরিষার তেলে রান্না ঐতিহ্যবাহী গরুর মাংসের তেহারি',
      descEn: 'Mustard-oil infused aromatic rice with bite-sized spiced beef chunks.',
      taka: 220,
      art: 'biryani',
    },
    {
      cat: 1,
      bn: 'চিকেন টিক্কা কাবাব',
      en: 'Charcoal Chicken Tikka',
      descBn: 'দই ও মশলায় মেরিনেট করে কয়লার আগুনে ঝলসানো মুরগি ও নান',
      descEn: 'Yogurt-marinated boneless chicken grilled over glowing charcoal.',
      taka: 240,
      art: 'kebab',
    },
    {
      cat: 1,
      bn: 'বিফ শিক কাবাব',
      en: 'Beef Seekh Kebab',
      descBn: 'গরম মশলা ও ধনেপাতা মেশানো সুস্বাদু গরুর কিমার কাবাব',
      descEn: 'Minced beef skewer seasoned with roasted cumin, chili, and herbs.',
      taka: 210,
      art: 'kebab',
    },
    {
      cat: 2,
      bn: 'চট্টগ্রামের মেজবানি কালা ভুনা',
      en: 'Chittagong Beef Kala Bhuna',
      descBn: 'বিশেষ মশলায় ধীর আঁচে কষানো ঐতিহ্যবাহী গরুর কালা ভুনা',
      descEn: 'Iconic dark slow-braised beef rich with caramelized onions and whole spices.',
      taka: 340,
      art: 'curry',
    },
    {
      cat: 2,
      bn: 'সরিষা ইলিশ',
      en: 'Padma Shorshe Ilish',
      descBn: 'কাঁচা মরিচ ও সরিষা বাটায় পদ্মার তাজা ইলিশ মাছ',
      descEn: 'Hilsa steak simmered in pungent yellow and black mustard gravy.',
      taka: 450,
      art: 'curry',
    },
    {
      cat: 3,
      bn: 'স্টিমড চিকেন মোমো (৬ পিস)',
      en: 'Steamed Chicken Momo (6 pcs)',
      descBn: 'ঝাল স্যুপ ও চিলি গার্লিক সসসহ গরম চিকেন মোমো',
      descEn: 'Hand-pleated chicken dumplings served with house chili oil dip.',
      taka: 160,
      art: 'momo',
    },
    {
      cat: 3,
      bn: 'ক্রিস্পি চিকেন বার্গার',
      en: 'Crispy Masala Chicken Burger',
      descBn: 'মচমচে চিকেন প্যাটি, কোলস্লো এবং হাউস স্পাইসি সস',
      descEn: 'Crunchy spiced chicken fillet topped with slaw on toasted brioche.',
      taka: 190,
      art: 'burger',
    },
    {
      cat: 4,
      bn: 'শাহী বোরহানি',
      en: 'Shahi Mint Borhani',
      descBn: 'টক দই, পুদিনা ও বিট লবণের ঐতিহ্যবাহী পানীয়',
      descEn: 'Spiced yogurt digestive blended with fresh mint, coriander, and black salt.',
      taka: 70,
      art: 'drink',
    },
    {
      cat: 4,
      bn: 'মালাই চা',
      en: 'Dhaka Malai Chai',
      descBn: 'ঘন দুধের সর ও এলাচ দেওয়া কড়া লিকারের চা',
      descEn: 'Slow-simmered Assam milk tea topped with rich clotted cream.',
      taka: 50,
      art: 'tea',
    },
    {
      cat: 4,
      bn: 'শাহী জাফরানি ফিরনি',
      en: 'Saffron Shahi Firni',
      descBn: 'মাটির পাত্রে পরিবেশিত পেস্তা ও জাফরান ফিরনি',
      descEn: 'Chilled ground-rice pudding garnished with pistachios and saffron strands.',
      taka: 90,
      art: 'dessert',
    },
    {
      cat: 4,
      bn: 'মিনারেল ওয়াটার (৫০০ মি.লি.)',
      en: 'Mineral Water Bottle (500ml)',
      descBn: 'ঠান্ডা বা স্বাভাবিক তাপমাত্রার বোতলজাত পানি',
      descEn: 'Chilled or room-temperature sealed drinking water.',
      taka: 20,
      art: 'water',
    },
  ];

  const itemIds: Array<{id: string; bn: string; en: string; paisa: number}> = [];
  items.forEach((it, idx) => {
    const id = newId();
    const paisa = it.taka * 100;
    db.prepare(
      `INSERT INTO menu_items (id, restaurant_id, category_id, name_bn, name_en, description_bn, description_en, price_paisa, image_url, artwork_key, is_available, is_archived, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 1, 0, ?, ?, ?)`
    ).run(id, restaurantId, categories[it.cat].id, it.bn, it.en, it.descBn, it.descEn, paisa, it.art, idx + 1, now, now);
    itemIds.push({id, bn: it.bn, en: it.en, paisa});
  });

  const waiter1 = userIdsByRole.waiter[0];
  const waiter2 = userIdsByRole.waiter[1];
  const chef1 = userIdsByRole.chef[0];

  // Seed 1 historical paid session on Table 01 so today's reports have real DB rows immediately
  const closedSessionId = newId();
  db.prepare(
    `INSERT INTO table_sessions (id, restaurant_id, table_id, status, opened_by_user_id, closed_by_user_id, opened_at, closed_at)
     VALUES (?, ?, ?, 'closed', ?, ?, ?, ?)`
  ).run(closedSessionId, restaurantId, tableIds[0], waiter1, waiter1, now, now);

  const order101 = newId();
  const bill1001 = newId();
  db.prepare(
    `INSERT INTO orders (id, restaurant_id, table_id, session_id, order_number, status, created_by_user_id, picked_up_by_user_id, picked_up_at, bill_id, has_kitchen_modification, notes, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, 101, 'picked_up', ?, ?, ?, ?, 0, '', 'demo-ord-101', ?, ?)`
  ).run(order101, restaurantId, tableIds[0], closedSessionId, waiter1, waiter2, now, bill1001, now, now);

  const oi101a = newId();
  const oi101b = newId();
  const kacchi = itemIds[0];
  const borhani = itemIds[9];
  db.prepare(
    `INSERT INTO order_items (id, restaurant_id, order_id, menu_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, current_quantity, customizations_json, custom_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 2, 2, '["ঝাল বেশি / Extra spicy"]', '', ?)`
  ).run(oi101a, restaurantId, order101, kacchi.id, kacchi.bn, kacchi.en, kacchi.paisa, now);
  db.prepare(
    `INSERT INTO order_items (id, restaurant_id, order_id, menu_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, current_quantity, customizations_json, custom_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 2, 2, '[]', '', ?)`
  ).run(oi101b, restaurantId, order101, borhani.id, borhani.bn, borhani.en, borhani.paisa, now);

  const total1001 = kacchi.paisa * 2 + borhani.paisa * 2; // 900 BDT
  db.prepare(
    `INSERT INTO bills (id, restaurant_id, table_id, session_id, bill_number, original_total_paisa, discount_paisa, final_total_paisa, paid_amount_paisa, due_amount_paisa, payment_status, due_note, created_by_user_id, created_at)
     VALUES (?, ?, ?, ?, 1001, ?, 0, ?, ?, 0, 'paid', '', ?, ?)`
  ).run(bill1001, restaurantId, tableIds[0], closedSessionId, total1001, total1001, total1001, waiter2, now);

  db.prepare(
    `INSERT INTO bill_items (id, restaurant_id, bill_id, order_id, order_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, billed_quantity, line_total_paisa)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2, 2, ?)`
  ).run(newId(), restaurantId, bill1001, order101, oi101a, kacchi.bn, kacchi.en, kacchi.paisa, kacchi.paisa * 2);
  db.prepare(
    `INSERT INTO bill_items (id, restaurant_id, bill_id, order_id, order_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, billed_quantity, line_total_paisa)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2, 2, ?)`
  ).run(newId(), restaurantId, bill1001, order101, oi101b, borhani.bn, borhani.en, borhani.paisa, borhani.paisa * 2);

  db.prepare(
    `INSERT INTO payments (id, restaurant_id, bill_id, direct_sale_id, amount_paisa, method, collected_by_user_id, note, idempotency_key, collected_at)
     VALUES (?, ?, ?, NULL, ?, 'bkash', ?, 'bKash Counter Payment', 'demo-pay-1001', ?)`
  ).run(newId(), restaurantId, bill1001, total1001, waiter2, now);

  // Seed Table 02 as Occupied with a NEW kitchen order (#102) waiting for Chef
  const sessionT2 = newId();
  db.prepare(
    `INSERT INTO table_sessions (id, restaurant_id, table_id, status, opened_by_user_id, closed_by_user_id, opened_at, closed_at)
     VALUES (?, ?, ?, 'open', ?, NULL, ?, NULL)`
  ).run(sessionT2, restaurantId, tableIds[1], waiter1, now);
  db.prepare('UPDATE restaurant_tables SET current_session_id = ? WHERE id = ?').run(sessionT2, tableIds[1]);

  const order102 = newId();
  db.prepare(
    `INSERT INTO orders (id, restaurant_id, table_id, session_id, order_number, status, created_by_user_id, picked_up_by_user_id, picked_up_at, bill_id, has_kitchen_modification, notes, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, 102, 'new', ?, NULL, NULL, NULL, 0, '', 'demo-ord-102', ?, ?)`
  ).run(order102, restaurantId, tableIds[1], sessionT2, waiter1, now, now);

  const tehari = itemIds[2];
  const water = itemIds[12];
  db.prepare(
    `INSERT INTO order_items (id, restaurant_id, order_id, menu_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, current_quantity, customizations_json, custom_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 2, 2, '["পেঁয়াজ ছাড়া / No onion"]', '', ?)`
  ).run(newId(), restaurantId, order102, tehari.id, tehari.bn, tehari.en, tehari.paisa, now);
  db.prepare(
    `INSERT INTO order_items (id, restaurant_id, order_id, menu_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, current_quantity, customizations_json, custom_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 2, 2, '[]', '', ?)`
  ).run(newId(), restaurantId, order102, water.id, water.bn, water.en, water.paisa, now);

  // Seed Table 04 as Occupied with a READY order (#103) waiting for any Waiter to pick up
  const sessionT4 = newId();
  db.prepare(
    `INSERT INTO table_sessions (id, restaurant_id, table_id, status, opened_by_user_id, closed_by_user_id, opened_at, closed_at)
     VALUES (?, ?, ?, 'open', ?, NULL, ?, NULL)`
  ).run(sessionT4, restaurantId, tableIds[3], waiter2, now);
  db.prepare('UPDATE restaurant_tables SET current_session_id = ? WHERE id = ?').run(sessionT4, tableIds[3]);

  const order103 = newId();
  db.prepare(
    `INSERT INTO orders (id, restaurant_id, table_id, session_id, order_number, status, created_by_user_id, picked_up_by_user_id, picked_up_at, bill_id, has_kitchen_modification, notes, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, 103, 'ready', ?, NULL, NULL, NULL, 0, '', 'demo-ord-103', ?, ?)`
  ).run(order103, restaurantId, tableIds[3], sessionT4, waiter2, now, now);

  const momo = itemIds[7];
  const chai = itemIds[10];
  db.prepare(
    `INSERT INTO order_items (id, restaurant_id, order_id, menu_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, current_quantity, customizations_json, custom_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, '["ঝাল বেশি / Extra spicy"]', '', ?)`
  ).run(newId(), restaurantId, order103, momo.id, momo.bn, momo.en, momo.paisa, now);
  db.prepare(
    `INSERT INTO order_items (id, restaurant_id, order_id, menu_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, current_quantity, customizations_json, custom_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 2, 2, '[]', '', ?)`
  ).run(newId(), restaurantId, order103, chai.id, chai.bn, chai.en, chai.paisa, now);

  db.prepare(
    `INSERT INTO order_status_events (id, restaurant_id, order_id, from_status, to_status, actor_user_id, created_at)
     VALUES (?, ?, ?, 'preparing', 'ready', ?, ?)`
  ).run(newId(), restaurantId, order103, chef1, now);

  db.prepare(
    `INSERT INTO notifications (id, restaurant_id, order_id, type, title_bn, title_en, target_role, created_at)
     VALUES (?, ?, ?, 'order_ready', 'অর্ডার #103 (টেবিল 04) তৈরি হয়েছে!', 'Order #103 (Table 04) is Ready for Pickup!', 'waiter', ?)`
  ).run(newId(), restaurantId, order103, now);

  db.prepare(
    `INSERT OR REPLACE INTO system_settings (key, value_json, updated_at)
     VALUES ('demo_seeded', ?, ?)`
  ).run(
    JSON.stringify({
      demoMenuSlug: 'dhaka-spice-kitchen',
      accounts: [
        {labelBn: 'রেস্তোরাঁ মালিক', labelEn: 'Restaurant Owner', phone: '+8801711000001', role: 'Owner'},
        {labelBn: 'ওয়েটার ১ (হাসান)', labelEn: 'Waiter 1 (Hasan)', phone: '+8801711000002', role: 'Waiter'},
        {labelBn: 'ওয়েটার ২ (সুমন)', labelEn: 'Waiter 2 (Sumon)', phone: '+8801711000003', role: 'Waiter'},
        {labelBn: 'শেফ (করিম)', labelEn: 'Chef (Karim)', phone: '+8801711000004', role: 'Chef'},
      ],
    }),
    now
  );

  writeAuditLog({
    restaurantId,
    actorUserId: adminUserId,
    action: 'demo_restaurant_provisioned',
    entityType: 'restaurant',
    entityId: restaurantId,
    metadata: {slug: 'dhaka-spice-kitchen'},
  });
}
