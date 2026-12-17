import express, {type NextFunction, type Request, type Response} from 'express';
import type {
  BillRecord,
  DirectSaleItem,
  DirectSaleRecord,
  EmployeeRecord,
  FinancialReportResponse,
  MenuCategory,
  MenuItem,
  MenuTemplateInfo,
  MenuTemplateSlug,
  NotificationRecord,
  OrderItemAdjustmentRecord,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RestaurantRecord,
  RestaurantStatus,
  RestaurantTable,
  StaffRole,
  UserProfile,
  WorkspaceMembership,
} from '../types.ts';
import {
  clearSessionCookie,
  extractRequestToken,
  hashPassword,
  normalizeBdPhone,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './auth.ts';
import {
  db,
  dhakaDateString,
  newId,
  nowIso,
  runTransaction,
  seedDemoRestaurantWithPassword,
  writeAuditLog,
} from './db.ts';
import {broadcastToRestaurant} from './realtime.ts';

interface AuthedRequest extends Request {
  authUser?: UserProfile & {sessionVersion: number};
}

function slugifyRestaurantName(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = ascii.length >= 3 ? ascii.slice(0, 40) : 'restaurant';
  let candidate = base;
  let counter = 2;
  while (db.prepare('SELECT 1 FROM restaurants WHERE slug = ?').get(candidate)) {
    candidate = `${base}-${counter++}`;
  }
  return candidate;
}

function sanitizeImageUrl(raw: unknown): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    if (trimmed.length > 2_000_000) {
      throw new Error('ছবির সাইজ অনেক বড় (সর্বোচ্চ ১.৫ মেগাবাইট) / Image exceeds 1.5MB limit');
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // fall through
  }
  throw new Error('অবৈধ ছবির ফরম্যাট / Invalid image format');
}

