export type StaffRole = 'owner' | 'waiter' | 'chef';
export type LanguageMode = 'bn_en' | 'bn' | 'en';
export type MenuTemplateSlug =
  | 'classic'
  | 'modern_cards'
  | 'minimal'
  | 'premium_dark'
  | 'bengali_heritage';

export type OrderStatus = 'new' | 'preparing' | 'ready' | 'picked_up' | 'cancelled';
export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'card' | 'other';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid';
export type RestaurantStatus = 'active' | 'inactive' | 'suspended';

export interface UserProfile {
  id: string;
  phone: string;
  fullName: string;
  isPlatformAdmin: boolean;
  isActive: boolean;
}

export interface WorkspaceMembership {
  membershipId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  restaurantStatus: RestaurantStatus;
  role: StaffRole;
  shortAddress: string;
  avatarUrl: string | null;
  status: 'active' | 'inactive';
}

export interface AuthSessionResponse {
  token: string;
  user: UserProfile;
  memberships: WorkspaceMembership[];
}

export interface AuthStatusResponse {
  needsBootstrap: boolean;
  envAdminConfigured: boolean;
  demoAccounts: Array<{
    labelBn: string;
    labelEn: string;
    phone: string;
    role: string;
  }>;
  demoMenuSlug: string | null;
}

export interface MenuTemplateInfo {
  slug: MenuTemplateSlug;
  nameEn: string;
  nameBn: string;
  descriptionEn: string;
  descriptionBn: string;
}

export interface RestaurantRecord {
  id: string;
  slug: string;
  name: string;
  contactPhone: string;
  address: string;
  monthlyFeePaisa: number;
  activeTemplateSlug: MenuTemplateSlug;
  timezone: string;
  status: RestaurantStatus;
  qrStyleVersion: number;
  createdAt: string;
  ownerName?: string;
  ownerPhone?: string;
  ownerUserId?: string;
}

export interface SubscriptionRecord {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  periodMonth: string;
  amountPaisa: number;
  status: 'paid' | 'due' | 'waived';
  note: string;
  createdAt: string;
}

export interface EmployeeRecord {
  membershipId: string;
  userId: string;
  fullName: string;
  phone: string;
  role: StaffRole;
  shortAddress: string;
  avatarUrl: string | null;
  status: 'active' | 'inactive';
  createdAt: string;
}

export interface MenuCategory {
  id: string;
  restaurantId: string;
  nameBn: string;
  nameEn: string;
  sortOrder: number;
  isActive: boolean;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  nameBn: string;
  nameEn: string;
  descriptionBn: string;
  descriptionEn: string;
  pricePaisa: number;
  imageUrl: string | null;
  artworkKey: string;
  isAvailable: boolean;
  isArchived: boolean;
  sortOrder: number;
}

export interface RestaurantTable {
  id: string;
  restaurantId: string;
  tableNumber: string;
  displayName: string;
  capacity: number;
  isActive: boolean;
  currentSessionId: string | null;
  sessionOpenedAt: string | null;
  activeOrderCount: number;
  unbilledOrderCount: number;
  readyOrderCount: number;
}

export interface OrderItemAdjustmentRecord {
  id: string;
  orderId: string;
  orderItemId: string;
  itemNameBn: string;
  itemNameEn: string;
  previousQty: number;
  newQty: number;
  reason: string;
  wasAlreadyServed: boolean;
  adjustedByName: string;
  createdAt: string;
}

export interface OrderItemRecord {
  id: string;
  orderId: string;
  menuItemId: string;
  itemNameBn: string;
  itemNameEn: string;
  unitPricePaisa: number;
  originalQuantity: number;
  currentQuantity: number;
  customizations: string[];
  customNote: string;
}

export interface OrderRecord {
  id: string;
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  sessionId: string;
  orderNumber: number;
  status: OrderStatus;
  createdByUserId: string;
  createdByName: string;
  pickedUpByUserId: string | null;
  pickedUpByName: string | null;
  pickedUpAt: string | null;
  billId: string | null;
  hasKitchenModification: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItemRecord[];
  adjustments: OrderItemAdjustmentRecord[];
}

export interface PaymentRecord {
  id: string;
  billId: string | null;
  directSaleId: string | null;
  amountPaisa: number;
  method: PaymentMethod;
  collectedByUserId: string;
  collectedByName: string;
  note: string;
  collectedAt: string;
}

export interface BillItemRecord {
  id: string;
  orderId: string;
  orderNumber: number;
  orderItemId: string;
  itemNameBn: string;
  itemNameEn: string;
  unitPricePaisa: number;
  originalQuantity: number;
  billedQuantity: number;
  lineTotalPaisa: number;
}

export interface BillRecord {
  id: string;
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  sessionId: string;
  billNumber: number;
  originalTotalPaisa: number;
  discountPaisa: number;
  finalTotalPaisa: number;
  paidAmountPaisa: number;
  dueAmountPaisa: number;
  paymentStatus: PaymentStatus;
  dueNote: string;
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
  orderNumbers: number[];
  originalWaiters: string[];
  pickupWaiters: string[];
  items: BillItemRecord[];
  payments: PaymentRecord[];
  adjustments: OrderItemAdjustmentRecord[];
}

export interface DirectSaleItem {
  descriptionBn: string;
  descriptionEn: string;
  quantity: number;
  unitPricePaisa: number;
  lineTotalPaisa: number;
}

export interface DirectSaleRecord {
  id: string;
  restaurantId: string;
  saleNumber: number;
  items: DirectSaleItem[];
  totalPaisa: number;
  paidAmountPaisa: number;
  dueAmountPaisa: number;
  paymentMethod: PaymentMethod;
  dueReason: string;
  note: string;
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  restaurantId: string;
  orderId: string | null;
  orderNumber: number | null;
  tableNumber: string | null;
  type: 'order_ready' | 'order_modified' | 'order_new';
  titleBn: string;
  titleEn: string;
  targetRole: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  restaurantId: string | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface RestaurantBootstrapData {
  restaurant: RestaurantRecord;
  templates: MenuTemplateInfo[];
  tables: RestaurantTable[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  activeOrders: OrderRecord[];
  recentBills: BillRecord[];
  directSales: DirectSaleRecord[];
  notifications: NotificationRecord[];
  employees: EmployeeRecord[];
  todaySummary: {
    billedSalesPaisa: number;
    directSalesPaisa: number;
    totalSalesPaisa: number;
    collectedPaisa: number;
    outstandingDuesPaisa: number;
    totalOrders: number;
    occupiedTables: number;
    totalTables: number;
  };
}

export interface FinancialReportResponse {
  summary: {
    tableBilledPaisa: number;
    directSalesPaisa: number;
    totalBilledSalesPaisa: number;
    totalCollectedPaisa: number;
    totalOutstandingDuesPaisa: number;
    orderCount: number;
    billCount: number;
    directSaleCount: number;
  };
  collectorBreakdown: Array<{
    userId: string;
    fullName: string;
    role: string;
    isDirectOwnerSale: boolean;
    collectedPaisa: number;
    paymentCount: number;
    billIds: string[];
  }>;
  orderCreatorBreakdown: Array<{
    userId: string;
    fullName: string;
    role: string;
    orderCount: number;
    orderValuePaisa: number;
  }>;
  bills: BillRecord[];
  directSales: DirectSaleRecord[];
}

export interface PublicMenuPayload {
  restaurant: {
    name: string;
    slug: string;
    contactPhone: string;
    address: string;
    activeTemplateSlug: MenuTemplateSlug;
  };
  categories: MenuCategory[];
  items: MenuItem[];
}
