import {
  BarChart3,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Home,
  ImagePlus,
  KeyRound,
  LayoutGrid,
  Palette,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useState} from 'react';
import {useRealtime} from '../../hooks/useRealtime.ts';
import {apiFetch} from '../../lib/api.ts';
import {compressImageToDataUrl, formatBdt, formatDhakaTime, paisaToTaka} from '../../lib/format.ts';
import {bi, primaryText} from '../../lib/i18n.ts';
import type {
  EmployeeRecord,
  LanguageMode,
  MenuCategory,
  MenuItem,
  MenuTemplateSlug,
  RestaurantBootstrapData,
  RestaurantTable,
} from '../../types.ts';
import {DishArtwork} from '../common/DishArtwork.tsx';
import {MenuTemplateRenderer} from '../menu/PublicMenuView.tsx';
import {
  OwnerDirectSalesView,
  OwnerQrAndSettingsView,
  OwnerSalesView,
} from './OwnerSalesAndQr.tsx';

type OwnerNavSection =
  | 'home'
  | 'employees'
  | 'menu'
  | 'tables'
  | 'sales'
  | 'direct_sales'
  | 'settings';

interface OwnerDashboardProps {
  restaurantId: string;
  lang: LanguageMode;
  onOpenPublicMenu: (slug: string) => void;
  onWsStatusChange?: (connected: boolean) => void;
}