function getUserMemberships(userId: string): WorkspaceMembership[] {
  const rows = db
    .prepare(
      `SELECT m.id AS membership_id, m.restaurant_id, r.name AS restaurant_name, r.slug AS restaurant_slug,
              r.status AS restaurant_status, m.role, m.short_address, m.avatar_url, m.status
       FROM restaurant_memberships m
       JOIN restaurants r ON r.id = m.restaurant_id
       WHERE m.user_id = ? AND m.status = 'active' AND r.status = 'active'
       ORDER BY r.created_at ASC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    membershipId: String(row.membership_id),
    restaurantId: String(row.restaurant_id),
    restaurantName: String(row.restaurant_name),
    restaurantSlug: String(row.restaurant_slug),
    restaurantStatus: String(row.restaurant_status) as RestaurantStatus,
    role: String(row.role) as StaffRole,
    shortAddress: String(row.short_address ?? ''),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    status: String(row.status) as 'active' | 'inactive',
  }));
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const {token, source} = extractRequestToken(req);
  if (!token) {
    res.status(401).json({error: 'অনুগ্রহ করে লগইন করুন / Please sign in'});
    return;
  }

  if (
    source === 'cookie' &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
    req.headers['x-requested-with'] !== 'RasoiOS'
  ) {
    res.status(403).json({error: 'নিরাপত্তা যাচাই ব্যর্থ হয়েছে / Invalid request header'});
    return;
  }

  const verified = verifySessionToken(token);
  if (!verified) {
    clearSessionCookie(res);
    res.status(401).json({error: 'সেশন শেষ হয়েছে, আবার লগইন করুন / Session expired, please log in again'});
    return;
  }

  const row = db
    .prepare(
      'SELECT id, phone, full_name, is_platform_admin, is_active, session_version FROM user_profiles WHERE id = ?'
    )
    .get(verified.uid) as
    | {
        id: string;
        phone: string;
        full_name: string;
        is_platform_admin: number;
        is_active: number;
        session_version: number;
      }
    | undefined;

  if (!row || !row.is_active || row.session_version !== verified.ver) {
    clearSessionCookie(res);
    res.status(401).json({error: 'অ্যাকাউন্ট নিষ্ক্রিয় বা সেশন পরিবর্তন হয়েছে / Account inactive or session revoked'});
    return;
  }

  req.authUser = {
    id: row.id,
    phone: row.phone,
    fullName: row.full_name,
    isPlatformAdmin: Boolean(row.is_platform_admin),
    isActive: Boolean(row.is_active),
    sessionVersion: row.session_version,
  };
  next();
}

function requirePlatformAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser?.isPlatformAdmin) {
    res.status(403).json({error: 'শুধুমাত্র প্ল্যাটফর্ম অ্যাডমিনের অনুমতি রয়েছে / Platform Admin access required'});
    return;
  }
  next();
}

function verifyTenantRole(
  req: AuthedRequest,
  res: Response,
  restaurantId: string,
  allowedRoles: StaffRole[]
): {role: StaffRole} | null {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({error: 'Unauthorized'});
    return null;
  }

  const rest = db.prepare('SELECT id, status FROM restaurants WHERE id = ?').get(restaurantId) as
    | {id: string; status: string}
    | undefined;

  if (!rest) {
    res.status(404).json({error: 'রেস্তোরাঁ পাওয়া যায়নি / Restaurant not found'});
    return null;
  }
  if (rest.status !== 'active') {
    res.status(403).json({error: 'এই রেস্তোরাঁর অ্যাকাউন্ট বর্তমানে নিষ্ক্রিয় / This restaurant account is currently inactive'});
    return null;
  }

  const mem = db
    .prepare(
      `SELECT role FROM restaurant_memberships
       WHERE restaurant_id = ? AND user_id = ? AND status = 'active'`
    )
    .get(restaurantId, user.id) as {role: StaffRole} | undefined;

  if (!mem || !allowedRoles.includes(mem.role)) {
    res.status(403).json({error: 'এই কাজের অনুমতি আপনার নেই / You do not have permission for this action'});
    return null;
  }
  return {role: mem.role};
}

function hydrateOrders(restaurantId: string, whereSql: string, params: Array<string | number>): OrderRecord[] {
  const orderRows = db
    .prepare(
      `SELECT o.*, t.table_number, t.display_name AS table_name,
              u1.full_name AS created_by_name,
              u2.full_name AS picked_up_by_name
       FROM orders o
       JOIN restaurant_tables t ON t.id = o.table_id
       JOIN user_profiles u1 ON u1.id = o.created_by_user_id
       LEFT JOIN user_profiles u2 ON u2.id = o.picked_up_by_user_id
       WHERE o.restaurant_id = ? ${whereSql}
       ORDER BY o.created_at DESC`
    )
    .all(restaurantId, ...params) as Array<Record<string, unknown>>;

  if (orderRows.length === 0) return [];

  const itemStmt = db.prepare(
    `SELECT * FROM order_items WHERE order_id = ? ORDER BY created_at ASC`
  );
  const adjStmt = db.prepare(
    `SELECT a.*, oi.item_name_bn, oi.item_name_en, u.full_name AS adjusted_by_name
     FROM order_item_adjustments a
     JOIN order_items oi ON oi.id = a.order_item_id
     JOIN user_profiles u ON u.id = a.adjusted_by_user_id
     WHERE a.order_id = ?
     ORDER BY a.created_at DESC`
  );

  return orderRows.map((row) => {
    const orderId = String(row.id);
    const items = (itemStmt.all(orderId) as Array<Record<string, unknown>>).map(
      (it): OrderItemRecord => ({
        id: String(it.id),
        orderId,
        menuItemId: String(it.menu_item_id),
        itemNameBn: String(it.item_name_bn),
        itemNameEn: String(it.item_name_en),
        unitPricePaisa: Number(it.unit_price_paisa),
        originalQuantity: Number(it.original_quantity),
        currentQuantity: Number(it.current_quantity),
        customizations: JSON.parse(String(it.customizations_json || '[]')) as string[],
        customNote: String(it.custom_note ?? ''),
      })
    );

    const adjustments = (adjStmt.all(orderId) as Array<Record<string, unknown>>).map(
      (adj): OrderItemAdjustmentRecord => ({
        id: String(adj.id),
        orderId,
        orderItemId: String(adj.order_item_id),
        itemNameBn: String(adj.item_name_bn),
        itemNameEn: String(adj.item_name_en),
        previousQty: Number(adj.previous_qty),
        newQty: Number(adj.new_qty),
        reason: String(adj.reason),
        wasAlreadyServed: Boolean(adj.was_already_served),
        adjustedByName: String(adj.adjusted_by_name),
        createdAt: String(adj.created_at),
      })
    );

    return {
      id: orderId,
      restaurantId: String(row.restaurant_id),
      tableId: String(row.table_id),
      tableNumber: String(row.table_number),
      tableName: String(row.table_name),
      sessionId: String(row.session_id),
      orderNumber: Number(row.order_number),
      status: String(row.status) as OrderStatus,
      createdByUserId: String(row.created_by_user_id),
      createdByName: String(row.created_by_name),
      pickedUpByUserId: row.picked_up_by_user_id ? String(row.picked_up_by_user_id) : null,
      pickedUpByName: row.picked_up_by_name ? String(row.picked_up_by_name) : null,
      pickedUpAt: row.picked_up_at ? String(row.picked_up_at) : null,
      billId: row.bill_id ? String(row.bill_id) : null,
      hasKitchenModification: Boolean(row.has_kitchen_modification),
      notes: String(row.notes ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      items,
      adjustments,
    };
  });
}

function hydrateBills(restaurantId: string, limit = 100): BillRecord[] {
  const billRows = db
    .prepare(
      `SELECT b.*, t.table_number, t.display_name AS table_name, u.full_name AS created_by_name
       FROM bills b
       JOIN restaurant_tables t ON t.id = b.table_id
       JOIN user_profiles u ON u.id = b.created_by_user_id
       WHERE b.restaurant_id = ?
       ORDER BY b.created_at DESC
       LIMIT ?`
    )
    .all(restaurantId, limit) as Array<Record<string, unknown>>;

  const billItemsStmt = db.prepare(
    `SELECT bi.*, o.order_number
     FROM bill_items bi
     JOIN orders o ON o.id = bi.order_id
     WHERE bi.bill_id = ?`
  );

  const billOrdersStmt = db.prepare(
    `SELECT o.id, o.order_number, u1.full_name AS creator_name, u2.full_name AS pickup_name
     FROM orders o
     JOIN user_profiles u1 ON u1.id = o.created_by_user_id
     LEFT JOIN user_profiles u2 ON u2.id = o.picked_up_by_user_id
     WHERE o.bill_id = ?
     ORDER BY o.order_number ASC`
  );

  const paymentsStmt = db.prepare(
    `SELECT p.*, u.full_name AS collected_by_name
     FROM payments p
     JOIN user_profiles u ON u.id = p.collected_by_user_id
     WHERE p.bill_id = ?
     ORDER BY p.collected_at ASC`
  );

  const adjStmt = db.prepare(
    `SELECT a.*, oi.item_name_bn, oi.item_name_en, u.full_name AS adjusted_by_name
     FROM order_item_adjustments a
     JOIN order_items oi ON oi.id = a.order_item_id
     JOIN orders o ON o.id = a.order_id
     JOIN user_profiles u ON u.id = a.adjusted_by_user_id
     WHERE o.bill_id = ?
     ORDER BY a.created_at ASC`
  );

  return billRows.map((b) => {
    const billId = String(b.id);
    const linkedOrders = billOrdersStmt.all(billId) as Array<Record<string, unknown>>;
    const orderNumbers = linkedOrders.map((o) => Number(o.order_number));
    const originalWaiters = Array.from(new Set(linkedOrders.map((o) => String(o.creator_name))));
    const pickupWaiters = Array.from(
      new Set(linkedOrders.filter((o) => o.pickup_name).map((o) => String(o.pickup_name)))
    );

    const items = (billItemsStmt.all(billId) as Array<Record<string, unknown>>).map((it) => ({
      id: String(it.id),
      orderId: String(it.order_id),
      orderNumber: Number(it.order_number),
      orderItemId: String(it.order_item_id),
      itemNameBn: String(it.item_name_bn),
      itemNameEn: String(it.item_name_en),
      unitPricePaisa: Number(it.unit_price_paisa),
      originalQuantity: Number(it.original_quantity),
      billedQuantity: Number(it.billed_quantity),
      lineTotalPaisa: Number(it.line_total_paisa),
    }));

    const payments = (paymentsStmt.all(billId) as Array<Record<string, unknown>>).map((p) => ({
      id: String(p.id),
      billId,
      directSaleId: null,
      amountPaisa: Number(p.amount_paisa),
      method: String(p.method) as PaymentMethod,
      collectedByUserId: String(p.collected_by_user_id),
      collectedByName: String(p.collected_by_name),
      note: String(p.note ?? ''),
      collectedAt: String(p.collected_at),
    }));

    const adjustments = (adjStmt.all(billId) as Array<Record<string, unknown>>).map((adj) => ({
      id: String(adj.id),
      orderId: String(adj.order_id),
      orderItemId: String(adj.order_item_id),
      itemNameBn: String(adj.item_name_bn),
      itemNameEn: String(adj.item_name_en),
      previousQty: Number(adj.previous_qty),
      newQty: Number(adj.new_qty),
      reason: String(adj.reason),
      wasAlreadyServed: Boolean(adj.was_already_served),
      adjustedByName: String(adj.adjusted_by_name),
      createdAt: String(adj.created_at),
    }));

    return {
      id: billId,
      restaurantId: String(b.restaurant_id),
      tableId: String(b.table_id),
      tableNumber: String(b.table_number),
      tableName: String(b.table_name),
      sessionId: String(b.session_id),
      billNumber: Number(b.bill_number),
      originalTotalPaisa: Number(b.original_total_paisa),
      discountPaisa: Number(b.discount_paisa),
      finalTotalPaisa: Number(b.final_total_paisa),
      paidAmountPaisa: Number(b.paid_amount_paisa),
      dueAmountPaisa: Number(b.due_amount_paisa),
      paymentStatus: String(b.payment_status) as PaymentStatus,
      dueNote: String(b.due_note ?? ''),
      createdByUserId: String(b.created_by_user_id),
      createdByName: String(b.created_by_name),
      createdAt: String(b.created_at),
      orderNumbers,
      originalWaiters,
      pickupWaiters,
      items,
      payments,
      adjustments,
    };
  });
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ============================================================================
  // 1. AUTH & ONE-TIME FIRST-RUN SETUP
  // ============================================================================
  router.get('/auth/status', (_req: Request, res: Response) => {
    const adminCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM user_profiles WHERE is_platform_admin = 1')
      .get() as {cnt: number};
    const envAdminConfigured = Boolean(
      process.env.PLATFORM_ADMIN_PHONE?.trim() && process.env.PLATFORM_ADMIN_PASSWORD?.trim()
    );

    const demoRow = db
      .prepare("SELECT value_json FROM system_settings WHERE key = 'demo_seeded'")
      .get() as {value_json: string} | undefined;

    let demoAccounts: Array<{labelBn: string; labelEn: string; phone: string; role: string}> = [];
    let demoMenuSlug: string | null = null;

    if (demoRow) {
      try {
        const parsed = JSON.parse(demoRow.value_json);
        demoAccounts = parsed.accounts ?? [];
        demoMenuSlug = parsed.demoMenuSlug ?? null;
      } catch {
        // ignore parse issues
      }
    }

    const adminRow = db
      .prepare('SELECT phone FROM user_profiles WHERE is_platform_admin = 1 LIMIT 1')
      .get() as {phone: string} | undefined;

    if (demoRow && adminRow) {
      demoAccounts = [
        {
          labelBn: 'প্ল্যাটফর্ম অ্যাডমিন',
          labelEn: 'Platform Admin',
          phone: adminRow.phone,
          role: 'Admin',
        },
        ...demoAccounts,
      ];
    }

    res.json({
      needsBootstrap: adminCount.cnt === 0 && !envAdminConfigured,
      envAdminConfigured,
      demoAccounts,
      demoMenuSlug,
    });
  });

  router.post('/auth/bootstrap', (req: Request, res: Response) => {
    try {
      const envAdminConfigured = Boolean(
        process.env.PLATFORM_ADMIN_PHONE?.trim() && process.env.PLATFORM_ADMIN_PASSWORD?.trim()
      );
      const adminCount = db
        .prepare('SELECT COUNT(*) AS cnt FROM user_profiles WHERE is_platform_admin = 1')
        .get() as {cnt: number};

      if (adminCount.cnt > 0 || envAdminConfigured) {
        res.status(403).json({error: 'প্রাথমিক অ্যাডমিন সেটআপ ইতিমধ্যে সম্পন্ন হয়েছে / Initial setup is already locked'});
        return;
      }

      const phone = normalizeBdPhone(String(req.body.phone ?? ''));
      const fullName = String(req.body.fullName ?? 'Platform Admin').trim() || 'Platform Admin';
      const password = String(req.body.password ?? '');
      const seedDemo = Boolean(req.body.seedDemo);

      if (password.length < 6) {
        res.status(400).json({error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে / Password must be at least 6 characters'});
        return;
      }

      const pwdHash = hashPassword(password);
      const adminId = newId();
      const now = nowIso();

      runTransaction(() => {
        db.prepare(
          `INSERT INTO user_profiles (id, phone, full_name, password_hash, is_platform_admin, is_active, session_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, 1, 1, ?, ?)`
        ).run(adminId, phone, fullName, pwdHash, now, now);

        db.prepare(
          `INSERT OR REPLACE INTO system_settings (key, value_json, updated_at)
           VALUES ('bootstrap_locked', '{"locked":true}', ?)`
        ).run(now);

        writeAuditLog({
          actorUserId: adminId,
          action: 'platform_admin_claimed',
          entityType: 'user_profile',
          entityId: adminId,
          metadata: {phone, seedDemo},
        });

        if (seedDemo) {
          seedDemoRestaurantWithPassword(pwdHash, adminId);
        }
      });

      const token = signSessionToken(adminId, 1);
      setSessionCookie(res, token);

      res.status(201).json({
        token,
        user: {
          id: adminId,
          phone,
          fullName,
          isPlatformAdmin: true,
          isActive: true,
        },
        memberships: getUserMemberships(adminId),
      });
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Setup failed'});
    }
  });

  router.post('/auth/login', (req: Request, res: Response) => {
    try {
      const phone = normalizeBdPhone(String(req.body.phone ?? ''));
      const password = String(req.body.password ?? '');

      if (!password) {
        res.status(400).json({error: 'পাসওয়ার্ড দিন / Enter your password'});
        return;
      }

      const userRow = db
        .prepare(
          'SELECT id, phone, full_name, password_hash, is_platform_admin, is_active, session_version FROM user_profiles WHERE phone = ?'
        )
        .get(phone) as
        | {
            id: string;
            phone: string;
            full_name: string;
            password_hash: string;
            is_platform_admin: number;
            is_active: number;
            session_version: number;
          }
        | undefined;

      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        res.status(401).json({error: 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয় / Invalid phone number or password'});
        return;
      }

      if (!userRow.is_active) {
        res.status(403).json({error: 'আপনার অ্যাকাউন্ট নিষ্ক্রিয় করা হয়েছে / Your account has been deactivated'});
        return;
      }

      const memberships = getUserMemberships(userRow.id);
      if (!userRow.is_platform_admin && memberships.length === 0) {
        res.status(403).json({
          error:
            'আপনার রেস্তোরাঁ বা কর্মী অ্যাকাউন্ট বর্তমানে নিষ্ক্রিয়। মালিক বা অ্যাডমিনের সাথে যোগাযোগ করুন / Your restaurant or staff membership is currently inactive.',
        });
        return;
      }

      const token = signSessionToken(userRow.id, userRow.session_version);
      setSessionCookie(res, token);

      res.json({
        token,
        user: {
          id: userRow.id,
          phone: userRow.phone,
          fullName: userRow.full_name,
          isPlatformAdmin: Boolean(userRow.is_platform_admin),
          isActive: Boolean(userRow.is_active),
        },
        memberships,
      });
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Login failed'});
    }
  });

  router.post('/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ok: true});
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const memberships = getUserMemberships(user.id);
    if (!user.isPlatformAdmin && memberships.length === 0) {
      clearSessionCookie(res);
      res.status(403).json({error: 'Account has no active restaurant access'});
      return;
    }
    const freshToken = signSessionToken(user.id, user.sessionVersion);
    res.json({
      token: freshToken,
      user: {
        id: user.id,
        phone: user.phone,
        fullName: user.fullName,
        isPlatformAdmin: user.isPlatformAdmin,
        isActive: user.isActive,
      },
      memberships,
    });
  });

  router.post('/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const currentPassword = String(req.body.currentPassword ?? '');
    const newPassword = String(req.body.newPassword ?? '');

    if (newPassword.length < 6) {
      res.status(400).json({error: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে / New password must be at least 6 characters'});
      return;
    }

    const row = db
      .prepare('SELECT password_hash, session_version FROM user_profiles WHERE id = ?')
      .get(user.id) as {password_hash: string; session_version: number} | undefined;

    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({error: 'বর্তমান পাসওয়ার্ড সঠিক নয় / Current password is incorrect'});
      return;
    }

    const nextVer = row.session_version + 1;
    db.prepare(
      'UPDATE user_profiles SET password_hash = ?, session_version = ?, updated_at = ? WHERE id = ?'
    ).run(hashPassword(newPassword), nextVer, nowIso(), user.id);

    writeAuditLog({
      actorUserId: user.id,
      action: 'self_password_changed',
      entityType: 'user_profile',
      entityId: user.id,
    });

    const token = signSessionToken(user.id, nextVer);
    setSessionCookie(res, token);
    res.json({ok: true, token});
  });

  // ============================================================================
  // 2. PUBLIC QR CUSTOMER MENU (ZERO AUTH, SANITIZED PUBLIC FIELDS ONLY)
  // ============================================================================
  router.get('/public/menu/:slug', (req: Request, res: Response) => {
    const slug = String(req.params.slug ?? '').trim().toLowerCase();
    const rest = db
      .prepare(
        `SELECT id, name, slug, contact_phone, address, active_template_slug
         FROM restaurants
         WHERE slug = ? AND status = 'active'`
      )
      .get(slug) as
      | {
          id: string;
          name: string;
          slug: string;
          contact_phone: string;
          address: string;
          active_template_slug: MenuTemplateSlug;
        }
      | undefined;

    if (!rest) {
      res.status(404).json({error: 'মেনু পাওয়া যায়নি বা রেস্তোরাঁটি বর্তমানে বন্ধ / Menu not found or restaurant unavailable'});
      return;
    }

    const categories = (
      db
        .prepare(
          `SELECT id, restaurant_id, name_bn, name_en, sort_order, is_active
           FROM menu_categories
           WHERE restaurant_id = ? AND is_active = 1
           ORDER BY sort_order ASC, created_at ASC`
        )
        .all(rest.id) as Array<Record<string, unknown>>
    ).map(
      (c): MenuCategory => ({
        id: String(c.id),
        restaurantId: String(c.restaurant_id),
        nameBn: String(c.name_bn),
        nameEn: String(c.name_en),
        sortOrder: Number(c.sort_order),
        isActive: true,
      })
    );

    const items = (
      db
        .prepare(
          `SELECT id, restaurant_id, category_id, name_bn, name_en, description_bn, description_en,
                  price_paisa, image_url, artwork_key, is_available, is_archived, sort_order
           FROM menu_items
           WHERE restaurant_id = ? AND is_archived = 0
           ORDER BY sort_order ASC, created_at ASC`
        )
        .all(rest.id) as Array<Record<string, unknown>>
    ).map(
      (it): MenuItem => ({
        id: String(it.id),
        restaurantId: String(it.restaurant_id),
        categoryId: String(it.category_id),
        nameBn: String(it.name_bn),
        nameEn: String(it.name_en),
        descriptionBn: String(it.description_bn ?? ''),
        descriptionEn: String(it.description_en ?? ''),
        pricePaisa: Number(it.price_paisa),
        imageUrl: it.image_url ? String(it.image_url) : null,
        artworkKey: String(it.artwork_key || 'biryani'),
        isAvailable: Boolean(it.is_available),
        isArchived: false,
        sortOrder: Number(it.sort_order),
      })
    );

    res.json({
      restaurant: {
        name: rest.name,
        slug: rest.slug,
        contactPhone: rest.contact_phone,
        address: rest.address,
        activeTemplateSlug: rest.active_template_slug,
      },
      categories,
      items,
    });
  });

  // ============================================================================
  // 3. PLATFORM ADMIN ROUTES
  // ============================================================================
  router.get('/admin/overview', requireAuth, requirePlatformAdmin, (_req: AuthedRequest, res: Response) => {
    const restaurants = (
      db
        .prepare(
          `SELECT r.*,
                  u.id AS owner_user_id,
                  u.full_name AS owner_name,
                  u.phone AS owner_phone
           FROM restaurants r
           LEFT JOIN restaurant_memberships m ON m.restaurant_id = r.id AND m.role = 'owner'
           LEFT JOIN user_profiles u ON u.id = m.user_id
           ORDER BY r.created_at DESC`
        )
        .all() as Array<Record<string, unknown>>
    ).map(
      (r): RestaurantRecord => ({
        id: String(r.id),
        slug: String(r.slug),
        name: String(r.name),
        contactPhone: String(r.contact_phone),
        address: String(r.address),
        monthlyFeePaisa: Number(r.monthly_fee_paisa),
        activeTemplateSlug: String(r.active_template_slug) as MenuTemplateSlug,
        timezone: String(r.timezone),
        status: String(r.status) as RestaurantStatus,
        qrStyleVersion: Number(r.qr_style_version),
        createdAt: String(r.created_at),
        ownerUserId: r.owner_user_id ? String(r.owner_user_id) : undefined,
        ownerName: r.owner_name ? String(r.owner_name) : undefined,
        ownerPhone: r.owner_phone ? String(r.owner_phone) : undefined,
      })
    );

    const subscriptions = (
      db
        .prepare(
          `SELECT s.*, r.name AS restaurant_name
           FROM subscription_records s
           JOIN restaurants r ON r.id = s.restaurant_id
           ORDER BY s.created_at DESC
           LIMIT 100`
        )
        .all() as Array<Record<string, unknown>>
    ).map((s) => ({
      id: String(s.id),
      restaurantId: String(s.restaurant_id),
      restaurantName: String(s.restaurant_name),
      periodMonth: String(s.period_month),
      amountPaisa: Number(s.amount_paisa),
      status: String(s.status) as 'paid' | 'due' | 'waived',
      note: String(s.note ?? ''),
      createdAt: String(s.created_at),
    }));

    const auditLogs = (
      db
        .prepare(
          `SELECT a.*, COALESCE(u.full_name, 'System') AS actor_name
           FROM audit_logs a
           LEFT JOIN user_profiles u ON u.id = a.actor_user_id
           ORDER BY a.created_at DESC
           LIMIT 50`
        )
        .all() as Array<Record<string, unknown>>
    ).map((a) => ({
      id: String(a.id),
      restaurantId: a.restaurant_id ? String(a.restaurant_id) : null,
      actorName: String(a.actor_name),
      action: String(a.action),
      entityType: String(a.entity_type),
      entityId: String(a.entity_id),
      metadata: JSON.parse(String(a.metadata_json || '{}')),
      createdAt: String(a.created_at),
    }));

    res.json({restaurants, subscriptions, auditLogs});
  });

  router.post('/admin/restaurants', requireAuth, requirePlatformAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const admin = req.authUser!;
      const restaurantName = String(req.body.restaurantName ?? '').trim();
      const ownerName = String(req.body.ownerName ?? '').trim();
      const ownerPhone = normalizeBdPhone(String(req.body.ownerPhone ?? ''));
      const contactPhone = normalizeBdPhone(String(req.body.contactPhone || req.body.ownerPhone || ''));
      const address = String(req.body.address ?? '').trim();
      const initialPassword = String(req.body.initialPassword ?? '');
      const monthlyFeeTaka = Math.max(0, Number(req.body.monthlyFeeTaka ?? 0));
      const status = (['active', 'inactive', 'suspended'].includes(req.body.status)
        ? req.body.status
        : 'active') as RestaurantStatus;

      if (!restaurantName || !ownerName || !address) {
        res.status(400).json({error: 'রেস্তোরাঁর নাম, মালিকের নাম ও ঠিকানা আবশ্যক / Name, owner name, and address are required'});
        return;
      }

      const existingUser = db
        .prepare('SELECT id, full_name FROM user_profiles WHERE phone = ?')
        .get(ownerPhone) as {id: string; full_name: string} | undefined;

      if (!existingUser && initialPassword.length < 6) {
        res.status(400).json({
          error: 'মালিকের প্রাথমিক পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে / Initial owner password must be at least 6 characters',
        });
        return;
      }

      const restaurantId = newId();
      const slug = slugifyRestaurantName(String(req.body.slug || restaurantName));
      const now = nowIso();
      const monthlyFeePaisa = Math.round(monthlyFeeTaka * 100);

      runTransaction(() => {
        let ownerUserId: string;
        if (existingUser) {
          ownerUserId = existingUser.id;
          if (initialPassword.length >= 6) {
            db.prepare('UPDATE user_profiles SET password_hash = ?, is_active = 1, updated_at = ? WHERE id = ?').run(
              hashPassword(initialPassword),
              now,
              ownerUserId
            );
          }
        } else {
          ownerUserId = newId();
          db.prepare(
            `INSERT INTO user_profiles (id, phone, full_name, password_hash, is_platform_admin, is_active, session_version, created_at, updated_at)
             VALUES (?, ?, ?, ?, 0, 1, 1, ?, ?)`
          ).run(ownerUserId, ownerPhone, ownerName, hashPassword(initialPassword), now, now);
        }

        db.prepare(
          `INSERT INTO restaurants (id, slug, name, contact_phone, address, monthly_fee_paisa, active_template_slug, timezone, status, qr_style_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'modern_cards', 'Asia/Dhaka', ?, 1, ?, ?)`
        ).run(restaurantId, slug, restaurantName, contactPhone, address, monthlyFeePaisa, status, now, now);

        db.prepare(
          `INSERT INTO restaurant_memberships (id, restaurant_id, user_id, role, short_address, avatar_url, status, created_at, updated_at)
           VALUES (?, ?, ?, 'owner', ?, NULL, 'active', ?, ?)`
        ).run(newId(), restaurantId, ownerUserId, address, now, now);

        if (monthlyFeePaisa > 0) {
          db.prepare(
            `INSERT INTO subscription_records (id, restaurant_id, period_month, amount_paisa, status, note, recorded_by_user_id, created_at)
             VALUES (?, ?, ?, ?, 'due', 'Initial monthly subscription record', ?, ?)`
          ).run(newId(), restaurantId, now.slice(0, 7), monthlyFeePaisa, admin.id, now);
        }

        // Seed 6 clean default tables and 3 starter categories so new restaurant is immediately usable
        for (let i = 1; i <= 6; i++) {
          const num = String(i).padStart(2, '0');
          db.prepare(
            `INSERT INTO restaurant_tables (id, restaurant_id, table_number, display_name, capacity, is_active, current_session_id, created_at)
             VALUES (?, ?, ?, ?, 4, 1, NULL, ?)`
          ).run(newId(), restaurantId, num, `টেবিল ${num} / Table ${num}`, now);
        }

        const starterCats = [
          {bn: 'প্রধান খাবার', en: 'Main Dishes', sort: 1},
          {bn: 'স্ন্যাকস', en: 'Snacks & Starters', sort: 2},
          {bn: 'পানীয় ও মিষ্টি', en: 'Drinks & Desserts', sort: 3},
        ];
        for (const c of starterCats) {
          db.prepare(
            `INSERT INTO menu_categories (id, restaurant_id, name_bn, name_en, sort_order, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, 1, ?)`
          ).run(newId(), restaurantId, c.bn, c.en, c.sort, now);
        }

        writeAuditLog({
          restaurantId,
          actorUserId: admin.id,
          action: 'restaurant_created',
          entityType: 'restaurant',
          entityId: restaurantId,
          metadata: {name: restaurantName, slug, ownerPhone, reusedExistingIdentity: Boolean(existingUser)},
        });
      });

      res.status(201).json({ok: true, restaurantId, slug});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to create restaurant'});
    }
  });

  router.patch('/admin/restaurants/:id', requireAuth, requirePlatformAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const admin = req.authUser!;
      const id = String(req.params.id);
      const existing = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({error: 'Restaurant not found'});
        return;
      }

      const name = req.body.name !== undefined ? String(req.body.name).trim() : String(existing.name);
      const contactPhone =
        req.body.contactPhone !== undefined
          ? normalizeBdPhone(String(req.body.contactPhone))
          : String(existing.contact_phone);
      const address = req.body.address !== undefined ? String(req.body.address).trim() : String(existing.address);
      const monthlyFeePaisa =
        req.body.monthlyFeeTaka !== undefined
          ? Math.max(0, Math.round(Number(req.body.monthlyFeeTaka) * 100))
          : Number(existing.monthly_fee_paisa);
      const status =
        req.body.status && ['active', 'inactive', 'suspended'].includes(req.body.status)
          ? String(req.body.status)
          : String(existing.status);

      db.prepare(
        `UPDATE restaurants
         SET name = ?, contact_phone = ?, address = ?, monthly_fee_paisa = ?, status = ?, updated_at = ?
         WHERE id = ?`
      ).run(name, contactPhone, address, monthlyFeePaisa, status, nowIso(), id);

      writeAuditLog({
        restaurantId: id,
        actorUserId: admin.id,
        action: 'restaurant_updated',
        entityType: 'restaurant',
        entityId: id,
        metadata: {name, status, monthlyFeePaisa},
      });

      res.json({ok: true});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Update failed'});
    }
  });

  router.post(
    '/admin/restaurants/:id/subscriptions',
    requireAuth,
    requirePlatformAdmin,
    (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const restaurantId = String(req.params.id);
      const periodMonth = String(req.body.periodMonth || nowIso().slice(0, 7)).trim();
      const amountPaisa = Math.max(0, Math.round(Number(req.body.amountTaka ?? 0) * 100));
      const status = ['paid', 'due', 'waived'].includes(req.body.status) ? String(req.body.status) : 'paid';
      const note = String(req.body.note ?? '').trim();

      const subId = newId();
      db.prepare(
        `INSERT INTO subscription_records (id, restaurant_id, period_month, amount_paisa, status, note, recorded_by_user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(subId, restaurantId, periodMonth, amountPaisa, status, note, admin.id, nowIso());

      writeAuditLog({
        restaurantId,
        actorUserId: admin.id,
        action: 'subscription_recorded',
        entityType: 'subscription',
        entityId: subId,
        metadata: {periodMonth, amountPaisa, status},
      });

      res.status(201).json({ok: true});
    }
  );

  router.post(
    '/admin/restaurants/:id/reset-owner-password',
    requireAuth,
    requirePlatformAdmin,
    (req: AuthedRequest, res: Response) => {
      const admin = req.authUser!;
      const restaurantId = String(req.params.id);
      const newPassword = String(req.body.newPassword ?? '');

      if (newPassword.length < 6) {
        res.status(400).json({error: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে / Password must be at least 6 characters'});
        return;
      }

      const ownerMem = db
        .prepare("SELECT user_id FROM restaurant_memberships WHERE restaurant_id = ? AND role = 'owner' LIMIT 1")
        .get(restaurantId) as {user_id: string} | undefined;

      if (!ownerMem) {
        res.status(404).json({error: 'মালিকের অ্যাকাউন্ট পাওয়া যায়নি / Owner account not found'});
        return;
      }

      db.prepare(
        'UPDATE user_profiles SET password_hash = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?'
      ).run(hashPassword(newPassword), nowIso(), ownerMem.user_id);

      writeAuditLog({
        restaurantId,
        actorUserId: admin.id,
        action: 'owner_password_reset_by_admin',
        entityType: 'user_profile',
        entityId: ownerMem.user_id,
      });

      res.json({ok: true});
    }
  );

  // ============================================================================
  // 4. TENANT BOOTSTRAP & OPERATIONS (/api/restaurants/:restaurantId/*)
  // ============================================================================
  router.get('/restaurants/:restaurantId/bootstrap', requireAuth, (req: AuthedRequest, res: Response) => {
    const restaurantId = String(req.params.restaurantId);
    const access = verifyTenantRole(req, res, restaurantId, ['owner', 'waiter', 'chef']);
    if (!access) return;

    const restRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId) as Record<
      string,
      unknown
    >;

    const restaurant: RestaurantRecord = {
      id: String(restRow.id),
      slug: String(restRow.slug),
      name: String(restRow.name),
      contactPhone: String(restRow.contact_phone),
      address: String(restRow.address),
      monthlyFeePaisa: Number(restRow.monthly_fee_paisa),
      activeTemplateSlug: String(restRow.active_template_slug) as MenuTemplateSlug,
      timezone: String(restRow.timezone),
      status: String(restRow.status) as RestaurantStatus,
      qrStyleVersion: Number(restRow.qr_style_version),
      createdAt: String(restRow.created_at),
    };

    const templates = (
      db.prepare('SELECT * FROM menu_templates ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>
    ).map(
      (t): MenuTemplateInfo => ({
        slug: String(t.slug) as MenuTemplateSlug,
        nameEn: String(t.name_en),
        nameBn: String(t.name_bn),
        descriptionEn: String(t.description_en),
        descriptionBn: String(t.description_bn),
      })
    );

    const tableRows = db
      .prepare(
        `SELECT t.*,
                s.opened_at AS session_opened_at,
                (SELECT COUNT(*) FROM orders o WHERE o.session_id = t.current_session_id AND o.status != 'cancelled') AS active_order_count,
                (SELECT COUNT(*) FROM orders o WHERE o.session_id = t.current_session_id AND o.bill_id IS NULL AND o.status != 'cancelled') AS unbilled_order_count,
                (SELECT COUNT(*) FROM orders o WHERE o.session_id = t.current_session_id AND o.status = 'ready') AS ready_order_count
         FROM restaurant_tables t
         LEFT JOIN table_sessions s ON s.id = t.current_session_id
         WHERE t.restaurant_id = ?
         ORDER BY t.table_number ASC`
      )
      .all(restaurantId) as Array<Record<string, unknown>>;

    const tables: RestaurantTable[] = tableRows.map((t) => ({
      id: String(t.id),
      restaurantId: String(t.restaurant_id),
      tableNumber: String(t.table_number),
      displayName: String(t.display_name),
      capacity: Number(t.capacity),
      isActive: Boolean(t.is_active),
      currentSessionId: t.current_session_id ? String(t.current_session_id) : null,
      sessionOpenedAt: t.session_opened_at ? String(t.session_opened_at) : null,
      activeOrderCount: t.current_session_id ? Number(t.active_order_count ?? 0) : 0,
      unbilledOrderCount: t.current_session_id ? Number(t.unbilled_order_count ?? 0) : 0,
      readyOrderCount: t.current_session_id ? Number(t.ready_order_count ?? 0) : 0,
    }));

    const categories: MenuCategory[] = (
      db
        .prepare('SELECT * FROM menu_categories WHERE restaurant_id = ? ORDER BY sort_order ASC, created_at ASC')
        .all(restaurantId) as Array<Record<string, unknown>>
    ).map((c) => ({
      id: String(c.id),
      restaurantId: String(c.restaurant_id),
      nameBn: String(c.name_bn),
      nameEn: String(c.name_en),
      sortOrder: Number(c.sort_order),
      isActive: Boolean(c.is_active),
    }));

    const menuItems: MenuItem[] = (
      db
        .prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY sort_order ASC, created_at ASC')
        .all(restaurantId) as Array<Record<string, unknown>>
    ).map((it) => ({
      id: String(it.id),
      restaurantId: String(it.restaurant_id),
      categoryId: String(it.category_id),
      nameBn: String(it.name_bn),
      nameEn: String(it.name_en),
      descriptionBn: String(it.description_bn ?? ''),
      descriptionEn: String(it.description_en ?? ''),
      pricePaisa: Number(it.price_paisa),
      imageUrl: it.image_url ? String(it.image_url) : null,
      artworkKey: String(it.artwork_key || 'biryani'),
      isAvailable: Boolean(it.is_available),
      isArchived: Boolean(it.is_archived),
      sortOrder: Number(it.sort_order),
    }));

    // Active orders: belong to any open session OR not yet picked_up/cancelled
    const activeOrders = hydrateOrders(
      restaurantId,
      `AND (o.status IN ('new', 'preparing', 'ready') OR o.session_id IN (SELECT id FROM table_sessions WHERE restaurant_id = ? AND status = 'open'))`,
      [restaurantId]
    );

    const recentBills = access.role === 'chef' ? [] : hydrateBills(restaurantId, 50);

    const directSales: DirectSaleRecord[] =
      access.role !== 'owner'
        ? []
        : (
            db
              .prepare(
                `SELECT d.*, u.full_name AS created_by_name
                 FROM direct_sales d
                 JOIN user_profiles u ON u.id = d.created_by_user_id
                 WHERE d.restaurant_id = ?
                 ORDER BY d.created_at DESC
                 LIMIT 50`
              )
              .all(restaurantId) as Array<Record<string, unknown>>
          ).map((d) => ({
            id: String(d.id),
            restaurantId: String(d.restaurant_id),
            saleNumber: Number(d.sale_number),
            items: JSON.parse(String(d.items_json || '[]')) as DirectSaleItem[],
            totalPaisa: Number(d.total_paisa),
            paidAmountPaisa: Number(d.paid_amount_paisa),
            dueAmountPaisa: Number(d.due_amount_paisa),
            paymentMethod: String(d.payment_method) as PaymentMethod,
            dueReason: String(d.due_reason ?? ''),
            note: String(d.note ?? ''),
            createdByUserId: String(d.created_by_user_id),
            createdByName: String(d.created_by_name),
            createdAt: String(d.created_at),
          }));

    const notifications: NotificationRecord[] = (
      db
        .prepare(
          `SELECT n.*, o.order_number, t.table_number
           FROM notifications n
           LEFT JOIN orders o ON o.id = n.order_id
           LEFT JOIN restaurant_tables t ON t.id = o.table_id
           WHERE n.restaurant_id = ?
           ORDER BY n.created_at DESC
           LIMIT 30`
        )
        .all(restaurantId) as Array<Record<string, unknown>>
    ).map((n) => ({
      id: String(n.id),
      restaurantId: String(n.restaurant_id),
      orderId: n.order_id ? String(n.order_id) : null,
      orderNumber: n.order_number !== null && n.order_number !== undefined ? Number(n.order_number) : null,
      tableNumber: n.table_number ? String(n.table_number) : null,
      type: String(n.type) as 'order_ready' | 'order_modified' | 'order_new',
      titleBn: String(n.title_bn),
      titleEn: String(n.title_en),
      targetRole: String(n.target_role),
      createdAt: String(n.created_at),
    }));

    const employees: EmployeeRecord[] =
      access.role === 'chef'
        ? []
        : (
            db
              .prepare(
                `SELECT m.id AS membership_id, m.user_id, u.full_name, u.phone, m.role, m.short_address, m.avatar_url, m.status, m.created_at
                 FROM restaurant_memberships m
                 JOIN user_profiles u ON u.id = m.user_id
                 WHERE m.restaurant_id = ?
                 ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'waiter' THEN 1 ELSE 2 END, u.full_name ASC`
              )
              .all(restaurantId) as Array<Record<string, unknown>>
          ).map((e) => ({
            membershipId: String(e.membership_id),
            userId: String(e.user_id),
            fullName: String(e.full_name),
            phone: String(e.phone),
            role: String(e.role) as StaffRole,
            shortAddress: String(e.short_address ?? ''),
            avatarUrl: e.avatar_url ? String(e.avatar_url) : null,
            status: String(e.status) as 'active' | 'inactive',
            createdAt: String(e.created_at),
          }));

    // Calculate Today's Summary in Asia/Dhaka directly from DB records
    const todayDhaka = dhakaDateString();
    const allBillsToday = (
      db
        .prepare('SELECT final_total_paisa, created_at FROM bills WHERE restaurant_id = ?')
        .all(restaurantId) as Array<{final_total_paisa: number; created_at: string}>
    ).filter((b) => dhakaDateString(b.created_at) === todayDhaka);

    const allDirectToday = (
      db
        .prepare('SELECT total_paisa, created_at FROM direct_sales WHERE restaurant_id = ?')
        .all(restaurantId) as Array<{total_paisa: number; created_at: string}>
    ).filter((d) => dhakaDateString(d.created_at) === todayDhaka);

    const allPaymentsToday = (
      db
        .prepare('SELECT amount_paisa, collected_at FROM payments WHERE restaurant_id = ?')
        .all(restaurantId) as Array<{amount_paisa: number; collected_at: string}>
    ).filter((p) => dhakaDateString(p.collected_at) === todayDhaka);

    const allOrdersToday = (
      db
        .prepare("SELECT id, created_at FROM orders WHERE restaurant_id = ? AND status != 'cancelled'")
        .all(restaurantId) as Array<{id: string; created_at: string}>
    ).filter((o) => dhakaDateString(o.created_at) === todayDhaka);

    const openDuesRow = db
      .prepare("SELECT COALESCE(SUM(due_amount_paisa), 0) AS total_due FROM due_records WHERE restaurant_id = ? AND status = 'open'")
      .get(restaurantId) as {total_due: number};

    const billedSalesPaisa = allBillsToday.reduce((acc, b) => acc + Number(b.final_total_paisa), 0);
    const directSalesPaisa = allDirectToday.reduce((acc, d) => acc + Number(d.total_paisa), 0);
    const collectedPaisa = allPaymentsToday.reduce((acc, p) => acc + Number(p.amount_paisa), 0);
    const activeTables = tables.filter((t) => t.isActive);
    const occupiedTables = activeTables.filter((t) => Boolean(t.currentSessionId)).length;

    res.json({
      restaurant,
      templates,
      tables,
      categories,
      menuItems,
      activeOrders,
      recentBills,
      directSales,
      notifications,
      employees,
      todaySummary: {
        billedSalesPaisa,
        directSalesPaisa,
        totalSalesPaisa: billedSalesPaisa + directSalesPaisa,
        collectedPaisa,
        outstandingDuesPaisa: Number(openDuesRow.total_due ?? 0),
        totalOrders: allOrdersToday.length,
        occupiedTables,
        totalTables: activeTables.length,
      },
    });
  });

  // ============================================================================
  // 5. OWNER MANAGEMENT: SETTINGS, EMPLOYEES, MENU, TABLES
  // ============================================================================
  router.patch('/restaurants/:restaurantId/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const restaurantId = String(req.params.restaurantId);
      if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

      const existing = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId) as Record<
        string,
        unknown
      >;

      const activeTemplateSlug = req.body.activeTemplateSlug
        ? String(req.body.activeTemplateSlug)
        : String(existing.active_template_slug);
      const validTemplate = db
        .prepare('SELECT slug FROM menu_templates WHERE slug = ?')
        .get(activeTemplateSlug);
      if (!validTemplate) {
        res.status(400).json({error: 'Invalid menu template selected'});
        return;
      }

      const name = req.body.name !== undefined ? String(req.body.name).trim() : String(existing.name);
      const address = req.body.address !== undefined ? String(req.body.address).trim() : String(existing.address);
      const contactPhone =
        req.body.contactPhone !== undefined
          ? normalizeBdPhone(String(req.body.contactPhone))
          : String(existing.contact_phone);
      const qrStyleVersion = req.body.regenerateQrStyle
        ? Number(existing.qr_style_version) + 1
        : Number(existing.qr_style_version);

      db.prepare(
        `UPDATE restaurants
         SET name = ?, address = ?, contact_phone = ?, active_template_slug = ?, qr_style_version = ?, updated_at = ?
         WHERE id = ?`
      ).run(name, address, contactPhone, activeTemplateSlug, qrStyleVersion, nowIso(), restaurantId);

      writeAuditLog({
        restaurantId,
        actorUserId: req.authUser!.id,
        action: 'restaurant_settings_updated',
        entityType: 'restaurant',
        entityId: restaurantId,
        metadata: {activeTemplateSlug, qrStyleVersion},
      });

      broadcastToRestaurant(restaurantId, 'menu:updated', {activeTemplateSlug});
      res.json({ok: true, qrStyleVersion});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Settings update failed'});
    }
  });

  router.post('/restaurants/:restaurantId/employees', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const restaurantId = String(req.params.restaurantId);
      if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

      const fullName = String(req.body.fullName ?? '').trim();
      const phone = normalizeBdPhone(String(req.body.phone ?? ''));
      const role = String(req.body.role ?? '');
      const shortAddress = String(req.body.shortAddress ?? '').trim();
      const password = String(req.body.password ?? '');
      const avatarUrl = sanitizeImageUrl(req.body.avatarUrl);

      if (!fullName || !['waiter', 'chef'].includes(role)) {
        res.status(400).json({error: 'কর্মীর নাম ও পদবী (ওয়েটার/শেফ) দিন / Enter employee name and valid role'});
        return;
      }

      const existingUser = db
        .prepare('SELECT id FROM user_profiles WHERE phone = ?')
        .get(phone) as {id: string} | undefined;

      if (!existingUser && password.length < 6) {
        res.status(400).json({error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে / Password must be at least 6 characters'});
        return;
      }

      const now = nowIso();
      let membershipId = '';

      runTransaction(() => {
        let userId: string;
        if (existingUser) {
          userId = existingUser.id;
          const existingMem = db
            .prepare('SELECT id FROM restaurant_memberships WHERE restaurant_id = ? AND user_id = ?')
            .get(restaurantId, userId) as {id: string} | undefined;
          if (existingMem) {
            throw new Error('এই মোবাইল নম্বরের কর্মী ইতিমধ্যে এই রেস্তোরাঁয় যুক্ত আছেন / Employee already exists in this restaurant');
          }
          if (password.length >= 6) {
            db.prepare('UPDATE user_profiles SET password_hash = ?, is_active = 1, updated_at = ? WHERE id = ?').run(
              hashPassword(password),
              now,
              userId
            );
          }
        } else {
          userId = newId();
          db.prepare(
            `INSERT INTO user_profiles (id, phone, full_name, password_hash, is_platform_admin, is_active, session_version, created_at, updated_at)
             VALUES (?, ?, ?, ?, 0, 1, 1, ?, ?)`
          ).run(userId, phone, fullName, hashPassword(password), now, now);
        }

        membershipId = newId();
        db.prepare(
          `INSERT INTO restaurant_memberships (id, restaurant_id, user_id, role, short_address, avatar_url, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        ).run(membershipId, restaurantId, userId, role, shortAddress, avatarUrl, now, now);

        writeAuditLog({
          restaurantId,
          actorUserId: req.authUser!.id,
          action: 'employee_created',
          entityType: 'restaurant_membership',
          entityId: membershipId,
          metadata: {fullName, phone, role},
        });
      });

      broadcastToRestaurant(restaurantId, 'staff:updated');
      res.status(201).json({ok: true, membershipId});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to add employee'});
    }
  });

  router.patch(
    '/restaurants/:restaurantId/employees/:membershipId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      try {
        const restaurantId = String(req.params.restaurantId);
        const membershipId = String(req.params.membershipId);
        if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

        const mem = db
          .prepare(
            `SELECT m.*, u.full_name, u.phone
             FROM restaurant_memberships m
             JOIN user_profiles u ON u.id = m.user_id
             WHERE m.id = ? AND m.restaurant_id = ?`
          )
          .get(membershipId, restaurantId) as Record<string, unknown> | undefined;

        if (!mem) {
          res.status(404).json({error: 'কর্মী পাওয়া যায়নি / Employee not found'});
          return;
        }
        if (mem.role === 'owner' && req.body.status === 'inactive') {
          res.status(400).json({error: 'মালিক নিজের অ্যাকাউন্ট নিষ্ক্রিয় করতে পারবেন না / Owner cannot deactivate own membership'});
          return;
        }

        const fullName =
          req.body.fullName !== undefined ? String(req.body.fullName).trim() : String(mem.full_name);
        const nextPhone =
          req.body.phone !== undefined ? normalizeBdPhone(String(req.body.phone)) : String(mem.phone);
        const role =
          mem.role === 'owner'
            ? 'owner'
            : req.body.role && ['waiter', 'chef'].includes(req.body.role)
              ? String(req.body.role)
              : String(mem.role);
        const shortAddress =
          req.body.shortAddress !== undefined
            ? String(req.body.shortAddress).trim()
            : String(mem.short_address ?? '');
        const status =
          req.body.status && ['active', 'inactive'].includes(req.body.status)
            ? String(req.body.status)
            : String(mem.status);
        const avatarUrl =
          req.body.avatarUrl !== undefined
            ? sanitizeImageUrl(req.body.avatarUrl)
            : mem.avatar_url
              ? String(mem.avatar_url)
              : null;

        const now = nowIso();
        runTransaction(() => {
          if (nextPhone !== String(mem.phone)) {
            const conflict = db
              .prepare('SELECT id FROM user_profiles WHERE phone = ? AND id != ?')
              .get(nextPhone, String(mem.user_id));
            if (conflict) {
              throw new Error('এই মোবাইল নম্বরটি অন্য অ্যাকাউন্টে ব্যবহৃত হচ্ছে / Phone number already in use');
            }
          }

          db.prepare('UPDATE user_profiles SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?').run(
            fullName,
            nextPhone,
            now,
            String(mem.user_id)
          );

          db.prepare(
            `UPDATE restaurant_memberships
             SET role = ?, short_address = ?, avatar_url = ?, status = ?, updated_at = ?
             WHERE id = ?`
          ).run(role, shortAddress, avatarUrl, status, now, membershipId);

          writeAuditLog({
            restaurantId,
            actorUserId: req.authUser!.id,
            action: 'employee_updated',
            entityType: 'restaurant_membership',
            entityId: membershipId,
            metadata: {fullName, nextPhone, role, status},
          });
        });

        broadcastToRestaurant(restaurantId, 'staff:updated');
        res.json({ok: true});
      } catch (err) {
        res.status(400).json({error: err instanceof Error ? err.message : 'Employee update failed'});
      }
    }
  );

  router.post(
    '/restaurants/:restaurantId/employees/:membershipId/reset-password',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const restaurantId = String(req.params.restaurantId);
      const membershipId = String(req.params.membershipId);
      if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

      const newPassword = String(req.body.newPassword ?? '');
      if (newPassword.length < 6) {
        res.status(400).json({error: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে / Password must be at least 6 characters'});
        return;
      }

      const mem = db
        .prepare('SELECT user_id, role FROM restaurant_memberships WHERE id = ? AND restaurant_id = ?')
        .get(membershipId, restaurantId) as {user_id: string; role: string} | undefined;

      if (!mem) {
        res.status(404).json({error: 'কর্মী পাওয়া যায়নি / Employee not found'});
        return;
      }

      db.prepare(
        'UPDATE user_profiles SET password_hash = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?'
      ).run(hashPassword(newPassword), nowIso(), mem.user_id);

      writeAuditLog({
        restaurantId,
        actorUserId: req.authUser!.id,
        action: 'employee_password_reset_by_owner',
        entityType: 'user_profile',
        entityId: mem.user_id,
      });

      res.json({ok: true});
    }
  );

  // Categories CRUD
  router.post('/restaurants/:restaurantId/categories', requireAuth, (req: AuthedRequest, res: Response) => {
    const restaurantId = String(req.params.restaurantId);
    if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

    const nameBn = String(req.body.nameBn ?? '').trim();
    const nameEn = String(req.body.nameEn ?? '').trim();
    const sortOrder = Number(req.body.sortOrder ?? 10);

    if (!nameBn && !nameEn) {
      res.status(400).json({error: 'ক্যাটাগরির নাম লিখুন / Enter category name'});
      return;
    }

    const id = newId();
    db.prepare(
      `INSERT INTO menu_categories (id, restaurant_id, name_bn, name_en, sort_order, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(id, restaurantId, nameBn || nameEn, nameEn || nameBn, sortOrder, nowIso());

    broadcastToRestaurant(restaurantId, 'menu:updated');
    res.status(201).json({ok: true, id});
  });

  router.patch('/restaurants/:restaurantId/categories/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const restaurantId = String(req.params.restaurantId);
    const id = String(req.params.id);
    if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

    const existing = db
      .prepare('SELECT * FROM menu_categories WHERE id = ? AND restaurant_id = ?')
      .get(id, restaurantId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({error: 'Category not found'});
      return;
    }

    const nameBn = req.body.nameBn !== undefined ? String(req.body.nameBn).trim() : String(existing.name_bn);
    const nameEn = req.body.nameEn !== undefined ? String(req.body.nameEn).trim() : String(existing.name_en);
    const sortOrder = req.body.sortOrder !== undefined ? Number(req.body.sortOrder) : Number(existing.sort_order);
    const isActive = req.body.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(existing.is_active);

    db.prepare(
      'UPDATE menu_categories SET name_bn = ?, name_en = ?, sort_order = ?, is_active = ? WHERE id = ?'
    ).run(nameBn || nameEn, nameEn || nameBn, sortOrder, isActive, id);

    broadcastToRestaurant(restaurantId, 'menu:updated');
    res.json({ok: true});
  });

  // Menu Items CRUD
  router.post('/restaurants/:restaurantId/menu-items', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const restaurantId = String(req.params.restaurantId);
      if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

      const categoryId = String(req.body.categoryId ?? '');
      const nameBn = String(req.body.nameBn ?? '').trim();
      const nameEn = String(req.body.nameEn ?? '').trim();
      const descriptionBn = String(req.body.descriptionBn ?? '').trim();
      const descriptionEn = String(req.body.descriptionEn ?? '').trim();
      const priceTaka = Number(req.body.priceTaka ?? -1);
      const imageUrl = sanitizeImageUrl(req.body.imageUrl);
      const artworkKey = String(req.body.artworkKey || 'biryani');
      const isAvailable = req.body.isAvailable !== false ? 1 : 0;
      const sortOrder = Number(req.body.sortOrder ?? 10);

      if ((!nameBn && !nameEn) || !categoryId || Number.isNaN(priceTaka) || priceTaka < 0) {
        res.status(400).json({error: 'খাবারের নাম, ক্যাটাগরি ও সঠিক দাম দিন / Provide item name, category, and valid price'});
        return;
      }

      const catCheck = db
        .prepare('SELECT id FROM menu_categories WHERE id = ? AND restaurant_id = ?')
        .get(categoryId, restaurantId);
      if (!catCheck) {
        res.status(400).json({error: 'Invalid category'});
        return;
      }

      const id = newId();
      const now = nowIso();
      const pricePaisa = Math.round(priceTaka * 100);

      db.prepare(
        `INSERT INTO menu_items (id, restaurant_id, category_id, name_bn, name_en, description_bn, description_en, price_paisa, image_url, artwork_key, is_available, is_archived, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      ).run(
        id,
        restaurantId,
        categoryId,
        nameBn || nameEn,
        nameEn || nameBn,
        descriptionBn,
        descriptionEn,
        pricePaisa,
        imageUrl,
        artworkKey,
        isAvailable,
        sortOrder,
        now,
        now
      );

      writeAuditLog({
        restaurantId,
        actorUserId: req.authUser!.id,
        action: 'menu_item_created',
        entityType: 'menu_item',
        entityId: id,
        metadata: {nameBn, nameEn, pricePaisa},
      });

      broadcastToRestaurant(restaurantId, 'menu:updated');
      res.status(201).json({ok: true, id});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to add menu item'});
    }
  });

  router.patch('/restaurants/:restaurantId/menu-items/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const restaurantId = String(req.params.restaurantId);
      const id = String(req.params.id);
      if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

      const existing = db
        .prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?')
        .get(id, restaurantId) as Record<string, unknown> | undefined;

      if (!existing) {
        res.status(404).json({error: 'Menu item not found'});
        return;
      }

      const categoryId =
        req.body.categoryId !== undefined ? String(req.body.categoryId) : String(existing.category_id);
      const nameBn = req.body.nameBn !== undefined ? String(req.body.nameBn).trim() : String(existing.name_bn);
      const nameEn = req.body.nameEn !== undefined ? String(req.body.nameEn).trim() : String(existing.name_en);
      const descriptionBn =
        req.body.descriptionBn !== undefined
          ? String(req.body.descriptionBn).trim()
          : String(existing.description_bn ?? '');
      const descriptionEn =
        req.body.descriptionEn !== undefined
          ? String(req.body.descriptionEn).trim()
          : String(existing.description_en ?? '');
      const pricePaisa =
        req.body.priceTaka !== undefined
          ? Math.max(0, Math.round(Number(req.body.priceTaka) * 100))
          : Number(existing.price_paisa);
      const imageUrl =
        req.body.imageUrl !== undefined
          ? sanitizeImageUrl(req.body.imageUrl)
          : existing.image_url
            ? String(existing.image_url)
            : null;
      const artworkKey =
        req.body.artworkKey !== undefined ? String(req.body.artworkKey) : String(existing.artwork_key || 'biryani');
      const isAvailable =
        req.body.isAvailable !== undefined ? (req.body.isAvailable ? 1 : 0) : Number(existing.is_available);
      const isArchived =
        req.body.isArchived !== undefined ? (req.body.isArchived ? 1 : 0) : Number(existing.is_archived);
      const sortOrder =
        req.body.sortOrder !== undefined ? Number(req.body.sortOrder) : Number(existing.sort_order);

      db.prepare(
        `UPDATE menu_items
         SET category_id = ?, name_bn = ?, name_en = ?, description_bn = ?, description_en = ?,
             price_paisa = ?, image_url = ?, artwork_key = ?, is_available = ?, is_archived = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        categoryId,
        nameBn || nameEn,
        nameEn || nameBn,
        descriptionBn,
        descriptionEn,
        pricePaisa,
        imageUrl,
        artworkKey,
        isAvailable,
        isArchived,
        sortOrder,
        nowIso(),
        id
      );

      broadcastToRestaurant(restaurantId, 'menu:updated');
      res.json({ok: true});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to update menu item'});
    }
  });

  // Tables CRUD
  router.post('/restaurants/:restaurantId/tables', requireAuth, (req: AuthedRequest, res: Response) => {
    const restaurantId = String(req.params.restaurantId);
    if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

    const tableNumber = String(req.body.tableNumber ?? '').trim();
    const displayName =
      String(req.body.displayName ?? '').trim() || `টেবিল ${tableNumber} / Table ${tableNumber}`;
    const capacity = Math.max(1, Number(req.body.capacity ?? 4));

    if (!tableNumber) {
      res.status(400).json({error: 'টেবিল নম্বর দিন / Enter table number'});
      return;
    }

    const dup = db
      .prepare('SELECT id FROM restaurant_tables WHERE restaurant_id = ? AND table_number = ?')
      .get(restaurantId, tableNumber);
    if (dup) {
      res.status(400).json({error: 'এই টেবিল নম্বরটি ইতিমধ্যে রয়েছে / Table number already exists'});
      return;
    }

    const id = newId();
    db.prepare(
      `INSERT INTO restaurant_tables (id, restaurant_id, table_number, display_name, capacity, is_active, current_session_id, created_at)
       VALUES (?, ?, ?, ?, ?, 1, NULL, ?)`
    ).run(id, restaurantId, tableNumber, displayName, capacity, nowIso());

    broadcastToRestaurant(restaurantId, 'table:updated');
    res.status(201).json({ok: true, id});
  });

  router.patch('/restaurants/:restaurantId/tables/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const restaurantId = String(req.params.restaurantId);
    const id = String(req.params.id);
    if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

    const existing = db
      .prepare('SELECT * FROM restaurant_tables WHERE id = ? AND restaurant_id = ?')
      .get(id, restaurantId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({error: 'Table not found'});
      return;
    }

    if (req.body.isActive === false && existing.current_session_id) {
      res.status(400).json({
        error: 'চলমান কাস্টমার থাকা অবস্থায় টেবিল বন্ধ করা যাবে না / Cannot disable an occupied table',
      });
      return;
    }

    const tableNumber =
      req.body.tableNumber !== undefined ? String(req.body.tableNumber).trim() : String(existing.table_number);
    const displayName =
      req.body.displayName !== undefined ? String(req.body.displayName).trim() : String(existing.display_name);
    const capacity =
      req.body.capacity !== undefined ? Math.max(1, Number(req.body.capacity)) : Number(existing.capacity);
    const isActive =
      req.body.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(existing.is_active);

    db.prepare(
      'UPDATE restaurant_tables SET table_number = ?, display_name = ?, capacity = ?, is_active = ? WHERE id = ?'
    ).run(tableNumber, displayName, capacity, isActive, id);

    broadcastToRestaurant(restaurantId, 'table:updated');
    res.json({ok: true});
  });

  // ============================================================================
  // 6. WAITER ORDERING, CHEF LIFECYCLE, BILLING, PAYMENTS & TABLE CLOSURE
  // ============================================================================
  router.post('/restaurants/:restaurantId/orders', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const restaurantId = String(req.params.restaurantId);
      if (!verifyTenantRole(req, res, restaurantId, ['waiter'])) return;

      const waiter = req.authUser!;
      const tableId = String(req.body.tableId ?? '');
      const idempotencyKey = String(req.body.idempotencyKey ?? '').trim() || newId();
      const notes = String(req.body.notes ?? '').trim();
      const rawItems = Array.isArray(req.body.items) ? req.body.items : [];

      if (!tableId || rawItems.length === 0) {
        res.status(400).json({error: 'টেবিল এবং কমপক্ষে ১টি খাবার নির্বাচন করুন / Select a table and at least 1 item'});
        return;
      }

      // Idempotency check
      const existingOrder = db
        .prepare('SELECT id, order_number FROM orders WHERE restaurant_id = ? AND idempotency_key = ?')
        .get(restaurantId, idempotencyKey) as {id: string; order_number: number} | undefined;
      if (existingOrder) {
        res.json({ok: true, orderId: existingOrder.id, orderNumber: existingOrder.order_number, deduplicated: true});
        return;
      }

      let createdOrderId = '';
      let createdOrderNumber = 0;

      runTransaction(() => {
        const table = db
          .prepare('SELECT * FROM restaurant_tables WHERE id = ? AND restaurant_id = ? AND is_active = 1')
          .get(tableId, restaurantId) as Record<string, unknown> | undefined;

        if (!table) {
          throw new Error('টেবিল পাওয়া যায়নি বা নিষ্ক্রিয় / Table not found or inactive');
        }

        const now = nowIso();
        let sessionId = table.current_session_id ? String(table.current_session_id) : '';
        if (!sessionId) {
          sessionId = newId();
          db.prepare(
            `INSERT INTO table_sessions (id, restaurant_id, table_id, status, opened_by_user_id, closed_by_user_id, opened_at, closed_at)
             VALUES (?, ?, ?, 'open', ?, NULL, ?, NULL)`
          ).run(sessionId, restaurantId, tableId, waiter.id, now);
          db.prepare('UPDATE restaurant_tables SET current_session_id = ? WHERE id = ?').run(sessionId, tableId);
        }

        const maxOrd = db
          .prepare('SELECT COALESCE(MAX(order_number), 100) AS max_num FROM orders WHERE restaurant_id = ?')
          .get(restaurantId) as {max_num: number};
        createdOrderNumber = Number(maxOrd.max_num) + 1;
        createdOrderId = newId();

        db.prepare(
          `INSERT INTO orders (id, restaurant_id, table_id, session_id, order_number, status, created_by_user_id, picked_up_by_user_id, picked_up_at, bill_id, has_kitchen_modification, notes, idempotency_key, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'new', ?, NULL, NULL, NULL, 0, ?, ?, ?, ?)`
        ).run(
          createdOrderId,
          restaurantId,
          tableId,
          sessionId,
          createdOrderNumber,
          waiter.id,
          notes,
          idempotencyKey,
          now,
          now
        );

        const menuLookup = db.prepare(
          'SELECT id, name_bn, name_en, price_paisa, is_available, is_archived FROM menu_items WHERE id = ? AND restaurant_id = ?'
        );
        const insertItem = db.prepare(
          `INSERT INTO order_items (id, restaurant_id, order_id, menu_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, current_quantity, customizations_json, custom_note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        for (const entry of rawItems) {
          const menuItemId = String(entry.menuItemId ?? '');
          const qty = Math.max(1, Math.floor(Number(entry.quantity ?? 1)));
          const customizations = Array.isArray(entry.customizations)
            ? entry.customizations.map((c: unknown) => String(c))
            : [];
          const customNote = String(entry.customNote ?? '').trim();

          const mItem = menuLookup.get(menuItemId, restaurantId) as
            | {
                id: string;
                name_bn: string;
                name_en: string;
                price_paisa: number;
                is_available: number;
                is_archived: number;
              }
            | undefined;

          if (!mItem || mItem.is_archived || !mItem.is_available) {
            throw new Error('নির্বাচিত খাবারটি বর্তমানে পাওয়া যাচ্ছে না / Selected menu item is unavailable');
          }

          insertItem.run(
            newId(),
            restaurantId,
            createdOrderId,
            mItem.id,
            mItem.name_bn,
            mItem.name_en,
            mItem.price_paisa,
            qty,
            qty,
            JSON.stringify(customizations),
            customNote,
            now
          );
        }

        db.prepare(
          `INSERT INTO order_status_events (id, restaurant_id, order_id, from_status, to_status, actor_user_id, created_at)
           VALUES (?, ?, ?, NULL, 'new', ?, ?)`
        ).run(newId(), restaurantId, createdOrderId, waiter.id, now);

        writeAuditLog({
          restaurantId,
          actorUserId: waiter.id,
          action: 'order_created',
          entityType: 'order',
          entityId: createdOrderId,
          metadata: {orderNumber: createdOrderNumber, tableId},
        });
      });

      broadcastToRestaurant(restaurantId, 'order:created', {
        orderId: createdOrderId,
        orderNumber: createdOrderNumber,
      });
      broadcastToRestaurant(restaurantId, 'table:updated', {tableId});

      res.status(201).json({ok: true, orderId: createdOrderId, orderNumber: createdOrderNumber});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Order creation failed'});
    }
  });

  router.post(
    '/restaurants/:restaurantId/orders/:orderId/status',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      try {
        const restaurantId = String(req.params.restaurantId);
        const orderId = String(req.params.orderId);
        const nextStatus = String(req.body.status ?? '') as OrderStatus;
        const actor = req.authUser!;

        if (['preparing', 'ready'].includes(nextStatus)) {
          // Strictly Chef only!
          if (!verifyTenantRole(req, res, restaurantId, ['chef'])) return;
        } else if (nextStatus === 'picked_up') {
          // Strictly Waiter only! Chef cannot mark an order as picked up.
          if (!verifyTenantRole(req, res, restaurantId, ['waiter'])) return;
        } else {
          res.status(400).json({error: 'Invalid status transition'});
          return;
        }

        runTransaction(() => {
          const ord = db
            .prepare(
              `SELECT o.*, t.table_number
               FROM orders o
               JOIN restaurant_tables t ON t.id = o.table_id
               WHERE o.id = ? AND o.restaurant_id = ?`
            )
            .get(orderId, restaurantId) as Record<string, unknown> | undefined;

          if (!ord) {
            throw new Error('অর্ডার পাওয়া যায়নি / Order not found');
          }

          const current = String(ord.status) as OrderStatus;
          const now = nowIso();

          if (nextStatus === 'preparing' && current !== 'new') {
            throw new Error('শুধুমাত্র নতুন অর্ডার রান্না শুরু করা যাবে / Only new orders can start preparing');
          }
          if (nextStatus === 'ready' && current !== 'preparing' && current !== 'new') {
            throw new Error('অর্ডার ইতিমধ্যে তৈরি বা পরিবেশন করা হয়েছে / Order cannot be marked ready');
          }
          if (nextStatus === 'picked_up' && current !== 'ready') {
            throw new Error('অর্ডার এখনো রান্নাঘর থেকে তৈরি হয়নি / Order is not marked ready yet');
          }

          if (nextStatus === 'picked_up') {
            db.prepare(
              'UPDATE orders SET status = ?, picked_up_by_user_id = ?, picked_up_at = ?, updated_at = ? WHERE id = ?'
            ).run('picked_up', actor.id, now, now, orderId);
          } else {
            db.prepare(
              'UPDATE orders SET status = ?, has_kitchen_modification = 0, updated_at = ? WHERE id = ?'
            ).run(nextStatus, now, orderId);
          }

          db.prepare(
            `INSERT INTO order_status_events (id, restaurant_id, order_id, from_status, to_status, actor_user_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(newId(), restaurantId, orderId, current, nextStatus, actor.id, now);

          if (nextStatus === 'ready') {
            const ordNum = Number(ord.order_number);
            const tblNum = String(ord.table_number);
            db.prepare(
              `INSERT INTO notifications (id, restaurant_id, order_id, type, title_bn, title_en, target_role, created_at)
               VALUES (?, ?, ?, 'order_ready', ?, ?, 'waiter', ?)`
            ).run(
              newId(),
              restaurantId,
              orderId,
              `অর্ডার #${ordNum} (টেবিল ${tblNum}) তৈরি হয়েছে!`,
              `Order #${ordNum} (Table ${tblNum}) is Ready for Pickup!`,
              now
            );
          }
        });

        broadcastToRestaurant(restaurantId, 'order:updated', {orderId, status: nextStatus});
        if (nextStatus === 'ready') {
          broadcastToRestaurant(restaurantId, 'notification:created', {orderId, type: 'order_ready'});
        }

        res.json({ok: true});
      } catch (err) {
        res.status(400).json({error: err instanceof Error ? err.message : 'Failed to update order status'});
      }
    }
  );

  // Audited Item Quantity Adjustment during Billing
  router.post(
    '/restaurants/:restaurantId/orders/:orderId/items/:itemId/adjust',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      try {
        const restaurantId = String(req.params.restaurantId);
        const orderId = String(req.params.orderId);
        const itemId = String(req.params.itemId);
        if (!verifyTenantRole(req, res, restaurantId, ['waiter', 'owner'])) return;

        const actor = req.authUser!;
        const newQty = Math.floor(Number(req.body.newQty ?? -1));
        const reason = String(req.body.reason ?? '').trim();
        const authorizedConfirm = Boolean(req.body.authorizedConfirm);

        if (newQty < 0 || !reason) {
          res.status(400).json({
            error: 'সঠিক পরিমাণ এবং পরিবর্তনের কারণ উল্লেখ করা আবশ্যক / Valid quantity and adjustment reason are required',
          });
          return;
        }

        let notifyChef = false;

        runTransaction(() => {
          const ord = db
            .prepare(
              `SELECT o.*, t.table_number
               FROM orders o
               JOIN restaurant_tables t ON t.id = o.table_id
               WHERE o.id = ? AND o.restaurant_id = ?`
            )
            .get(orderId, restaurantId) as Record<string, unknown> | undefined;

          if (!ord) throw new Error('Order not found');
          if (ord.bill_id) {
            throw new Error('চূড়ান্ত বিলের পর অর্ডার আইটেম পরিবর্তন করা যাবে না / Cannot modify an already billed order');
          }

          const item = db
            .prepare('SELECT * FROM order_items WHERE id = ? AND order_id = ? AND restaurant_id = ?')
            .get(itemId, orderId, restaurantId) as Record<string, unknown> | undefined;

          if (!item) throw new Error('Order item not found');

          const previousQty = Number(item.current_quantity);
          if (previousQty === newQty) return;

          const wasServed = String(ord.status) === 'picked_up';
          if (wasServed && !authorizedConfirm) {
            throw new Error(
              'খাবারটি ইতিমধ্যে পরিবেশন করা হয়েছে। অনুমোদিত নিশ্চিতকরণ টিক দিন / Item was already served; explicit authorized confirmation is required'
            );
          }

          const now = nowIso();
          db.prepare('UPDATE order_items SET current_quantity = ? WHERE id = ?').run(newQty, itemId);

          db.prepare(
            `INSERT INTO order_item_adjustments (id, restaurant_id, order_id, order_item_id, previous_qty, new_qty, reason, was_already_served, adjusted_by_user_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            newId(),
            restaurantId,
            orderId,
            itemId,
            previousQty,
            newQty,
            reason,
            wasServed ? 1 : 0,
            actor.id,
            now
          );

          if (['new', 'preparing', 'ready'].includes(String(ord.status))) {
            notifyChef = true;
            db.prepare('UPDATE orders SET has_kitchen_modification = 1, updated_at = ? WHERE id = ?').run(
              now,
              orderId
            );

            const ordNum = Number(ord.order_number);
            const tblNum = String(ord.table_number);
            db.prepare(
              `INSERT INTO notifications (id, restaurant_id, order_id, type, title_bn, title_en, target_role, created_at)
               VALUES (?, ?, ?, 'order_modified', ?, ?, 'chef', ?)`
            ).run(
              newId(),
              restaurantId,
              orderId,
              `অর্ডার #${ordNum} (টেবিল ${tblNum}) পরিবর্তন: ${String(item.item_name_bn)} ${previousQty} → ${newQty}`,
              `Order #${ordNum} (Table ${tblNum}) updated: ${String(item.item_name_en)} ${previousQty} → ${newQty}`,
              now
            );
          }

          writeAuditLog({
            restaurantId,
            actorUserId: actor.id,
            action: 'order_item_adjusted',
            entityType: 'order_item',
            entityId: itemId,
            metadata: {
              orderId,
              orderNumber: ord.order_number,
              itemNameEn: item.item_name_en,
              previousQty,
              newQty,
              reason,
              wasServed,
            },
          });
        });

        broadcastToRestaurant(restaurantId, 'order:adjusted', {orderId});
        if (notifyChef) {
          broadcastToRestaurant(restaurantId, 'notification:created', {orderId, type: 'order_modified'});
        }

        res.json({ok: true});
      } catch (err) {
        res.status(400).json({error: err instanceof Error ? err.message : 'Item adjustment failed'});
      }
    }
  );

  // Generate Bill + Optional Initial Payment / Due Record
  router.post('/restaurants/:restaurantId/bills', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const restaurantId = String(req.params.restaurantId);
      if (!verifyTenantRole(req, res, restaurantId, ['waiter', 'owner'])) return;

      const actor = req.authUser!;
      const tableId = String(req.body.tableId ?? '');
      const orderIds: string[] = Array.isArray(req.body.orderIds)
        ? req.body.orderIds.map((x: unknown) => String(x))
        : [];
      const discountTaka = Math.max(0, Number(req.body.discountTaka ?? 0));
      const paidTaka = Math.max(0, Number(req.body.paidTaka ?? 0));
      const paymentMethod = (['cash', 'bkash', 'nagad', 'card', 'other'].includes(req.body.paymentMethod)
        ? req.body.paymentMethod
        : 'cash') as PaymentMethod;
      const dueNote = String(req.body.dueNote ?? '').trim();
      const idempotencyKey = String(req.body.idempotencyKey ?? '').trim() || newId();

      if (!tableId || orderIds.length === 0) {
        res.status(400).json({error: 'বিল তৈরির জন্য কমপক্ষে ১টি অর্ডার নির্বাচন করুন / Select at least one unbilled order'});
        return;
      }

      let createdBillId = '';

      runTransaction(() => {
        const table = db
          .prepare('SELECT * FROM restaurant_tables WHERE id = ? AND restaurant_id = ?')
          .get(tableId, restaurantId) as Record<string, unknown> | undefined;

        if (!table || !table.current_session_id) {
          throw new Error('টেবিলে কোনো সক্রিয় সেশন নেই / Table has no active dining session');
        }

        const sessionId = String(table.current_session_id);
        let originalTotalPaisa = 0;
        let subtotalPaisa = 0;
        const collectedItems: Array<{
          orderId: string;
          orderItemId: string;
          nameBn: string;
          nameEn: string;
          unitPricePaisa: number;
          origQty: number;
          currQty: number;
        }> = [];

        for (const oid of orderIds) {
          const ord = db
            .prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ? AND session_id = ?')
            .get(oid, restaurantId, sessionId) as Record<string, unknown> | undefined;

          if (!ord) {
            throw new Error('নির্বাচিত অর্ডারটি এই টেবিল সেশনের নয় / Order does not belong to this active table session');
          }
          if (ord.bill_id) {
            throw new Error(`অর্ডার #${ord.order_number} ইতিমধ্যে বিল করা হয়েছে / Order #${ord.order_number} is already billed`);
          }

          const oItems = db
            .prepare('SELECT * FROM order_items WHERE order_id = ?')
            .all(oid) as Array<Record<string, unknown>>;

          for (const it of oItems) {
            const unit = Number(it.unit_price_paisa);
            const origQ = Number(it.original_quantity);
            const currQ = Number(it.current_quantity);
            originalTotalPaisa += unit * origQ;
            subtotalPaisa += unit * currQ;
            collectedItems.push({
              orderId: oid,
              orderItemId: String(it.id),
              nameBn: String(it.item_name_bn),
              nameEn: String(it.item_name_en),
              unitPricePaisa: unit,
              origQty: origQ,
              currQty: currQ,
            });
          }
        }

        const discountPaisa = Math.min(subtotalPaisa, Math.round(discountTaka * 100));
        const finalTotalPaisa = Math.max(0, subtotalPaisa - discountPaisa);
        const paidAmountPaisa = Math.min(finalTotalPaisa, Math.round(paidTaka * 100));
        const dueAmountPaisa = Math.max(0, finalTotalPaisa - paidAmountPaisa);

        if (dueAmountPaisa > 0 && !dueNote) {
          throw new Error('বাকি থাকলে অবশ্যই বাকির কারণ/নোট লিখতে হবে / A due reason/note is required when balance remains unpaid');
        }

        const paymentStatus: PaymentStatus =
          dueAmountPaisa === 0 ? 'paid' : paidAmountPaisa > 0 ? 'partial' : 'unpaid';

        const maxBill = db
          .prepare('SELECT COALESCE(MAX(bill_number), 1000) AS max_num FROM bills WHERE restaurant_id = ?')
          .get(restaurantId) as {max_num: number};
        const billNumber = Number(maxBill.max_num) + 1;
        createdBillId = newId();
        const now = nowIso();

        db.prepare(
          `INSERT INTO bills (id, restaurant_id, table_id, session_id, bill_number, original_total_paisa, discount_paisa, final_total_paisa, paid_amount_paisa, due_amount_paisa, payment_status, due_note, created_by_user_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          createdBillId,
          restaurantId,
          tableId,
          sessionId,
          billNumber,
          originalTotalPaisa,
          discountPaisa,
          finalTotalPaisa,
          paidAmountPaisa,
          dueAmountPaisa,
          paymentStatus,
          dueNote,
          actor.id,
          now
        );

        const insertBillItem = db.prepare(
          `INSERT INTO bill_items (id, restaurant_id, bill_id, order_id, order_item_id, item_name_bn, item_name_en, unit_price_paisa, original_quantity, billed_quantity, line_total_paisa)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        for (const ci of collectedItems) {
          insertBillItem.run(
            newId(),
            restaurantId,
            createdBillId,
            ci.orderId,
            ci.orderItemId,
            ci.nameBn,
            ci.nameEn,
            ci.unitPricePaisa,
            ci.origQty,
            ci.currQty,
            ci.unitPricePaisa * ci.currQty
          );
        }

        const markOrderBilled = db.prepare('UPDATE orders SET bill_id = ?, updated_at = ? WHERE id = ?');
        for (const oid of orderIds) {
          markOrderBilled.run(createdBillId, now, oid);
        }

        if (paidAmountPaisa > 0) {
          db.prepare(
            `INSERT INTO payments (id, restaurant_id, bill_id, direct_sale_id, amount_paisa, method, collected_by_user_id, note, idempotency_key, collected_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
          ).run(newId(), restaurantId, createdBillId, paidAmountPaisa, paymentMethod, actor.id, dueNote, idempotencyKey, now);
        }

        if (dueAmountPaisa > 0) {
          db.prepare(
            `INSERT INTO due_records (id, restaurant_id, bill_id, direct_sale_id, customer_label, due_amount_paisa, reason, status, recorded_by_user_id, created_at, updated_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, 'open', ?, ?, ?)`
          ).run(newId(), restaurantId, createdBillId, String(table.display_name), dueAmountPaisa, dueNote, actor.id, now, now);
        }

        writeAuditLog({
          restaurantId,
          actorUserId: actor.id,
          action: 'bill_generated',
          entityType: 'bill',
          entityId: createdBillId,
          metadata: {billNumber, finalTotalPaisa, paidAmountPaisa, dueAmountPaisa, paymentStatus},
        });
      });

      broadcastToRestaurant(restaurantId, 'bill:created', {billId: createdBillId});
      broadcastToRestaurant(restaurantId, 'table:updated', {tableId});

      const hydrated = hydrateBills(restaurantId, 10).find((b) => b.id === createdBillId);
      res.status(201).json({ok: true, bill: hydrated});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Bill creation failed'});
    }
  });

  // Record Additional / Split Payment on an Existing Bill
  router.post(
    '/restaurants/:restaurantId/bills/:billId/payments',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      try {
        const restaurantId = String(req.params.restaurantId);
        const billId = String(req.params.billId);
        if (!verifyTenantRole(req, res, restaurantId, ['waiter', 'owner'])) return;

        const collector = req.authUser!;
        const amountTaka = Number(req.body.amountTaka ?? 0);
        const method = (['cash', 'bkash', 'nagad', 'card', 'other'].includes(req.body.method)
          ? req.body.method
          : 'cash') as PaymentMethod;
        const dueNote = String(req.body.dueNote ?? '').trim();
        const idempotencyKey = String(req.body.idempotencyKey ?? '').trim() || newId();

        if (Number.isNaN(amountTaka) || amountTaka <= 0) {
          res.status(400).json({error: 'সঠিক টাকার পরিমাণ দিন / Enter a valid payment amount'});
          return;
        }

        const existingPay = db
          .prepare('SELECT id FROM payments WHERE restaurant_id = ? AND idempotency_key = ?')
          .get(restaurantId, idempotencyKey);
        if (existingPay) {
          const bill = hydrateBills(restaurantId, 30).find((b) => b.id === billId);
          res.json({ok: true, bill, deduplicated: true});
          return;
        }

        runTransaction(() => {
          const bill = db
            .prepare('SELECT * FROM bills WHERE id = ? AND restaurant_id = ?')
            .get(billId, restaurantId) as Record<string, unknown> | undefined;

          if (!bill) throw new Error('Bill not found');

          const currentDue = Number(bill.due_amount_paisa);
          if (currentDue <= 0) {
            throw new Error('এই বিলটি ইতিমধ্যে সম্পূর্ণ পরিশোধিত / This bill is already paid in full');
          }

          const payPaisa = Math.min(currentDue, Math.round(amountTaka * 100));
          const nextPaid = Number(bill.paid_amount_paisa) + payPaisa;
          const nextDue = Math.max(0, Number(bill.final_total_paisa) - nextPaid);
          const nextStatus: PaymentStatus = nextDue === 0 ? 'paid' : 'partial';

          if (nextDue > 0 && !dueNote && !bill.due_note) {
            throw new Error('বাকি থাকলে অবশ্যই বাকির কারণ লিখুন / Provide a due reason for the remaining balance');
          }

          const finalNote = dueNote || String(bill.due_note ?? '');
          const now = nowIso();

          db.prepare(
            `INSERT INTO payments (id, restaurant_id, bill_id, direct_sale_id, amount_paisa, method, collected_by_user_id, note, idempotency_key, collected_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
          ).run(newId(), restaurantId, billId, payPaisa, method, collector.id, finalNote, idempotencyKey, now);

          db.prepare(
            'UPDATE bills SET paid_amount_paisa = ?, due_amount_paisa = ?, payment_status = ?, due_note = ? WHERE id = ?'
          ).run(nextPaid, nextDue, nextStatus, finalNote, billId);

          db.prepare(
            `UPDATE due_records
             SET due_amount_paisa = ?, reason = ?, status = ?, updated_at = ?
             WHERE bill_id = ? AND restaurant_id = ?`
          ).run(nextDue, finalNote, nextDue === 0 ? 'settled' : 'open', now, billId, restaurantId);

          writeAuditLog({
            restaurantId,
            actorUserId: collector.id,
            action: 'payment_collected',
            entityType: 'bill',
            entityId: billId,
            metadata: {payPaisa, method, nextDue, nextStatus},
          });
        });

        broadcastToRestaurant(restaurantId, 'payment:created', {billId});
        const updatedBill = hydrateBills(restaurantId, 50).find((b) => b.id === billId);
        res.json({ok: true, bill: updatedBill});
      } catch (err) {
        res.status(400).json({error: err instanceof Error ? err.message : 'Payment recording failed'});
      }
    }
  );

  // Close Active Table Session ("টেবিল খালি / TABLE IS EMPTY NOW")
  router.post(
    '/restaurants/:restaurantId/tables/:tableId/close-session',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      try {
        const restaurantId = String(req.params.restaurantId);
        const tableId = String(req.params.tableId);
        if (!verifyTenantRole(req, res, restaurantId, ['waiter', 'owner'])) return;

        const actor = req.authUser!;

        runTransaction(() => {
          const table = db
            .prepare('SELECT * FROM restaurant_tables WHERE id = ? AND restaurant_id = ?')
            .get(tableId, restaurantId) as Record<string, unknown> | undefined;

          if (!table || !table.current_session_id) {
            throw new Error('এই টেবিলটি ইতিমধ্যে খালি আছে / This table is already available');
          }

          const sessionId = String(table.current_session_id);
          const unbilled = db
            .prepare(
              `SELECT COUNT(*) AS cnt FROM orders
               WHERE restaurant_id = ? AND session_id = ? AND bill_id IS NULL AND status != 'cancelled'`
            )
            .get(restaurantId, sessionId) as {cnt: number};

          if (unbilled.cnt > 0) {
            throw new Error(
              'বিল করা হয়নি এমন অর্ডার থাকায় টেবিল খালি করা যাবে না। আগে বিল তৈরি করুন / Cannot close table while unbilled orders remain.'
            );
          }

          const now = nowIso();
          db.prepare(
            "UPDATE table_sessions SET status = 'closed', closed_by_user_id = ?, closed_at = ? WHERE id = ?"
          ).run(actor.id, now, sessionId);

          db.prepare('UPDATE restaurant_tables SET current_session_id = NULL WHERE id = ?').run(tableId);

          writeAuditLog({
            restaurantId,
            actorUserId: actor.id,
            action: 'table_session_closed',
            entityType: 'table_session',
            entityId: sessionId,
            metadata: {tableId, tableNumber: table.table_number},
          });
        });

        broadcastToRestaurant(restaurantId, 'table:updated', {tableId});
        res.json({ok: true});
      } catch (err) {
        res.status(400).json({error: err instanceof Error ? err.message : 'Failed to close table session'});
      }
    }
  );

  // ============================================================================
  // 7. OWNER DIRECT SALES (SEPARATE FROM WAITER ORDERING)
  // ============================================================================
  router.post('/restaurants/:restaurantId/direct-sales', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const restaurantId = String(req.params.restaurantId);
      if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

      const owner = req.authUser!;
      const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
      const paidTaka = Math.max(0, Number(req.body.paidTaka ?? 0));
      const paymentMethod = (['cash', 'bkash', 'nagad', 'card', 'other'].includes(req.body.paymentMethod)
        ? req.body.paymentMethod
        : 'cash') as PaymentMethod;
      const dueReason = String(req.body.dueReason ?? '').trim();
      const note = String(req.body.note ?? '').trim();
      const idempotencyKey = String(req.body.idempotencyKey ?? '').trim() || newId();

      if (rawItems.length === 0) {
        res.status(400).json({error: 'কমপক্ষে ১টি বিক্রয় আইটেম বা বিবরণ যোগ করুন / Add at least one sale item'});
        return;
      }

      const items: DirectSaleItem[] = rawItems.map((it: Record<string, unknown>) => {
        const qty = Math.max(1, Math.floor(Number(it.quantity ?? 1)));
        const unitPricePaisa = Math.max(0, Math.round(Number(it.unitPriceTaka ?? 0) * 100));
        const descBn = String(it.descriptionBn || it.descriptionEn || '').trim();
        const descEn = String(it.descriptionEn || it.descriptionBn || '').trim();
        if (!descBn && !descEn) {
          throw new Error('আইটেমের বিবরণ লিখুন / Enter item description');
        }
        return {
          descriptionBn: descBn,
          descriptionEn: descEn,
          quantity: qty,
          unitPricePaisa,
          lineTotalPaisa: qty * unitPricePaisa,
        };
      });

      const totalPaisa = items.reduce((acc, i) => acc + i.lineTotalPaisa, 0);
      const paidAmountPaisa = Math.min(totalPaisa, Math.round(paidTaka * 100));
      const dueAmountPaisa = Math.max(0, totalPaisa - paidAmountPaisa);

      if (dueAmountPaisa > 0 && !dueReason) {
        res.status(400).json({error: 'বাকি থাকলে অবশ্যই বাকির কারণ লিখতে হবে / Enter a due reason when unpaid balance remains'});
        return;
      }

      let saleId = '';
      runTransaction(() => {
        const maxSale = db
          .prepare('SELECT COALESCE(MAX(sale_number), 500) AS max_num FROM direct_sales WHERE restaurant_id = ?')
          .get(restaurantId) as {max_num: number};
        const saleNumber = Number(maxSale.max_num) + 1;
        saleId = newId();
        const now = nowIso();

        db.prepare(
          `INSERT INTO direct_sales (id, restaurant_id, sale_number, items_json, total_paisa, paid_amount_paisa, due_amount_paisa, payment_method, due_reason, note, created_by_user_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          saleId,
          restaurantId,
          saleNumber,
          JSON.stringify(items),
          totalPaisa,
          paidAmountPaisa,
          dueAmountPaisa,
          paymentMethod,
          dueReason,
          note,
          owner.id,
          now
        );

        if (paidAmountPaisa > 0) {
          db.prepare(
            `INSERT INTO payments (id, restaurant_id, bill_id, direct_sale_id, amount_paisa, method, collected_by_user_id, note, idempotency_key, collected_at)
             VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
          ).run(newId(), restaurantId, saleId, paidAmountPaisa, paymentMethod, owner.id, 'Owner Direct Sale', idempotencyKey, now);
        }

        if (dueAmountPaisa > 0) {
          db.prepare(
            `INSERT INTO due_records (id, restaurant_id, bill_id, direct_sale_id, customer_label, due_amount_paisa, reason, status, recorded_by_user_id, created_at, updated_at)
             VALUES (?, ?, NULL, ?, 'Direct Counter Customer', ?, ?, 'open', ?, ?, ?)`
          ).run(newId(), restaurantId, saleId, dueAmountPaisa, dueReason, owner.id, now, now);
        }

        writeAuditLog({
          restaurantId,
          actorUserId: owner.id,
          action: 'direct_sale_recorded',
          entityType: 'direct_sale',
          entityId: saleId,
          metadata: {saleNumber, totalPaisa, paidAmountPaisa, dueAmountPaisa},
        });
      });

      broadcastToRestaurant(restaurantId, 'payment:created', {directSaleId: saleId});
      res.status(201).json({ok: true, saleId});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Direct sale failed'});
    }
  });

  // ============================================================================
  // 8. FINANCIAL REPORTS, EMPLOYEE ATTRIBUTION & DATA EXPORT
  // ============================================================================
  router.get('/restaurants/:restaurantId/reports', requireAuth, (req: AuthedRequest, res: Response) => {
    const restaurantId = String(req.params.restaurantId);
    if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

    const preset = String(req.query.preset ?? 'today');
    const waiterFilter = String(req.query.waiterId ?? '');
    const tableFilter = String(req.query.tableId ?? '');
    const paymentStatusFilter = String(req.query.paymentStatus ?? '');

    const todayStr = dhakaDateString();
    const todayDate = new Date(`${todayStr}T00:00:00Z`);

    const shiftDays = (days: number): string => {
      const d = new Date(todayDate);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };

    let startDay = todayStr;
    let endDay = todayStr;

    if (preset === 'yesterday') {
      startDay = shiftDays(-1);
      endDay = startDay;
    } else if (preset === 'last7') {
      startDay = shiftDays(-6);
      endDay = todayStr;
    } else if (preset === 'month') {
      startDay = `${todayStr.slice(0, 7)}-01`;
      endDay = todayStr;
    } else if (preset === 'custom') {
      startDay = String(req.query.startDate || todayStr);
      endDay = String(req.query.endDate || todayStr);
    }

    const inRange = (iso: string): boolean => {
      const d = dhakaDateString(iso);
      return d >= startDay && d <= endDay;
    };

    // Hydrate all restaurant bills and filter accurately in Asia/Dhaka date range
    const allBills = hydrateBills(restaurantId, 500).filter((b) => {
      if (!inRange(b.createdAt)) return false;
      if (tableFilter && b.tableId !== tableFilter) return false;
      if (paymentStatusFilter && b.paymentStatus !== paymentStatusFilter) return false;
      if (waiterFilter) {
        const collectedByWaiter = b.payments.some((p) => p.collectedByUserId === waiterFilter);
        const createdBill = b.createdByUserId === waiterFilter;
        if (!collectedByWaiter && !createdBill) return false;
      }
      return true;
    });

    const directSalesRows = (
      db
        .prepare(
          `SELECT d.*, u.full_name AS created_by_name
           FROM direct_sales d
           JOIN user_profiles u ON u.id = d.created_by_user_id
           WHERE d.restaurant_id = ?
           ORDER BY d.created_at DESC`
        )
        .all(restaurantId) as Array<Record<string, unknown>>
    )
      .filter((d) => inRange(String(d.created_at)))
      .filter((d) => !tableFilter)
      .filter((d) => {
        if (!paymentStatusFilter) return true;
        const due = Number(d.due_amount_paisa);
        const paid = Number(d.paid_amount_paisa);
        const st: PaymentStatus = due === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
        return st === paymentStatusFilter;
      })
      .map(
        (d): DirectSaleRecord => ({
          id: String(d.id),
          restaurantId: String(d.restaurant_id),
          saleNumber: Number(d.sale_number),
          items: JSON.parse(String(d.items_json || '[]')) as DirectSaleItem[],
          totalPaisa: Number(d.total_paisa),
          paidAmountPaisa: Number(d.paid_amount_paisa),
          dueAmountPaisa: Number(d.due_amount_paisa),
          paymentMethod: String(d.payment_method) as PaymentMethod,
          dueReason: String(d.due_reason ?? ''),
          note: String(d.note ?? ''),
          createdByUserId: String(d.created_by_user_id),
          createdByName: String(d.created_by_name),
          createdAt: String(d.created_at),
        })
      );

    // Payments in date range (strictly attributed to payment collector!)
    const paymentRows = (
      db
        .prepare(
          `SELECT p.*, u.full_name AS collector_name,
                  COALESCE(m.role, 'owner') AS collector_role,
                  b.table_id
           FROM payments p
           JOIN user_profiles u ON u.id = p.collected_by_user_id
           LEFT JOIN restaurant_memberships m ON m.restaurant_id = p.restaurant_id AND m.user_id = p.collected_by_user_id
           LEFT JOIN bills b ON b.id = p.bill_id
           WHERE p.restaurant_id = ?`
        )
        .all(restaurantId) as Array<Record<string, unknown>>
    ).filter((p) => {
      if (!inRange(String(p.collected_at))) return false;
      if (waiterFilter && String(p.collected_by_user_id) !== waiterFilter) return false;
      if (tableFilter && String(p.table_id ?? '') !== tableFilter) return false;
      return true;
    });

    const collectorMap = new Map<
      string,
      {
        userId: string;
        fullName: string;
        role: string;
        isDirectOwnerSale: boolean;
        collectedPaisa: number;
        paymentCount: number;
        billIdSet: Set<string>;
      }
    >();

    for (const p of paymentRows) {
      const isDirect = Boolean(p.direct_sale_id);
      const uid = String(p.collected_by_user_id);
      const key = isDirect ? `${uid}:direct` : `${uid}:table`;
      const existing = collectorMap.get(key) ?? {
        userId: uid,
        fullName: String(p.collector_name),
        role: String(p.collector_role),
        isDirectOwnerSale: isDirect,
        collectedPaisa: 0,
        paymentCount: 0,
        billIdSet: new Set<string>(),
      };
      existing.collectedPaisa += Number(p.amount_paisa);
      existing.paymentCount += 1;
      if (p.bill_id) existing.billIdSet.add(String(p.bill_id));
      collectorMap.set(key, existing);
    }

    // Separate report: Orders grouped by original creating employee
    const ordersInRange = (
      db
        .prepare(
          `SELECT o.id, o.created_by_user_id, o.table_id, o.created_at, u.full_name,
                  COALESCE(m.role, 'waiter') AS creator_role,
                  COALESCE((SELECT SUM(oi.current_quantity * oi.unit_price_paisa) FROM order_items oi WHERE oi.order_id = o.id), 0) AS order_value_paisa
           FROM orders o
           JOIN user_profiles u ON u.id = o.created_by_user_id
           LEFT JOIN restaurant_memberships m ON m.restaurant_id = o.restaurant_id AND m.user_id = o.created_by_user_id
           WHERE o.restaurant_id = ? AND o.status != 'cancelled'`
        )
        .all(restaurantId) as Array<Record<string, unknown>>
    ).filter((o) => {
      if (!inRange(String(o.created_at))) return false;
      if (waiterFilter && String(o.created_by_user_id) !== waiterFilter) return false;
      if (tableFilter && String(o.table_id) !== tableFilter) return false;
      return true;
    });

    const creatorMap = new Map<
      string,
      {userId: string; fullName: string; role: string; orderCount: number; orderValuePaisa: number}
    >();

    for (const o of ordersInRange) {
      const uid = String(o.created_by_user_id);
      const existing = creatorMap.get(uid) ?? {
        userId: uid,
        fullName: String(o.full_name),
        role: String(o.creator_role),
        orderCount: 0,
        orderValuePaisa: 0,
      };
      existing.orderCount += 1;
      existing.orderValuePaisa += Number(o.order_value_paisa);
      creatorMap.set(uid, existing);
    }

    const tableBilledPaisa = allBills.reduce((acc, b) => acc + b.finalTotalPaisa, 0);
    const directSalesPaisa = waiterFilter
      ? 0
      : directSalesRows.reduce((acc, d) => acc + d.totalPaisa, 0);
    const totalCollectedPaisa = paymentRows.reduce((acc, p) => acc + Number(p.amount_paisa), 0);
    const billDuesPaisa = allBills.reduce((acc, b) => acc + b.dueAmountPaisa, 0);
    const directDuesPaisa = waiterFilter
      ? 0
      : directSalesRows.reduce((acc, d) => acc + d.dueAmountPaisa, 0);

    const report: FinancialReportResponse = {
      summary: {
        tableBilledPaisa,
        directSalesPaisa,
        totalBilledSalesPaisa: tableBilledPaisa + directSalesPaisa,
        totalCollectedPaisa,
        totalOutstandingDuesPaisa: billDuesPaisa + directDuesPaisa,
        orderCount: ordersInRange.length,
        billCount: allBills.length,
        directSaleCount: waiterFilter ? 0 : directSalesRows.length,
      },
      collectorBreakdown: Array.from(collectorMap.values())
        .map((c) => ({
          userId: c.userId,
          fullName: c.fullName,
          role: c.role,
          isDirectOwnerSale: c.isDirectOwnerSale,
          collectedPaisa: c.collectedPaisa,
          paymentCount: c.paymentCount,
          billIds: Array.from(c.billIdSet),
        }))
        .sort((a, b) => b.collectedPaisa - a.collectedPaisa),
      orderCreatorBreakdown: Array.from(creatorMap.values()).sort((a, b) => b.orderCount - a.orderCount),
      bills: allBills,
      directSales: waiterFilter ? [] : directSalesRows,
    };

    res.json(report);
  });

  router.get('/restaurants/:restaurantId/export', requireAuth, (req: AuthedRequest, res: Response) => {
    const restaurantId = String(req.params.restaurantId);
    if (!verifyTenantRole(req, res, restaurantId, ['owner'])) return;

    const restaurant = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId);
    const categories = db.prepare('SELECT * FROM menu_categories WHERE restaurant_id = ?').all(restaurantId);
    const menuItems = db.prepare('SELECT * FROM menu_items WHERE restaurant_id = ?').all(restaurantId);
    const tables = db.prepare('SELECT * FROM restaurant_tables WHERE restaurant_id = ?').all(restaurantId);
    const orders = hydrateOrders(restaurantId, '', []);
    const bills = hydrateBills(restaurantId, 1000);
    const directSales = db.prepare('SELECT * FROM direct_sales WHERE restaurant_id = ?').all(restaurantId);
    const dueRecords = db.prepare('SELECT * FROM due_records WHERE restaurant_id = ?').all(restaurantId);

    writeAuditLog({
      restaurantId,
      actorUserId: req.authUser!.id,
      action: 'restaurant_data_exported',
      entityType: 'restaurant',
      entityId: restaurantId,
    });

    res.json({
      exportedAt: nowIso(),
      timezone: 'Asia/Dhaka',
      restaurant,
      categories,
      menuItems,
      tables,
      orders,
      bills,
      directSales,
      dueRecords,
    });
  });

  return router;
}