const ARTWORK_OPTIONS = [
  {id: 'biryani', label: 'Biryani / Polao'},
  {id: 'kebab', label: 'Kebab / Grill'},
  {id: 'curry', label: 'Curry / Fish'},
  {id: 'momo', label: 'Momo / Snacks'},
  {id: 'burger', label: 'Burger / Fast Food'},
  {id: 'drink', label: 'Borhani / Lassi'},
  {id: 'tea', label: 'Chai / Coffee'},
  {id: 'dessert', label: 'Firni / Dessert'},
  {id: 'water', label: 'Water / Beverage'},
];

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  restaurantId,
  lang,
  onOpenPublicMenu,
  onWsStatusChange,
}) => {
  const [data, setData] = useState<RestaurantBootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [section, setSection] = useState<OwnerNavSection>('home');
  const [salesPaymentFilter, setSalesPaymentFilter] = useState<string>('');

  // Employee state
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRoleFilter, setStaffRoleFilter] = useState<'all' | 'waiter' | 'chef'>('all');
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<EmployeeRecord | null>(null);
  const [resetStaffTarget, setResetStaffTarget] = useState<EmployeeRecord | null>(null);
  const [empName, setEmpName] = useState('');
  const [empPhone, setEmpPhone] = useState('+8801');
  const [empRole, setEmpRole] = useState<'waiter' | 'chef'>('waiter');
  const [empAddress, setEmpAddress] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empAvatar, setEmpAvatar] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Menu Management state
  const [menuSubTab, setMenuSubTab] = useState<'items' | 'categories' | 'templates'>('items');
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemCatId, setItemCatId] = useState('');
  const [itemNameBn, setItemNameBn] = useState('');
  const [itemNameEn, setItemNameEn] = useState('');
  const [itemDescBn, setItemDescBn] = useState('');
  const [itemDescEn, setItemDescEn] = useState('');
  const [itemPriceTaka, setItemPriceTaka] = useState('');
  const [itemArtwork, setItemArtwork] = useState('biryani');
  const [itemImageUrl, setItemImageUrl] = useState<string | null>(null);
  const [itemSortOrder, setItemSortOrder] = useState('10');
  const [showArchivedItems, setShowArchivedItems] = useState(false);

  // Category modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState<MenuCategory | null>(null);
  const [catNameBn, setCatNameBn] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catSortOrder, setCatSortOrder] = useState('1');

  // Template preview state
  const [previewTemplateSlug, setPreviewTemplateSlug] = useState<MenuTemplateSlug>('modern_cards');

  // Table management state
  const [showTableModal, setShowTableModal] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [tableNum, setTableNum] = useState('');
  const [tableDisplayName, setTableDisplayName] = useState('');
  const [tableCapacity, setTableCapacity] = useState('4');
  const [inspectTable, setInspectTable] = useState<RestaurantTable | null>(null);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await apiFetch<RestaurantBootstrapData>(
        `/api/restaurants/${restaurantId}/bootstrap`
      );
      setData(res);
      setPreviewTemplateSlug(res.restaurant.activeTemplateSlug);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load owner dashboard');
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const {wsConnected} = useRealtime(restaurantId, () => {
    loadBootstrap();
  });

  useEffect(() => {
    onWsStatusChange?.(wsConnected);
  }, [wsConnected, onWsStatusChange]);

  // Staff handlers
  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (editingStaff) {
        await apiFetch(`/api/restaurants/${restaurantId}/employees/${editingStaff.membershipId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: empName,
            phone: empPhone,
            role: empRole,
            shortAddress: empAddress,
            avatarUrl: empAvatar,
          }),
        });
        setNotice(bi(lang, 'কর্মীর তথ্য আপডেট হয়েছে', 'Employee profile updated'));
      } else {
        await apiFetch(`/api/restaurants/${restaurantId}/employees`, {
          method: 'POST',
          body: JSON.stringify({
            fullName: empName,
            phone: empPhone,
            role: empRole,
            shortAddress: empAddress,
            password: empPassword,
            avatarUrl: empAvatar,
          }),
        });
        setNotice(bi(lang, 'নতুন কর্মী যোগ করা হয়েছে', 'New employee created'));
      }
      setShowStaffModal(false);
      setEditingStaff(null);
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Employee save failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleEmployeeStatus = async (emp: EmployeeRecord) => {
    const next = emp.status === 'active' ? 'inactive' : 'active';
    try {
      await apiFetch(`/api/restaurants/${restaurantId}/employees/${emp.membershipId}`, {
        method: 'PATCH',
        body: JSON.stringify({status: next}),
      });
      setNotice(
        next === 'active'
          ? bi(lang, `${emp.fullName} সক্রিয় করা হয়েছে`, `${emp.fullName} activated`)
          : bi(lang, `${emp.fullName} নিষ্ক্রিয় করা হয়েছে`, `${emp.fullName} deactivated`)
      );
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleResetStaffPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetStaffTarget) return;
    setSubmitting(true);
    try {
      await apiFetch(
        `/api/restaurants/${restaurantId}/employees/${resetStaffTarget.membershipId}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({newPassword: empPassword}),
        }
      );
      setResetStaffTarget(null);
      setEmpPassword('');
      setNotice(bi(lang, 'কর্মীর পাসওয়ার্ড রিসেট সম্পন্ন হয়েছে', 'Employee password reset complete'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Menu Item & Category handlers
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingCat) {
        await apiFetch(`/api/restaurants/${restaurantId}/categories/${editingCat.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nameBn: catNameBn,
            nameEn: catNameEn,
            sortOrder: Number(catSortOrder || 1),
          }),
        });
      } else {
        await apiFetch(`/api/restaurants/${restaurantId}/categories`, {
          method: 'POST',
          body: JSON.stringify({
            nameBn: catNameBn,
            nameEn: catNameEn,
            sortOrder: Number(catSortOrder || 1),
          }),
        });
      }
      setShowCatModal(false);
      setEditingCat(null);
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Category save failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        categoryId: itemCatId,
        nameBn: itemNameBn,
        nameEn: itemNameEn,
        descriptionBn: itemDescBn,
        descriptionEn: itemDescEn,
        priceTaka: Number(itemPriceTaka || 0),
        artworkKey: itemArtwork,
        imageUrl: itemImageUrl,
        sortOrder: Number(itemSortOrder || 10),
      };
      if (editingItem) {
        await apiFetch(`/api/restaurants/${restaurantId}/menu-items/${editingItem.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/restaurants/${restaurantId}/menu-items`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowItemModal(false);
      setEditingItem(null);
      setNotice(bi(lang, 'মেনু আইটেম সংরক্ষিত হয়েছে', 'Menu item saved'));
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Menu item save failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishTemplate = async (slug: MenuTemplateSlug) => {
    setSubmitting(true);
    try {
      await apiFetch(`/api/restaurants/${restaurantId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({activeTemplateSlug: slug}),
      });
      setNotice(
        bi(
          lang,
          'নতুন ডিজিটাল মেনু টেমপ্লেট পাবলিশ করা হয়েছে (মেনুর কোনো তথ্য পরিবর্তন হয়নি)',
          'Public menu template published without altering menu records'
        )
      );
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish template');
    } finally {
      setSubmitting(false);
    }
  };

  // Table handlers
  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingTable) {
        await apiFetch(`/api/restaurants/${restaurantId}/tables/${editingTable.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            tableNumber: tableNum,
            displayName: tableDisplayName || `টেবিল ${tableNum} / Table ${tableNum}`,
            capacity: Number(tableCapacity || 4),
          }),
        });
      } else {
        await apiFetch(`/api/restaurants/${restaurantId}/tables`, {
          method: 'POST',
          body: JSON.stringify({
            tableNumber: tableNum,
            displayName: tableDisplayName || `টেবিল ${tableNum} / Table ${tableNum}`,
            capacity: Number(tableCapacity || 4),
          }),
        });
      }
      setShowTableModal(false);
      setEditingTable(null);
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Table save failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="p-12 text-center text-sm text-slate-500">
        {bi(lang, 'মালিক ড্যাশবোর্ড লোড হচ্ছে...', 'Loading Owner Dashboard...')}
      </div>
    );
  }

  const navItems: Array<{id: OwnerNavSection; bn: string; en: string; icon: React.ReactNode}> = [
    {id: 'home', bn: 'হোম', en: 'Home', icon: <Home className="w-4 h-4" />},
    {id: 'employees', bn: 'কর্মীবৃন্দ', en: 'Employees', icon: <Users className="w-4 h-4" />},
    {id: 'menu', bn: 'মেনু ও টেমপ্লেট', en: 'Menu', icon: <Utensils className="w-4 h-4" />},
    {id: 'tables', bn: 'টেবিল', en: 'Tables', icon: <LayoutGrid className="w-4 h-4" />},
    {id: 'sales', bn: 'বিক্রয় হিসাব', en: 'Sales', icon: <BarChart3 className="w-4 h-4" />},
    {id: 'direct_sales', bn: 'ডাইরেক্ট সেল', en: 'Direct Sales', icon: <ShoppingBag className="w-4 h-4" />},
    {id: 'settings', bn: 'QR ও সেটিংস', en: 'QR & Settings', icon: <QrCode className="w-4 h-4" />},
  ];

  const filteredEmployees = data.employees.filter((e) => {
    if (staffRoleFilter !== 'all' && e.role !== staffRoleFilter) return false;
    if (!staffSearch.trim()) return true;
    const q = staffSearch.toLowerCase();
    return e.fullName.toLowerCase().includes(q) || e.phone.toLowerCase().includes(q);
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Sidebar + Mobile Horizontal Navigation */}
        <aside className="lg:col-span-3 lg:sticky lg:top-20 no-print">
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-2 lg:pb-0 lg:bg-white lg:p-3 lg:rounded-3xl lg:border lg:border-slate-200">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`min-h-[46px] px-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white lg:bg-transparent border lg:border-0 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.icon}
                  <span>{bi(lang, item.bn, item.en)}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Workspace Content */}
        <div className="lg:col-span-9 space-y-5 min-w-0">
          {notice && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900 flex items-center justify-between no-print">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="px-2 font-bold">
                ✕
              </button>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm font-semibold text-rose-900 flex items-center justify-between no-print">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="px-2 font-bold">
                ✕
              </button>
            </div>
          )}

          {/* =================================================================
              SECTION 1: OWNER HOME (CLICKABLE KPIs + LIVE ACTIVITY)
             ================================================================= */}
          {section === 'home' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">{data.restaurant.name}</h1>
                  <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                    {bi(lang, 'আজকের লাইভ সারাংশ (Asia/Dhaka)', "Today's Live Restaurant Summary (Asia/Dhaka)")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('direct_sales')}
                  className="min-h-[48px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>{bi(lang, 'ডাইরেক্ট সেল রেকর্ড', 'Record Direct Sale')}</span>
                </button>
              </div>

              {/* Clickable KPI Cards */}
              <div className="grid grid-cols-2 xl:grid-cols-5 gap-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setSalesPaymentFilter('');
                    setSection('sales');
                  }}
                  className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-slate-400 transition-colors"
                >
                  <div className="text-xs font-medium text-slate-500">
                    {bi(lang, 'আজকের মোট বিক্রয়', "Today's Billed Sales")}
                  </div>
                  <div className="mt-2 text-xl sm:text-2xl font-extrabold font-num text-slate-900">
                    {formatBdt(data.todaySummary.totalSalesPaisa)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSalesPaymentFilter('');
                    setSection('sales');
                  }}
                  className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-500 transition-colors"
                >
                  <div className="text-xs font-medium text-slate-500">
                    {bi(lang, 'আজকের নগদ/পেমেন্ট জমা', "Today's Collection")}
                  </div>
                  <div className="mt-2 text-xl sm:text-2xl font-extrabold font-num text-emerald-700">
                    {formatBdt(data.todaySummary.collectedPaisa)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSalesPaymentFilter('unpaid');
                    setSection('sales');
                  }}
                  className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-rose-400 transition-colors"
                >
                  <div className="text-xs font-medium text-slate-500">
                    {bi(lang, 'মোট বকেয়া / বাকি', 'Outstanding Dues')}
                  </div>
                  <div className="mt-2 text-xl sm:text-2xl font-extrabold font-num text-rose-700">
                    {formatBdt(data.todaySummary.outstandingDuesPaisa)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSalesPaymentFilter('');
                    setSection('sales');
                  }}
                  className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-slate-400 transition-colors"
                >
                  <div className="text-xs font-medium text-slate-500">
                    {bi(lang, 'আজকের অর্ডার', "Today's Orders")}
                  </div>
                  <div className="mt-2 text-xl sm:text-2xl font-extrabold font-num text-slate-900">
                    {data.todaySummary.totalOrders}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSection('tables')}
                  className="col-span-2 xl:col-span-1 rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-slate-400 transition-colors"
                >
                  <div className="text-xs font-medium text-slate-500">
                    {bi(lang, 'ব্যস্ত টেবিল', 'Occupied Tables')}
                  </div>
                  <div className="mt-2 text-xl sm:text-2xl font-extrabold font-num text-slate-900">
                    {data.todaySummary.occupiedTables} / {data.todaySummary.totalTables}
                  </div>
                </button>
              </div>

              {/* Live Active Orders & Recent Activity */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">
                      {bi(lang, 'চলমান ফ্লোর অর্ডার', 'Active Floor Orders')} ({data.activeOrders.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('tables')}
                      className="text-xs font-bold text-emerald-700 hover:underline"
                    >
                      {bi(lang, 'সব টেবিল', 'View Tables')}
                    </button>
                  </div>

                  {data.activeOrders.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      {bi(lang, 'বর্তমানে কোনো চলমান অর্ডার নেই', 'No active orders right now')}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.activeOrders.slice(0, 6).map((o) => (
                        <div key={o.id} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-bold text-slate-900 font-num">
                              ORDER #{o.orderNumber} · Table {o.tableNumber}
                            </div>
                            <div className="text-slate-500">
                              {o.createdByName} · {formatDhakaTime(o.createdAt)}
                            </div>
                          </div>
                          <span className="font-bold uppercase text-slate-700">{o.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">
                      {bi(lang, 'সাম্প্রতিক বিলসমূহ', 'Recent Bills')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('sales')}
                      className="text-xs font-bold text-emerald-700 hover:underline"
                    >
                      {bi(lang, 'বিস্তারিত হিসাব', 'Full Reports')}
                    </button>
                  </div>

                  {data.recentBills.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      {bi(lang, 'এখনো কোনো বিল তৈরি হয়নি', 'No bills generated yet')}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.recentBills.slice(0, 6).map((b) => (
                        <div key={b.id} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-bold text-slate-900 font-num">
                              BILL #{b.billNumber} · Table {b.tableNumber}
                            </div>
                            <div className="text-slate-500">
                              {b.createdByName} · {formatDhakaTime(b.createdAt)}
                            </div>
                          </div>
                          <div className="text-right font-num">
                            <div className="font-bold text-slate-900">{formatBdt(b.finalTotalPaisa)}</div>
                            <div className={b.dueAmountPaisa > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                              {b.paymentStatus.toUpperCase()}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              SECTION 2: EMPLOYEE MANAGEMENT (WAITERS & CHEFS)
             ================================================================= */}
          {section === 'employees' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {bi(lang, 'কর্মী ব্যবস্থাপনা (ওয়েটার ও শেফ)', 'Employee Management')}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    {bi(
                      lang,
                      'কর্মী যোগ করুন, পাসওয়ার্ড রিসেট করুন অথবা নিষ্ক্রিয় করুন',
                      'Add waiters and chefs, reset credentials, or deactivate staff access'
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStaff(null);
                      setEmpName('');
                      setEmpPhone('+8801');
                      setEmpRole('waiter');
                      setEmpAddress('');
                      setEmpPassword('');
                      setEmpAvatar(null);
                      setShowStaffModal(true);
                    }}
                    className="min-h-[48px] px-4 rounded-2xl bg-slate-900 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{bi(lang, 'ওয়েটার / শেফ যোগ করুন', 'Add Employee')}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder={bi(lang, 'কর্মীর নাম বা মোবাইল নম্বর...', 'Search name or phone...')}
                    className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl border border-slate-200 bg-white text-sm"
                  />
                </div>
                <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-slate-200 w-fit">
                  {(
                    [
                      ['all', bi(lang, 'সবাই', 'All')],
                      ['waiter', bi(lang, 'ওয়েটার', 'Waiters')],
                      ['chef', bi(lang, 'শেফ', 'Chefs')],
                    ] as const
                  ).map(([r, label]) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setStaffRoleFilter(r)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold ${
                        staffRoleFilter === r ? 'bg-slate-900 text-white' : 'text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredEmployees.map((emp) => (
                  <div
                    key={emp.membershipId}
                    className="rounded-3xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5">
                      {emp.avatarUrl ? (
                        <img
                          src={emp.avatarUrl}
                          alt={emp.fullName}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-2xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 font-bold flex items-center justify-center shrink-0">
                          {emp.fullName.slice(0, 1).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-bold text-slate-900 truncate">{emp.fullName}</h3>
                          <span
                            className={`text-xs font-bold ${
                              emp.status === 'active' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {emp.status === 'active'
                              ? bi(lang, 'সক্রিয়', 'Active')
                              : bi(lang, 'নিষ্ক্রিয়', 'Inactive')}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          <strong>
                            {emp.role === 'owner'
                              ? bi(lang, 'মালিক (Owner)', 'Owner')
                              : emp.role === 'waiter'
                                ? bi(lang, 'ওয়েটার (Waiter)', 'Waiter')
                                : bi(lang, 'শেফ (Chef)', 'Chef')}
                          </strong>
                          {' · '}
                          <span className="font-num">{emp.phone}</span>
                        </div>
                        {emp.shortAddress && (
                          <div className="text-xs text-slate-500 mt-0.5">{emp.shortAddress}</div>
                        )}
                      </div>
                    </div>

                    {emp.role !== 'owner' && (
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStaff(emp);
                            setEmpName(emp.fullName);
                            setEmpPhone(emp.phone);
                            setEmpRole(emp.role === 'chef' ? 'chef' : 'waiter');
                            setEmpAddress(emp.shortAddress);
                            setEmpAvatar(emp.avatarUrl);
                            setShowStaffModal(true);
                          }}
                          className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{bi(lang, 'সম্পাদনা', 'Edit')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setEmpPassword('');
                            setResetStaffTarget(emp);
                          }}
                          className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>{bi(lang, 'পাসওয়ার্ড রিসেট', 'Reset Password')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleEmployeeStatus(emp)}
                          className={`min-h-[40px] px-3 rounded-xl text-xs font-bold ml-auto ${
                            emp.status === 'active'
                              ? 'border border-rose-200 text-rose-700 hover:bg-rose-50'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {emp.status === 'active'
                            ? bi(lang, 'নিষ্ক্রিয় করুন', 'Deactivate')
                            : bi(lang, 'সক্রিয় করুন', 'Activate')}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =================================================================
              SECTION 3: MENU MANAGEMENT & 5 VISUAL TEMPLATES
             ================================================================= */}
          {section === 'menu' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {bi(lang, 'মেনু ও ডিজিটাল টেমপ্লেট', 'Menu & Digital Templates')}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    {bi(
                      lang,
                      'বাংলা ও ইংরেজি নামসহ খাবার যোগ করুন এবং ৫টি প্রফেশনাল টেমপ্লেট প্রিভিউ করুন',
                      'Manage bilingual dishes, categories, and preview 5 menu templates before publishing'
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-2xl w-fit">
                  <button
                    type="button"
                    onClick={() => setMenuSubTab('items')}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold ${
                      menuSubTab === 'items' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {bi(lang, 'খাবারের তালিকা', 'Items')} ({data.menuItems.filter((i) => !i.isArchived).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMenuSubTab('categories')}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold ${
                      menuSubTab === 'categories' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {bi(lang, 'ক্যাটাগরি', 'Categories')} ({data.categories.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMenuSubTab('templates')}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                      menuSubTab === 'templates' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>{bi(lang, '৫টি টেমপ্লেট', '5 Templates')}</span>
                  </button>
                </div>
              </div>

              {menuSubTab === 'items' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showArchivedItems}
                        onChange={(e) => setShowArchivedItems(e.target.checked)}
                        className="w-4 h-4 accent-slate-900 rounded"
                      />
                      <span>{bi(lang, 'লুকানো/আর্কাইভ আইটেমও দেখান', 'Show hidden/archived items')}</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(null);
                        setItemCatId(data.categories[0]?.id || '');
                        setItemNameBn('');
                        setItemNameEn('');
                        setItemDescBn('');
                        setItemDescEn('');
                        setItemPriceTaka('');
                        setItemArtwork('biryani');
                        setItemImageUrl(null);
                        setItemSortOrder(String(data.menuItems.length + 1));
                        setShowItemModal(true);
                      }}
                      className="min-h-[46px] px-4 rounded-2xl bg-slate-900 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{bi(lang, 'নতুন খাবার যোগ করুন', 'Add Menu Item')}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {data.menuItems
                      .filter((it) => (showArchivedItems ? true : !it.isArchived))
                      .map((it) => {
                        const cat = data.categories.find((c) => c.id === it.categoryId);
                        return (
                          <div
                            key={it.id}
                            className={`rounded-3xl bg-white border border-slate-200 p-4 flex gap-4 ${
                              it.isArchived ? 'opacity-50' : ''
                            }`}
                          >
                            <DishArtwork
                              imageUrl={it.imageUrl}
                              artworkKey={it.artworkKey}
                              alt={it.nameEn || it.nameBn}
                              className="w-24 h-24 rounded-2xl shrink-0"
                            />
                            <div className="flex-1 min-w-0 flex flex-col justify-between">
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                                    {it.nameBn}
                                  </h3>
                                  <span className="font-num text-sm sm:text-base font-extrabold text-emerald-700 shrink-0">
                                    {formatBdt(it.pricePaisa)}
                                  </span>
                                </div>
                                <div className="text-xs text-slate-500 truncate">
                                  {it.nameEn}
                                  {cat && ` · ${primaryText(lang, cat.nameBn, cat.nameEn)}`}
                                </div>
                              </div>

                              <div className="pt-2 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiFetch(
                                      `/api/restaurants/${restaurantId}/menu-items/${it.id}`,
                                      {
                                        method: 'PATCH',
                                        body: JSON.stringify({isAvailable: !it.isAvailable}),
                                      }
                                    );
                                    await loadBootstrap();
                                  }}
                                  className={`min-h-[36px] px-2.5 rounded-xl text-xs font-bold border ${
                                    it.isAvailable
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                      : 'border-rose-300 bg-rose-50 text-rose-800'
                                  }`}
                                >
                                  {it.isAvailable
                                    ? bi(lang, 'পাওয়া যাচ্ছে', 'Available')
                                    : bi(lang, 'সাময়িক শেষ', 'Sold Out')}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingItem(it);
                                    setItemCatId(it.categoryId);
                                    setItemNameBn(it.nameBn);
                                    setItemNameEn(it.nameEn);
                                    setItemDescBn(it.descriptionBn);
                                    setItemDescEn(it.descriptionEn);
                                    setItemPriceTaka(String(paisaToTaka(it.pricePaisa)));
                                    setItemArtwork(it.artworkKey);
                                    setItemImageUrl(it.imageUrl);
                                    setItemSortOrder(String(it.sortOrder));
                                    setShowItemModal(true);
                                  }}
                                  className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                                >
                                  {bi(lang, 'সম্পাদনা', 'Edit')}
                                </button>

                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiFetch(
                                      `/api/restaurants/${restaurantId}/menu-items/${it.id}`,
                                      {
                                        method: 'PATCH',
                                        body: JSON.stringify({isArchived: !it.isArchived}),
                                      }
                                    );
                                    await loadBootstrap();
                                  }}
                                  className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 inline-flex items-center gap-1 ml-auto"
                                >
                                  {it.isArchived ? (
                                    <>
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>{bi(lang, 'ফিরিয়ে আনুন', 'Restore')}</span>
                                    </>
                                  ) : (
                                    <>
                                      <EyeOff className="w-3.5 h-3.5" />
                                      <span>{bi(lang, 'লুকান', 'Hide')}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {menuSubTab === 'categories' && (
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(null);
                        setCatNameBn('');
                        setCatNameEn('');
                        setCatSortOrder(String(data.categories.length + 1));
                        setShowCatModal(true);
                      }}
                      className="min-h-[46px] px-4 rounded-2xl bg-slate-900 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{bi(lang, 'নতুন ক্যাটাগরি', 'Add Category')}</span>
                    </button>
                  </div>

                  <div className="rounded-3xl bg-white border border-slate-200 divide-y divide-slate-100">
                    {data.categories.map((cat) => (
                      <div key={cat.id} className="p-4 sm:px-6 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm sm:text-base font-bold text-slate-900">
                            {cat.nameBn} / {cat.nameEn}
                          </div>
                          <div className="text-xs text-slate-500 font-num">
                            Sequence #{cat.sortOrder} · {cat.isActive ? 'Active' : 'Hidden'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCat(cat);
                              setCatNameBn(cat.nameBn);
                              setCatNameEn(cat.nameEn);
                              setCatSortOrder(String(cat.sortOrder));
                              setShowCatModal(true);
                            }}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                          >
                            {bi(lang, 'সম্পাদনা', 'Edit')}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/restaurants/${restaurantId}/categories/${cat.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({isActive: !cat.isActive}),
                              });
                              await loadBootstrap();
                            }}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                          >
                            {cat.isActive ? bi(lang, 'লুকান', 'Hide') : bi(lang, 'চালু করুন', 'Show')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {menuSubTab === 'templates' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {data.templates.map((tpl) => {
                      const isPublished = data.restaurant.activeTemplateSlug === tpl.slug;
                      const isPreviewing = previewTemplateSlug === tpl.slug;
                      return (
                        <div
                          key={tpl.slug}
                          className={`rounded-2xl p-4 border-2 flex flex-col justify-between gap-3 transition-colors ${
                            isPreviewing
                              ? 'border-slate-900 bg-white'
                              : 'border-slate-200 bg-white/80 hover:border-slate-300'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-slate-900">
                                {bi(lang, tpl.nameBn, tpl.nameEn)}
                              </h3>
                              {isPublished && (
                                <span className="text-xs font-extrabold text-emerald-700">
                                  {bi(lang, 'লাইভ', 'LIVE')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-1">
                              {bi(lang, tpl.descriptionBn, tpl.descriptionEn)}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewTemplateSlug(tpl.slug)}
                              className="flex-1 min-h-[40px] rounded-xl border border-slate-300 text-xs font-bold text-slate-800 hover:bg-slate-50"
                            >
                              {bi(lang, 'প্রিভিউ', 'Preview')}
                            </button>
                            {!isPublished && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handlePublishTemplate(tpl.slug)}
                                className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                              >
                                {bi(lang, 'পাবলিশ করুন', 'Publish')}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Interactive Preview Container */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-600">
                        {bi(lang, 'লাইভ মেনু প্রিভিউ:', 'Interactive Live Menu Preview:')}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenPublicMenu(data.restaurant.slug)}
                        className="text-xs font-bold text-emerald-700 hover:underline"
                      >
                        {bi(lang, 'ফুল-স্ক্রিন পাবলিক মেনু খুলুন →', 'Open Full Public URL →')}
                      </button>
                    </div>

                    <MenuTemplateRenderer
                      restaurantName={data.restaurant.name}
                      contactPhone={data.restaurant.contactPhone}
                      address={data.restaurant.address}
                      template={previewTemplateSlug}
                      categories={data.categories}
                      items={data.menuItems}
                      lang={lang}
                      onChangeLang={() => {}}
                      isPreview
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =================================================================
              SECTION 4: TABLE MANAGEMENT (GREEN AVAILABLE / RED OCCUPIED)
             ================================================================= */}
          {section === 'tables' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {bi(lang, 'টেবিল ব্যবস্থাপনা ও লাইভ সেশন', 'Table Management & Active Sessions')}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    {bi(
                      lang,
                      'সবুজ = খালি (Available), লাল = ব্যস্ত (Occupied) · ব্যস্ত টেবিলে ক্লিক করে অর্ডার দেখুন',
                      'Green = Available, Red = Occupied · Click an occupied table to inspect active orders'
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingTable(null);
                    setTableNum(String(data.tables.length + 1).padStart(2, '0'));
                    setTableDisplayName('');
                    setTableCapacity('4');
                    setShowTableModal(true);
                  }}
                  className="min-h-[48px] px-4 rounded-2xl bg-slate-900 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>{bi(lang, 'নতুন টেবিল যোগ', 'Add Table')}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.tables.map((t) => {
                  const occupied = Boolean(t.currentSessionId);
                  return (
                    <div
                      key={t.id}
                      className={`rounded-3xl border-2 p-5 flex flex-col justify-between gap-4 ${
                        !t.isActive
                          ? 'bg-slate-100 border-slate-200 opacity-65'
                          : occupied
                            ? 'bg-rose-50/90 border-rose-300'
                            : 'bg-emerald-50/90 border-emerald-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-2xl font-extrabold font-num text-slate-900">
                            {t.tableNumber}
                          </div>
                          <div className="text-xs text-slate-600">{t.displayName}</div>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs font-extrabold">
                          {!t.isActive ? (
                            <span className="text-slate-600">{bi(lang, 'বন্ধ', 'Disabled')}</span>
                          ) : occupied ? (
                            <>
                              <Users className="w-4 h-4 text-rose-600" />
                              <span className="text-rose-700">{bi(lang, 'ব্যস্ত / Occupied', 'Occupied')}</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <span className="text-emerald-700">{bi(lang, 'খালি / Available', 'Available')}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-xs text-slate-700">
                        {occupied
                          ? bi(
                              lang,
                              `${t.activeOrderCount}টি অর্ডার চলমান (${t.unbilledOrderCount}টি বিল বাকি)`,
                              `${t.activeOrderCount} order(s) in session (${t.unbilledOrderCount} unbilled)`
                            )
                          : bi(lang, `আসন সংখ্যা: ${t.capacity}`, `Capacity: ${t.capacity} guests`)}
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-black/5">
                        {occupied && (
                          <button
                            type="button"
                            onClick={() => setInspectTable(t)}
                            className="min-h-[40px] px-3 rounded-xl bg-rose-600 text-white text-xs font-bold"
                          >
                            {bi(lang, 'চলমান অর্ডার দেখুন', 'Inspect Session')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTable(t);
                            setTableNum(t.tableNumber);
                            setTableDisplayName(t.displayName);
                            setTableCapacity(String(t.capacity));
                            setShowTableModal(true);
                          }}
                          className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                        >
                          {bi(lang, 'সম্পাদনা', 'Edit')}
                        </button>
                        {!occupied && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/restaurants/${restaurantId}/tables/${t.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({isActive: !t.isActive}),
                              });
                              await loadBootstrap();
                            }}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 ml-auto"
                          >
                            {t.isActive ? bi(lang, 'বন্ধ করুন', 'Disable') : bi(lang, 'চালু করুন', 'Enable')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =================================================================
              SECTION 5: SALES REPORTS & DRILL-DOWN
             ================================================================= */}
          {section === 'sales' && (
            <OwnerSalesView
              restaurantId={restaurantId}
              employees={data.employees}
              tables={data.tables}
              lang={lang}
              initialPaymentFilter={salesPaymentFilter}
            />
          )}

          {/* =================================================================
              SECTION 6: OWNER DIRECT SALES
             ================================================================= */}
          {section === 'direct_sales' && (
            <OwnerDirectSalesView
              restaurantId={restaurantId}
              menuItems={data.menuItems}
              directSales={data.directSales}
              lang={lang}
              onSaved={loadBootstrap}
            />
          )}

          {/* =================================================================
              SECTION 7: QR CODE MANAGEMENT & SETTINGS
             ================================================================= */}
          {section === 'settings' && (
            <OwnerQrAndSettingsView
              restaurant={data.restaurant}
              lang={lang}
              onUpdated={loadBootstrap}
              onOpenPublicMenu={onOpenPublicMenu}
            />
          )}
        </div>
      </div>

      {/* =====================================================================
          OWNER MODALS (STAFF, PASSWORD RESET, CATEGORY, ITEM, TABLE, SESSION)
         ===================================================================== */}
      {showStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingStaff
                  ? bi(lang, 'কর্মীর তথ্য সম্পাদনা', 'Edit Employee')
                  : bi(lang, 'নতুন কর্মী যোগ করুন', 'Add New Employee')}
              </h3>
              <button
                type="button"
                onClick={() => setShowStaffModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'পদবী / Role', 'Role')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['waiter', bi(lang, 'ওয়েটার / Waiter', 'Waiter')],
                      ['chef', bi(lang, 'শেফ / Chef', 'Chef')],
                    ] as const
                  ).map(([r, label]) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setEmpRole(r)}
                      className={`min-h-[46px] rounded-xl text-xs font-bold border ${
                        empRole === r ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'কর্মীর পূর্ণ নাম', 'Full Name')}
                </label>
                <input
                  type="text"
                  required
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'মোবাইল নম্বর (লগইন আইডি)', 'Phone Number (Login ID)')}
                </label>
                <input
                  type="tel"
                  required
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'সংক্ষিপ্ত ঠিকানা', 'Short Address')}
                </label>
                <input
                  type="text"
                  value={empAddress}
                  onChange={(e) => setEmpAddress(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {!editingStaff && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'প্রাথমিক পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'Initial Password (min 6 chars)')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={empPassword}
                    onChange={(e) => setEmpPassword(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'প্রোফাইল ছবি (ঐচ্ছিক)', 'Profile Image (Optional)')}
                </label>
                <label className="min-h-[44px] px-3.5 rounded-xl border border-dashed border-slate-300 flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer hover:bg-slate-50">
                  <ImagePlus className="w-4 h-4" />
                  <span>{empAvatar ? bi(lang, 'ছবি যুক্ত হয়েছে (পরিবর্তন করুন)', 'Image selected (change)') : bi(lang, 'ছবি আপলোড করুন', 'Upload Photo')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const url = await compressImageToDataUrl(file, 320);
                        setEmpAvatar(url);
                      }
                    }}
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStaffModal(false)}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'সংরক্ষণ করুন', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetStaffTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              {bi(lang, 'কর্মীর পাসওয়ার্ড রিসেট', 'Reset Employee Password')}
            </h3>
            <p className="text-xs text-slate-600">
              {resetStaffTarget.fullName} ({resetStaffTarget.phone})
            </p>
            <form onSubmit={handleResetStaffPwd} className="space-y-4">
              <input
                type="password"
                required
                minLength={6}
                value={empPassword}
                onChange={(e) => setEmpPassword(e.target.value)}
                placeholder={bi(lang, 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'New password (min 6 chars)')}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetStaffTarget(null)}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'রিসেট নিশ্চিত করুন', 'Confirm Reset')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {editingCat ? bi(lang, 'ক্যাটাগরি সম্পাদনা', 'Edit Category') : bi(lang, 'নতুন ক্যাটাগরি', 'Add Category')}
            </h3>
            <form onSubmit={handleSaveCategory} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'ক্যাটাগরির বাংলা নাম', 'Bangla Name')}
                </label>
                <input
                  type="text"
                  required
                  value={catNameBn}
                  onChange={(e) => setCatNameBn(e.target.value)}
                  placeholder="যেমন: বিরিয়ানি ও রাইস"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'ক্যাটাগরির ইংরেজি নাম', 'English Name')}
                </label>
                <input
                  type="text"
                  required
                  value={catNameEn}
                  onChange={(e) => setCatNameEn(e.target.value)}
                  placeholder="e.g. Biryani & Rice"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'প্রদর্শন ক্রম (Sort Order)', 'Display Order')}
                </label>
                <input
                  type="number"
                  value={catSortOrder}
                  onChange={(e) => setCatSortOrder(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCatModal(false)}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'সংরক্ষণ করুন', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showItemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 border border-slate-200 shadow-xl my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingItem ? bi(lang, 'খাবার সম্পাদনা', 'Edit Menu Item') : bi(lang, 'নতুন খাবার যোগ', 'Add Menu Item')}
              </h3>
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMenuItem} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'ক্যাটাগরি', 'Category')}
                  </label>
                  <select
                    required
                    value={itemCatId}
                    onChange={(e) => setItemCatId(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameBn} / {c.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'দাম (৳ BDT)', 'Price (BDT)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={itemPriceTaka}
                    onChange={(e) => setItemPriceTaka(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'খাবারের বাংলা নাম', 'Bangla Item Name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={itemNameBn}
                    onChange={(e) => setItemNameBn(e.target.value)}
                    placeholder="যেমন: মাটন কাচ্চি"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'খাবারের ইংরেজি নাম', 'English Item Name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={itemNameEn}
                    onChange={(e) => setItemNameEn(e.target.value)}
                    placeholder="e.g. Mutton Kacchi"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'বাংলা বিবরণ (ঐচ্ছিক)', 'Bangla Description')}
                </label>
                <input
                  type="text"
                  value={itemDescBn}
                  onChange={(e) => setItemDescBn(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'ইংরেজি বিবরণ (ঐচ্ছিক)', 'English Description')}
                </label>
                <input
                  type="text"
                  value={itemDescEn}
                  onChange={(e) => setItemDescEn(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'ছবি না থাকলে আইকন স্টাইল', 'Fallback Dish Illustration')}
                  </label>
                  <select
                    value={itemArtwork}
                    onChange={(e) => setItemArtwork(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    {ARTWORK_OPTIONS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'খাবারের ছবি আপলোড', 'Upload Dish Photo')}
                  </label>
                  <label className="min-h-[46px] px-3.5 rounded-xl border border-dashed border-slate-300 flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer hover:bg-slate-50">
                    <ImagePlus className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {itemImageUrl ? bi(lang, 'ছবি যুক্ত আছে', 'Photo attached') : bi(lang, 'ছবি বাছুন', 'Choose Image')}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const dataUrl = await compressImageToDataUrl(file, 720);
                          setItemImageUrl(dataUrl);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowItemModal(false)}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'সংরক্ষণ করুন', 'Save Item')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showTableModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {editingTable ? bi(lang, 'টেবিল সম্পাদনা', 'Edit Table') : bi(lang, 'নতুন টেবিল যোগ', 'Add Table')}
            </h3>
            <form onSubmit={handleSaveTable} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'টেবিল নম্বর (যেমন: 09 বা VIP-1)', 'Table Number')}
                </label>
                <input
                  type="text"
                  required
                  value={tableNum}
                  onChange={(e) => setTableNum(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'প্রদর্শন নাম (ঐচ্ছিক)', 'Display Label')}
                </label>
                <input
                  type="text"
                  value={tableDisplayName}
                  onChange={(e) => setTableDisplayName(e.target.value)}
                  placeholder="টেবিল 09 / Table 09"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'আসন সংখ্যা', 'Seating Capacity')}
                </label>
                <input
                  type="number"
                  min="1"
                  value={tableCapacity}
                  onChange={(e) => setTableCapacity(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTableModal(false)}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'সংরক্ষণ করুন', 'Save Table')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {inspectTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 border border-slate-200 shadow-xl my-8 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {bi(lang, `টেবিল ${inspectTable.tableNumber} — চলমান অর্ডারসমূহ`, `Table ${inspectTable.tableNumber} — Active Session`)}
              </h3>
              <button
                type="button"
                onClick={() => setInspectTable(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {data.activeOrders
              .filter((o) => o.sessionId === inspectTable.currentSessionId)
              .map((ord) => (
                <div key={ord.id} className="rounded-2xl border border-slate-200 p-4 space-y-2">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="font-num">
                      ORDER #{ord.orderNumber} · {ord.createdByName}
                    </span>
                    <span className="uppercase">{ord.status}</span>
                  </div>
                  <ul className="text-xs text-slate-700 space-y-1">
                    {ord.items.map((i) => (
                      <li key={i.id} className="flex justify-between">
                        <span>
                          {bi(lang, i.itemNameBn, i.itemNameEn)} ×{i.currentQuantity}
                        </span>
                        <span className="font-num">{formatBdt(i.unitPricePaisa * i.currentQuantity)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
