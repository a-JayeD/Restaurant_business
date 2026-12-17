import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileText,
  Minus,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {useRealtime} from '../../hooks/useRealtime.ts';
import {apiFetch, makeIdempotencyKey} from '../../lib/api.ts';
import {formatBdt, formatDhakaDateTime, formatDhakaTime, paisaToTaka} from '../../lib/format.ts';
import {
  PAYMENT_METHODS,
  QUICK_CUSTOMIZATIONS,
  bi,
  playAlertChime,
  primaryText,
  secondaryText,
  speakVoiceAssist,
} from '../../lib/i18n.ts';
import type {
  BillRecord,
  LanguageMode,
  MenuItem,
  OrderItemRecord,
  OrderRecord,
  PaymentMethod,
  RestaurantBootstrapData,
  RestaurantTable,
} from '../../types.ts';
import {DishArtwork} from '../common/DishArtwork.tsx';

interface CartLine {
  lineId: string;
  menuItem: MenuItem;
  quantity: number;
  customizations: string[];
  customNote: string;
}

interface WaiterDashboardProps {
  restaurantId: string;
  lang: LanguageMode;
  voiceEnabled: boolean;
  onWsStatusChange?: (connected: boolean) => void;
}

export const WaiterDashboard: React.FC<WaiterDashboardProps> = ({
  restaurantId,
  lang,
  voiceEnabled,
  onWsStatusChange,
}) => {
  const [data, setData] = useState<RestaurantBootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Primary navigation views
  const [mainTab, setMainTab] = useState<'tables' | 'orders' | 'notifications'>('tables');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [flowScreen, setFlowScreen] = useState<
    'none' | 'session_hub' | 'order_menu' | 'order_review' | 'order_success' | 'make_bill' | 'receipt'
  >('none');

  // Ordering state
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [menuSearch, setMenuSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [customizingLineId, setCustomizingLineId] = useState<string | null>(null);
  const [pendingOrderKey, setPendingOrderKey] = useState<string>(() => makeIdempotencyKey());
  const [lastConfirmedOrderNum, setLastConfirmedOrderNum] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Billing & Adjustment state
  const [selectedOrderIdsForBill, setSelectedOrderIdsForBill] = useState<string[]>([]);
  const [discountTaka, setDiscountTaka] = useState('0');
  const [payMode, setPayMode] = useState<'full' | 'partial' | 'due'>('full');
  const [paidInputTaka, setPaidInputTaka] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [dueNote, setDueNote] = useState('');
  const [pendingBillKey, setPendingBillKey] = useState<string>(() => makeIdempotencyKey());
  const [activeReceiptBill, setActiveReceiptBill] = useState<BillRecord | null>(null);

  // Audited Item Adjustment Modal
  const [adjustTarget, setAdjustTarget] = useState<{
    order: OrderRecord;
    item: OrderItemRecord;
    newQty: number;
    reason: string;
    authorizedConfirm: boolean;
  } | null>(null);

  // Subsequent payment modal for existing due/partial bills
  const [extraPaymentBill, setExtraPaymentBill] = useState<BillRecord | null>(null);
  const [extraPayAmountTaka, setExtraPayAmountTaka] = useState('');
  const [extraPayMethod, setExtraPayMethod] = useState<PaymentMethod>('cash');
  const [extraPayNote, setExtraPayNote] = useState('');

  // Table Empty confirmation modal
  const [showCloseTableConfirm, setShowCloseTableConfirm] = useState(false);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await apiFetch<RestaurantBootstrapData>(
        `/api/restaurants/${restaurantId}/bootstrap`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load restaurant state');
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const {wsConnected} = useRealtime(restaurantId, (msg) => {
    if (msg.event === 'notification:created' && msg.data?.type === 'order_ready') {
      playAlertChime(true);
      speakVoiceAssist(
        voiceEnabled,
        'রান্নাঘরে খাবার তৈরি হয়েছে, নিয়ে যান',
        'An order is ready for pickup from the kitchen'
      );
    }
    loadBootstrap();
  });

  useEffect(() => {
    onWsStatusChange?.(wsConnected);
  }, [wsConnected, onWsStatusChange]);

  const selectedTable: RestaurantTable | null = useMemo(() => {
    if (!data || !selectedTableId) return null;
    return data.tables.find((t) => t.id === selectedTableId) ?? null;
  }, [data, selectedTableId]);

  const sessionOrders: OrderRecord[] = useMemo(() => {
    if (!data || !selectedTable?.currentSessionId) return [];
    return data.activeOrders.filter((o) => o.sessionId === selectedTable.currentSessionId);
  }, [data, selectedTable]);

  const unbilledSessionOrders: OrderRecord[] = useMemo(() => {
    return sessionOrders.filter((o) => !o.billId && o.status !== 'cancelled');
  }, [sessionOrders]);

  const sessionBills: BillRecord[] = useMemo(() => {
    if (!data || !selectedTable?.currentSessionId) return [];
    return data.recentBills.filter((b) => b.sessionId === selectedTable.currentSessionId);
  }, [data, selectedTable]);

  const readyOrders: OrderRecord[] = useMemo(() => {
    if (!data) return [];
    return data.activeOrders.filter((o) => o.status === 'ready');
  }, [data]);

  const openTableCard = (table: RestaurantTable) => {
    setError(null);
    setSelectedTableId(table.id);
    if (table.currentSessionId) {
      setFlowScreen('session_hub');
    } else {
      setCart([]);
      setOrderNotes('');
      setPendingOrderKey(makeIdempotencyKey());
      setFlowScreen('order_menu');
    }
  };

  const startNewOrderOnSelectedTable = () => {
    setCart([]);
    setOrderNotes('');
    setPendingOrderKey(makeIdempotencyKey());
    setFlowScreen('order_menu');
  };

  const openMakeBillOnSelectedTable = () => {
    const unbilledIds = unbilledSessionOrders.map((o) => o.id);
    setSelectedOrderIdsForBill(unbilledIds);
    setDiscountTaka('0');
    setPayMode('full');
    setPaidInputTaka('');
    setPaymentMethod('cash');
    setDueNote('');
    setPendingBillKey(makeIdempotencyKey());
    setFlowScreen('make_bill');
  };

  // Cart manipulation
  const addItemToCart = (item: MenuItem) => {
    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (l) =>
          l.menuItem.id === item.id &&
          l.customizations.length === 0 &&
          l.customNote === ''
      );
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx] = {...copy[existingIdx], quantity: copy[existingIdx].quantity + 1};
        return copy;
      }
      return [
        ...prev,
        {
          lineId: makeIdempotencyKey(),
          menuItem: item,
          quantity: 1,
          customizations: [],
          customNote: '',
        },
      ];
    });
  };

  const updateCartQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.lineId === lineId ? {...l, quantity: l.quantity + delta} : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const toggleLineCustomization = (lineId: string, label: string) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.lineId !== lineId) return l;
        const exists = l.customizations.includes(label);
        return {
          ...l,
          customizations: exists
            ? l.customizations.filter((c) => c !== label)
            : [...l.customizations, label],
        };
      })
    );
  };

  const setLineCustomNote = (lineId: string, note: string) => {
    setCart((prev) => prev.map((l) => (l.lineId === lineId ? {...l, customNote: note} : l)));
  };

  const cartTotalPaisa = useMemo(
    () => cart.reduce((acc, l) => acc + l.menuItem.pricePaisa * l.quantity, 0),
    [cart]
  );

  const handleConfirmOrder = async () => {
    if (!selectedTable || cart.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ok: boolean; orderId: string; orderNumber: number}>(
        `/api/restaurants/${restaurantId}/orders`,
        {
          method: 'POST',
          body: JSON.stringify({
            tableId: selectedTable.id,
            idempotencyKey: pendingOrderKey,
            notes: orderNotes,
            items: cart.map((l) => ({
              menuItemId: l.menuItem.id,
              quantity: l.quantity,
              customizations: l.customizations,
              customNote: l.customNote,
            })),
          }),
        }
      );
      setLastConfirmedOrderNum(res.orderNumber);
      setCart([]);
      setOrderNotes('');
      speakVoiceAssist(
        voiceEnabled,
        `অর্ডার ${res.orderNumber} রান্নাঘরে পাঠানো হয়েছে`,
        `Order ${res.orderNumber} confirmed and sent to kitchen`
      );
      await loadBootstrap();
      setFlowScreen('order_success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Any waiter picks up a Ready order
  const handlePickupOrder = async (order: OrderRecord) => {
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/restaurants/${restaurantId}/orders/${order.id}/status`, {
        method: 'POST',
        body: JSON.stringify({status: 'picked_up'}),
      });
      setNotice(
        bi(
          lang,
          `অর্ডার #${order.orderNumber} (টেবিল ${order.tableNumber}) পিকআপ সম্পন্ন হয়েছে`,
          `Order #${order.orderNumber} (Table ${order.tableNumber}) marked Picked Up`
        )
      );
      speakVoiceAssist(voiceEnabled, 'খাবার নিয়ে যাওয়া হয়েছে', 'Order picked up');
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pickup failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Save Audited Item Quantity Adjustment
  const handleSaveItemAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(
        `/api/restaurants/${restaurantId}/orders/${adjustTarget.order.id}/items/${adjustTarget.item.id}/adjust`,
        {
          method: 'POST',
          body: JSON.stringify({
            newQty: adjustTarget.newQty,
            reason: adjustTarget.reason,
            authorizedConfirm: adjustTarget.authorizedConfirm,
          }),
        }
      );
      setAdjustTarget(null);
      setNotice(
        bi(
          lang,
          'আইটেমের পরিমাণ সংশোধন ও অডিট লগে সংরক্ষিত হয়েছে',
          'Item quantity adjusted and recorded in audit history'
        )
      );
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Computed Bill preview totals
  const selectedOrdersForBill = useMemo(
    () => unbilledSessionOrders.filter((o) => selectedOrderIdsForBill.includes(o.id)),
    [unbilledSessionOrders, selectedOrderIdsForBill]
  );

  const billPreviewTotals = useMemo(() => {
    let originalPaisa = 0;
    let subtotalPaisa = 0;
    for (const o of selectedOrdersForBill) {
      for (const it of o.items) {
        originalPaisa += it.unitPricePaisa * it.originalQuantity;
        subtotalPaisa += it.unitPricePaisa * it.currentQuantity;
      }
    }
    const discPaisa = Math.min(subtotalPaisa, Math.max(0, Math.round(Number(discountTaka || 0) * 100)));
    const finalPaisa = Math.max(0, subtotalPaisa - discPaisa);

    let paidPaisa = finalPaisa;
    if (payMode === 'due') {
      paidPaisa = 0;
    } else if (payMode === 'partial') {
      paidPaisa = Math.min(finalPaisa, Math.max(0, Math.round(Number(paidInputTaka || 0) * 100)));
    }
    const duePaisa = Math.max(0, finalPaisa - paidPaisa);

    return {originalPaisa, subtotalPaisa, discPaisa, finalPaisa, paidPaisa, duePaisa};
  }, [selectedOrdersForBill, discountTaka, payMode, paidInputTaka]);

  const handleGenerateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTable || selectedOrderIdsForBill.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ok: boolean; bill: BillRecord}>(
        `/api/restaurants/${restaurantId}/bills`,
        {
          method: 'POST',
          body: JSON.stringify({
            tableId: selectedTable.id,
            orderIds: selectedOrderIdsForBill,
            discountTaka: Number(discountTaka || 0),
            paidTaka: paisaToTaka(billPreviewTotals.paidPaisa),
            paymentMethod,
            dueNote,
            idempotencyKey: pendingBillKey,
          }),
        }
      );
      setActiveReceiptBill(res.bill);
      speakVoiceAssist(voiceEnabled, 'বিল তৈরি ও পেমেন্ট সংরক্ষিত হয়েছে', 'Bill generated and payment recorded');
      await loadBootstrap();
      setFlowScreen('receipt');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bill generation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordExtraPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraPaymentBill) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ok: boolean; bill: BillRecord}>(
        `/api/restaurants/${restaurantId}/bills/${extraPaymentBill.id}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amountTaka: Number(extraPayAmountTaka || 0),
            method: extraPayMethod,
            dueNote: extraPayNote,
            idempotencyKey: makeIdempotencyKey(),
          }),
        }
      );
      setExtraPaymentBill(null);
      setActiveReceiptBill(res.bill);
      await loadBootstrap();
      setFlowScreen('receipt');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseTableSession = async () => {
    if (!selectedTable) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(
        `/api/restaurants/${restaurantId}/tables/${selectedTable.id}/close-session`,
        {method: 'POST'}
      );
      setShowCloseTableConfirm(false);
      setFlowScreen('none');
      setSelectedTableId(null);
      setNotice(
        bi(
          lang,
          `টেবিল ${selectedTable.tableNumber} এখন খালি ও পরবর্তী কাস্টমারের জন্য প্রস্তুত`,
          `Table ${selectedTable.tableNumber} is now available for the next guest`
        )
      );
      speakVoiceAssist(voiceEnabled, 'টেবিল খালি করা হয়েছে', 'Table marked empty and available');
      await loadBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close table');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="p-12 text-center text-sm text-slate-500">
        {bi(lang, 'ওয়েটার ড্যাশবোর্ড লোড হচ্ছে...', 'Loading Waiter Floor...')}
      </div>
    );
  }

  const activeTables = data.tables.filter((t) => t.isActive);
  const availableMenuItems = data.menuItems.filter((it) => {
    if (it.isArchived) return false;
    if (selectedCat !== 'all' && it.categoryId !== selectedCat) return false;
    if (!menuSearch.trim()) return true;
    const q = menuSearch.toLowerCase();
    return it.nameBn.toLowerCase().includes(q) || it.nameEn.toLowerCase().includes(q);
  });

  const customizingLine = cart.find((l) => l.lineId === customizingLineId) ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 pb-24 space-y-5">
      {/* Status Feedback */}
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

      {/* =====================================================================
          PERSISTENT READY-FOR-PICKUP BANNER (Visible to ALL active waiters)
         ===================================================================== */}
      {readyOrders.length > 0 && flowScreen !== 'receipt' && (
        <div className="rounded-3xl bg-emerald-900 text-white p-4 sm:p-5 space-y-3 no-print">
          <div className="flex items-center gap-2 text-emerald-300 text-xs sm:text-sm font-bold">
            <BellRing className="w-5 h-5 shrink-0" />
            <span>
              {bi(
                lang,
                `রান্নাঘরে ${readyOrders.length}টি অর্ডার তৈরি হয়ে আছে — যেকোনো ওয়েটার পিকআপ করতে পারবেন`,
                `${readyOrders.length} Order(s) Ready in Kitchen — Any available waiter can pick up`
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {readyOrders.map((ro) => (
              <div
                key={ro.id}
                className="rounded-2xl bg-white text-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-base font-extrabold font-num">
                    {bi(lang, `টেবিল ${ro.tableNumber}`, `Table ${ro.tableNumber}`)} · ORDER #{ro.orderNumber}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {bi(lang, 'অর্ডার নিয়েছেন:', 'Taken by:')} <strong>{ro.createdByName}</strong>
                  </div>
                  <div className="text-xs font-medium text-slate-800 mt-1.5">
                    {ro.items
                      .filter((i) => i.currentQuantity > 0)
                      .map((i) => `${primaryText(lang, i.itemNameBn, i.itemNameEn)} ×${i.currentQuantity}`)
                      .join(', ')}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handlePickupOrder(ro)}
                  className="min-h-[56px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm sm:text-base font-extrabold flex items-center justify-center gap-2 shrink-0 transition-colors disabled:opacity-50"
                >
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>{bi(lang, 'নিয়ে গেছি / Picked Up', 'Picked Up')}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          SCREEN 0: MAIN WAITER FLOOR (TABLES / ACTIVE ORDERS / NOTIFICATIONS)
         ===================================================================== */}
      {flowScreen === 'none' && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                {bi(lang, 'টেবিল ও অর্ডার ফ্লোর', 'Dining Floor & Tables')}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                {bi(
                  lang,
                  'খালি টেবিলে ট্যাপ করে অর্ডার নিন অথবা ব্যস্ত টেবিলে বিল তৈরি করুন',
                  'Tap any green table to start an order, or a red table to add items / make bill'
                )}
              </p>
            </div>

            <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-2xl w-fit">
              <button
                type="button"
                onClick={() => setMainTab('tables')}
                className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                  mainTab === 'tables' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {bi(lang, 'টেবিলসমূহ', 'Tables')} ({activeTables.length})
              </button>
              <button
                type="button"
                onClick={() => setMainTab('orders')}
                className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                  mainTab === 'orders' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {bi(lang, 'চলমান অর্ডার', 'Active Orders')} ({data.activeOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setMainTab('notifications')}
                className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                  mainTab === 'notifications' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {bi(lang, 'নোটিফিকেশন', 'Alerts')}
              </button>
            </div>
          </div>

          {mainTab === 'tables' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {activeTables.map((table) => {
                const isOccupied = Boolean(table.currentSessionId);
                return (
                  <button
                    key={table.id}
                    type="button"
                    onClick={() => openTableCard(table)}
                    className={`min-h-[136px] rounded-3xl p-5 border-2 text-left flex flex-col justify-between transition-all active:scale-[0.98] ${
                      isOccupied
                        ? 'bg-rose-50/90 border-rose-300 hover:border-rose-500 text-rose-950'
                        : 'bg-emerald-50/90 border-emerald-300 hover:border-emerald-500 text-emerald-950'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <span className="text-2xl sm:text-3xl font-extrabold font-num">
                        {table.tableNumber}
                      </span>
                      {isOccupied ? (
                        <Users className="w-6 h-6 text-rose-600 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                      )}
                    </div>

                    <div className="mt-3">
                      <div
                        className={`text-sm font-extrabold ${
                          isOccupied ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {isOccupied
                          ? bi(lang, 'ব্যস্ত / Occupied', 'Occupied')
                          : bi(lang, 'খালি / Available', 'Available')}
                      </div>

                      <div className="text-xs opacity-80 mt-0.5 font-medium">
                        {isOccupied
                          ? bi(
                              lang,
                              `${table.activeOrderCount}টি অর্ডার চলমান`,
                              `${table.activeOrderCount} active order(s)`
                            )
                          : bi(lang, `${table.capacity} আসন`, `${table.capacity} seats`)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {mainTab === 'orders' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.activeOrders.length === 0 ? (
                <div className="col-span-full rounded-3xl bg-white border border-slate-200 p-12 text-center text-sm text-slate-500">
                  {bi(lang, 'কোনো সক্রিয় অর্ডার নেই', 'No active orders on the floor')}
                </div>
              ) : (
                data.activeOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-3xl bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-lg font-extrabold font-num text-slate-900">
                            {bi(lang, `টেবিল ${ord.tableNumber}`, `Table ${ord.tableNumber}`)} · ORDER #{ord.orderNumber}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {bi(lang, 'অর্ডারকারী:', 'Waiter:')} {ord.createdByName}
                            {ord.pickedUpByName && (
                              <>
                                {' · '}
                                {bi(lang, 'পরিবেশনকারী:', 'Picked up by:')} {ord.pickedUpByName}
                              </>
                            )}
                            {' · '}
                            <span className="font-num">{formatDhakaTime(ord.createdAt)}</span>
                          </div>
                        </div>

                        <span
                          className={`text-xs font-extrabold shrink-0 ${
                            ord.status === 'ready'
                              ? 'text-emerald-700'
                              : ord.status === 'preparing'
                                ? 'text-amber-700'
                                : ord.status === 'picked_up'
                                  ? 'text-slate-600'
                                  : 'text-slate-900'
                          }`}
                        >
                          {ord.status === 'new' && bi(lang, 'নতুন', 'New')}
                          {ord.status === 'preparing' && bi(lang, 'রান্না চলছে', 'Preparing')}
                          {ord.status === 'ready' && bi(lang, 'তৈরি!', 'Ready!')}
                          {ord.status === 'picked_up' && bi(lang, 'পরিবেশিত', 'Picked Up')}
                        </span>
                      </div>

                      <ul className="mt-3 pt-3 border-t border-slate-100 space-y-1.5 text-sm">
                        {ord.items.map((it) => (
                          <li key={it.id} className="flex items-center justify-between gap-2">
                            <span className={it.currentQuantity === 0 ? 'line-through text-slate-400' : 'text-slate-800'}>
                              {primaryText(lang, it.itemNameBn, it.itemNameEn)}{' '}
                              <strong className="font-num">×{it.currentQuantity}</strong>
                            </span>
                            <span className="font-num text-xs text-slate-500">
                              {formatBdt(it.unitPricePaisa * it.currentQuantity)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-xs text-slate-500">
                        {ord.billId
                          ? bi(lang, 'বিল সম্পন্ন', 'Billed')
                          : bi(lang, 'বিল বাকি', 'Unbilled')}
                      </span>
                      <div className="flex items-center gap-2">
                        {ord.status === 'ready' && (
                          <button
                            type="button"
                            onClick={() => handlePickupOrder(ord)}
                            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                          >
                            {bi(lang, 'নিয়ে গেছি / Picked Up', 'Picked Up')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const tbl = data.tables.find((t) => t.id === ord.tableId);
                            if (tbl) openTableCard(tbl);
                          }}
                          className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                        >
                          {bi(lang, 'টেবিল দেখুন', 'Open Table')}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {mainTab === 'notifications' && (
            <div className="rounded-3xl bg-white border border-slate-200 divide-y divide-slate-100">
              {data.notifications.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  {bi(lang, 'কোনো নোটিফিকেশন নেই', 'No recent notifications')}
                </div>
              ) : (
                data.notifications.map((n) => (
                  <div key={n.id} className="p-4 sm:px-6 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {bi(lang, n.titleBn, n.titleEn)}
                      </div>
                      <div className="text-xs text-slate-500 font-num mt-0.5">
                        {formatDhakaDateTime(n.createdAt)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* =====================================================================
          SCREEN 1: OCCUPIED TABLE SESSION HUB
         ===================================================================== */}
      {flowScreen === 'session_hub' && selectedTable && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setFlowScreen('none');
                setSelectedTableId(null);
              }}
              className="min-h-[48px] px-4 rounded-2xl border border-slate-200 bg-white text-sm font-bold text-slate-800 inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{bi(lang, 'সব টেবিল', 'All Tables')}</span>
            </button>

            <div className="text-right">
              <div className="text-lg sm:text-xl font-extrabold text-slate-900">
                {bi(lang, `টেবিল ${selectedTable.tableNumber}`, `Table ${selectedTable.tableNumber}`)}
              </div>
              <div className="text-xs font-semibold text-rose-700">
                {bi(lang, 'চলমান ডাইনিং সেশন', 'Active Dining Session')}
              </div>
            </div>
          </div>

          {/* Primary 56px Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={startNewOrderOnSelectedTable}
              className="min-h-[58px] px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-base font-bold flex items-center justify-center gap-2.5"
            >
              <UtensilsCrossed className="w-5 h-5 shrink-0" />
              <span>{bi(lang, 'আরও অর্ডার নিন / Take More Order', 'Take More Order')}</span>
            </button>

            <button
              type="button"
              disabled={unbilledSessionOrders.length === 0}
              onClick={openMakeBillOnSelectedTable}
              className="min-h-[58px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold flex items-center justify-center gap-2.5 disabled:opacity-40"
            >
              <FileText className="w-5 h-5 shrink-0" />
              <span>
                {bi(lang, 'বিল তৈরি / Make Bill', 'Make Bill')} ({unbilledSessionOrders.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowCloseTableConfirm(true)}
              className="min-h-[58px] px-5 rounded-2xl border-2 border-rose-600 bg-rose-50 hover:bg-rose-100 text-rose-800 text-sm sm:text-base font-extrabold flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>টেবিল খালি / TABLE IS EMPTY NOW</span>
            </button>
          </div>

          {/* Orders in this Session */}
          <div className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              {bi(lang, 'এই টেবিলের অর্ডারসমূহ', 'Orders in Current Session')} ({sessionOrders.length})
            </h2>

            {sessionOrders.map((ord) => (
              <div key={ord.id} className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <span className="text-base font-extrabold font-num text-slate-900">
                      ORDER #{ord.orderNumber}
                    </span>
                    <span className="text-xs text-slate-500 ml-2">
                      · {bi(lang, 'ওয়েটার:', 'By:')} {ord.createdByName}
                      {ord.pickedUpByName && ` · ${bi(lang, 'পিকআপ:', 'Picked up:')} ${ord.pickedUpByName}`}
                    </span>
                  </div>
                  <div className="text-xs font-bold">
                    {ord.billId ? (
                      <span className="text-emerald-700">{bi(lang, 'বিল সম্পন্ন', 'Billed')}</span>
                    ) : (
                      <span className="text-amber-700">{bi(lang, 'বিল বাকি · Unbilled', 'Unbilled')}</span>
                    )}
                    {' · '}
                    <span className="text-slate-700 uppercase">{ord.status}</span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {ord.items.map((it) => (
                    <div key={it.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-bold ${
                            it.currentQuantity === 0 ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {bi(lang, it.itemNameBn, it.itemNameEn)} ×{' '}
                          <span className="font-num">{it.currentQuantity}</span>
                          {it.currentQuantity !== it.originalQuantity && (
                            <span className="text-xs text-rose-600 font-num ml-1.5">
                              ({bi(lang, 'মূল:', 'orig:')} {it.originalQuantity})
                            </span>
                          )}
                        </div>
                        {(it.customizations.length > 0 || it.customNote) && (
                          <div className="text-xs text-slate-500">
                            {[...it.customizations, it.customNote].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-num text-sm font-bold text-slate-900">
                          {formatBdt(it.unitPricePaisa * it.currentQuantity)}
                        </span>
                        {!ord.billId && (
                          <button
                            type="button"
                            onClick={() =>
                              setAdjustTarget({
                                order: ord,
                                item: it,
                                newQty: Math.max(0, it.currentQuantity - 1),
                                reason: '',
                                authorizedConfirm: false,
                              })
                            }
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{bi(lang, 'সংশোধন', 'Adjust')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Existing Bills in this Session */}
          {sessionBills.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                {bi(lang, 'তৈরিকৃত বিলসমূহ', 'Session Bills')}
              </h2>
              {sessionBills.map((b) => (
                <div
                  key={b.id}
                  className="rounded-3xl bg-white border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-base font-bold font-num text-slate-900">
                      BILL #{b.billNumber} · {formatBdt(b.finalTotalPaisa)}
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      {bi(lang, 'গ্রহণ:', 'Paid:')} <strong className="font-num">{formatBdt(b.paidAmountPaisa)}</strong>
                      {' · '}
                      {bi(lang, 'বাকি:', 'Due:')}{' '}
                      <strong className={`font-num ${b.dueAmountPaisa > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {formatBdt(b.dueAmountPaisa)}
                      </strong>
                      {b.dueNote && ` (${b.dueNote})`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {b.dueAmountPaisa > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setExtraPaymentBill(b);
                          setExtraPayAmountTaka(String(paisaToTaka(b.dueAmountPaisa)));
                          setExtraPayMethod('cash');
                          setExtraPayNote(b.dueNote);
                        }}
                        className="min-h-[46px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                      >
                        {bi(lang, 'বাকি টাকা গ্রহণ', 'Collect Payment')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveReceiptBill(b);
                        setFlowScreen('receipt');
                      }}
                      className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
                    >
                      {bi(lang, 'রিসিট দেখুন', 'View Receipt')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          SCREEN 2: ORDER CREATION MENU
         ===================================================================== */}
      {flowScreen === 'order_menu' && selectedTable && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (selectedTable.currentSessionId) {
                  setFlowScreen('session_hub');
                } else {
                  setFlowScreen('none');
                  setSelectedTableId(null);
                }
              }}
              className="min-h-[48px] px-4 rounded-2xl border border-slate-200 bg-white text-sm font-bold text-slate-800 inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{bi(lang, 'পেছনে', 'Back')}</span>
            </button>

            <div className="text-right">
              <div className="text-base sm:text-lg font-extrabold text-slate-900">
                {bi(
                  lang,
                  `নতুন অর্ডার — টেবিল ${selectedTable.tableNumber}`,
                  `New Order — Table ${selectedTable.tableNumber}`
                )}
              </div>
            </div>
          </div>

          {/* Search & Category Tabs */}
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder={bi(lang, 'খাবারের নাম খুঁজুন...', 'Search menu items...')}
              className="w-full min-h-[50px] pl-11 pr-4 rounded-2xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 ${
                selectedCat === 'all' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {bi(lang, 'সব খাবার', 'All')}
            </button>
            {data.categories
              .filter((c) => c.isActive)
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCat(c.id)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 ${
                    selectedCat === c.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  {bi(lang, c.nameBn, c.nameEn)}
                </button>
              ))}
          </div>

          {/* Dish Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {availableMenuItems.map((item) => {
              const qtyInCart = cart
                .filter((l) => l.menuItem.id === item.id)
                .reduce((acc, l) => acc + l.quantity, 0);

              return (
                <div
                  key={item.id}
                  className={`rounded-3xl bg-white border border-slate-200 overflow-hidden flex flex-col justify-between ${
                    !item.isAvailable ? 'opacity-50' : ''
                  }`}
                >
                  <div className="flex sm:block gap-3 p-3 sm:p-0">
                    <DishArtwork
                      imageUrl={item.imageUrl}
                      artworkKey={item.artworkKey}
                      alt={item.nameEn || item.nameBn}
                      className="w-24 h-24 sm:w-full sm:h-36 rounded-2xl sm:rounded-none shrink-0"
                    />
                    <div className="flex-1 sm:p-4 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                          {primaryText(lang, item.nameBn, item.nameEn)}
                        </h3>
                        <span className="font-num text-sm sm:text-base font-extrabold text-emerald-700 shrink-0">
                          {formatBdt(item.pricePaisa)}
                        </span>
                      </div>
                      {secondaryText(lang, item.nameBn, item.nameEn) && (
                        <div className="text-xs text-slate-500 mt-0.5">
                          {secondaryText(lang, item.nameBn, item.nameEn)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="px-3 pb-3 sm:px-4 sm:pb-4">
                    {item.isAvailable ? (
                      <button
                        type="button"
                        onClick={() => addItemToCart(item)}
                        className="w-full min-h-[48px] rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 transition-all"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          {qtyInCart > 0
                            ? bi(lang, `যোগ করুন (${qtyInCart}টি আছে)`, `Add More (${qtyInCart} in order)`)
                            : bi(lang, 'অর্ডারে যোগ করুন / Add', 'Add to Order')}
                        </span>
                      </button>
                    ) : (
                      <div className="w-full min-h-[48px] rounded-2xl bg-slate-100 text-slate-500 text-xs font-bold flex items-center justify-center">
                        {bi(lang, 'সাময়িক শেষ / Sold Out', 'Unavailable')}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sticky Bottom Running Total & Review Trigger */}
          {cart.length > 0 && (
            <div className="fixed bottom-0 left-0 right-0 z-30 p-3 sm:p-4 bg-white/95 backdrop-blur-md border-t border-slate-200">
              <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-500">
                    {cart.reduce((a, b) => a + b.quantity, 0)} {bi(lang, 'টি আইটেম', 'items')}
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold font-num text-slate-900">
                    {formatBdt(cartTotalPaisa)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setFlowScreen('order_review')}
                  className="min-h-[54px] px-6 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm sm:text-base font-extrabold flex items-center gap-2"
                >
                  <ClipboardList className="w-5 h-5 shrink-0" />
                  <span>{bi(lang, 'অর্ডার রিভিউ করুন / Review Order', 'Review Order')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          SCREEN 3: ORDER REVIEW & ITEM CUSTOMIZATION
         ===================================================================== */}
      {flowScreen === 'order_review' && selectedTable && (
        <div className="max-w-2xl mx-auto space-y-5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setFlowScreen('order_menu')}
              className="min-h-[48px] px-4 rounded-2xl border border-slate-200 bg-white text-sm font-bold inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{bi(lang, 'আরও খাবার যোগ', 'Add More Items')}</span>
            </button>
            <div className="text-base font-extrabold text-slate-900">
              {bi(lang, `অর্ডার রিভিউ — টেবিল ${selectedTable.tableNumber}`, `Review — Table ${selectedTable.tableNumber}`)}
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-slate-200 divide-y divide-slate-100">
            {cart.map((line) => (
              <div key={line.lineId} className="p-4 sm:p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-base font-bold text-slate-900">
                      {bi(lang, line.menuItem.nameBn, line.menuItem.nameEn)}
                    </div>
                    <div className="text-xs font-num text-slate-500 mt-0.5">
                      {formatBdt(line.menuItem.pricePaisa)} × {line.quantity} ={' '}
                      <strong className="text-slate-900">
                        {formatBdt(line.menuItem.pricePaisa * line.quantity)}
                      </strong>
                    </div>
                  </div>

                  {/* Large Quantity Stepper */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.lineId, -1)}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 flex items-center justify-center text-slate-800 hover:bg-slate-100"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-8 text-center font-num text-base font-extrabold">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.lineId, 1)}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 flex items-center justify-center text-slate-800 hover:bg-slate-100"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-amber-800 font-medium">
                    {[...line.customizations, line.customNote].filter(Boolean).join(' · ') ||
                      bi(lang, 'কোনো কাস্টমাইজেশন নেই', 'Standard preparation')}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCustomizingLineId(customizingLineId === line.lineId ? null : line.lineId)
                    }
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{bi(lang, 'ঝাল / নোট যোগ করুন', 'Customize')}</span>
                  </button>
                </div>

                {customizingLine?.lineId === line.lineId && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {QUICK_CUSTOMIZATIONS.map((opt) => {
                        const label = `${opt.bn} / ${opt.en}`;
                        const active = line.customizations.includes(label);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => toggleLineCustomization(line.lineId, label)}
                            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold border transition-colors ${
                              active
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-slate-300 text-slate-700'
                            }`}
                          >
                            {bi(lang, opt.bn, opt.en)}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={line.customNote}
                      onChange={(e) => setLineCustomNote(line.lineId, e.target.value)}
                      placeholder={bi(lang, 'অন্য কোনো বিশেষ নোট লিখুন...', 'Custom note for chef...')}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {bi(lang, 'পুরো অর্ডারের নোট (ঐচ্ছিক)', 'General Order Note (Optional)')}
              </label>
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder={bi(lang, 'যেমন: একসাথে সার্ভ করবেন', 'e.g. Serve all together')}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-base font-bold text-slate-700">
                {bi(lang, 'মোট হিসাব / Running Total', 'Running Total')}
              </span>
              <span className="text-2xl font-extrabold font-num text-slate-900">
                {formatBdt(cartTotalPaisa)}
              </span>
            </div>

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handleConfirmOrder}
              className="w-full min-h-[58px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base sm:text-lg font-extrabold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <span>
                {submitting
                  ? bi(lang, 'পাঠানো হচ্ছে...', 'Sending to Kitchen...')
                  : bi(lang, 'অর্ডার নিশ্চিত করুন / Confirm Order', 'Confirm & Send to Chef')}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          SCREEN 4: POST-CONFIRMATION SUCCESS SCREEN (2 Primary Options)
         ===================================================================== */}
      {flowScreen === 'order_success' && selectedTable && (
        <div className="max-w-lg mx-auto rounded-3xl bg-white border border-slate-200 p-7 sm:p-9 text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-10 h-10" />
          </div>
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900">
              {bi(
                lang,
                `অর্ডার #${lastConfirmedOrderNum ?? ''} রান্নাঘরে পাঠানো হয়েছে!`,
                `Order #${lastConfirmedOrderNum ?? ''} Sent to Kitchen!`
              )}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {bi(
                lang,
                `টেবিল ${selectedTable.tableNumber} এখন ব্যস্ত (Occupied) হিসেবে চিহ্নিত।`,
                `Table ${selectedTable.tableNumber} is active and kitchen has been notified.`
              )}
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <button
              type="button"
              onClick={startNewOrderOnSelectedTable}
              className="w-full min-h-[56px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-base font-bold flex items-center justify-center gap-2"
            >
              <UtensilsCrossed className="w-5 h-5" />
              <span>{bi(lang, 'আরও অর্ডার নিন / Take More Order', 'Take More Order')}</span>
            </button>

            <button
              type="button"
              onClick={openMakeBillOnSelectedTable}
              className="w-full min-h-[56px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold flex items-center justify-center gap-2"
            >
              <FileText className="w-5 h-5" />
              <span>{bi(lang, 'বিল তৈরি করুন / Make Bill', 'Make Bill')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFlowScreen('none');
                setSelectedTableId(null);
              }}
              className="w-full min-h-[48px] rounded-2xl border border-slate-200 text-sm font-semibold text-slate-700"
            >
              {bi(lang, 'টেবিল ফ্লোরে ফিরে যান', 'Return to Tables Overview')}
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          SCREEN 5: BILL GENERATION, AUDITED ADJUSTMENTS & PAYMENT
         ===================================================================== */}
      {flowScreen === 'make_bill' && selectedTable && (
        <div className="max-w-3xl mx-auto space-y-5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setFlowScreen('session_hub')}
              className="min-h-[48px] px-4 rounded-2xl border border-slate-200 bg-white text-sm font-bold inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{bi(lang, 'টেবিল সেশন', 'Back to Session')}</span>
            </button>
            <div className="text-lg font-extrabold text-slate-900">
              {bi(lang, `বিল ও পেমেন্ট — টেবিল ${selectedTable.tableNumber}`, `Make Bill — Table ${selectedTable.tableNumber}`)}
            </div>
          </div>

          {/* Select Unbilled Orders & Adjust Items */}
          <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {bi(
                lang,
                '১. অর্ডার নির্বাচন ও আইটেম সংশোধন (যদি কোনো আইটেম কম খাওয়া হয়ে থাকে)',
                '1. Select Unbilled Orders & Correct Item Quantities if Needed'
              )}
            </h3>

            {unbilledSessionOrders.map((ord) => {
              const checked = selectedOrderIdsForBill.includes(ord.id);
              return (
                <div key={ord.id} className="rounded-2xl border border-slate-200 p-4 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedOrderIdsForBill((prev) =>
                            e.target.checked ? [...prev, ord.id] : prev.filter((id) => id !== ord.id)
                          );
                        }}
                        className="w-5 h-5 accent-emerald-600 rounded"
                      />
                      <div>
                        <span className="font-extrabold font-num text-slate-900">
                          ORDER #{ord.orderNumber}
                        </span>
                        <span className="text-xs text-slate-500 ml-2">
                          ({ord.createdByName})
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-slate-600 uppercase">
                      {ord.status}
                    </span>
                  </label>

                  <div className="divide-y divide-slate-100 pl-8">
                    {ord.items.map((it) => (
                      <div key={it.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                        <div>
                          <span className={it.currentQuantity === 0 ? 'line-through text-slate-400' : 'font-semibold text-slate-900'}>
                            {bi(lang, it.itemNameBn, it.itemNameEn)}
                          </span>
                          <div className="text-xs font-num text-slate-500">
                            {formatBdt(it.unitPricePaisa)} × {it.currentQuantity}
                            {it.currentQuantity !== it.originalQuantity && (
                              <span className="text-rose-600 ml-1">
                                ({bi(lang, 'মূল অর্ডার ছিল', 'originally')} {it.originalQuantity})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-num font-bold text-slate-900">
                            {formatBdt(it.unitPricePaisa * it.currentQuantity)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setAdjustTarget({
                                order: ord,
                                item: it,
                                newQty: Math.max(0, it.currentQuantity - 1),
                                reason: '',
                                authorizedConfirm: false,
                              })
                            }
                            className="min-h-[38px] px-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {bi(lang, 'পরিমাণ কমান/বদল', 'Edit Qty')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Payment Recording Form */}
          <form onSubmit={handleGenerateBill} className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5">
            <h3 className="text-sm font-bold text-slate-900">
              {bi(lang, '২. টাকা গ্রহণ ও পেমেন্ট মেথড', '2. Record Payment & Settlement')}
            </h3>

            <div className="space-y-2 text-sm border-b border-slate-100 pb-4">
              {billPreviewTotals.originalPaisa !== billPreviewTotals.subtotalPaisa && (
                <div className="flex justify-between text-xs text-slate-500">
                  <span>{bi(lang, 'মূল অর্ডার মোট', 'Original Order Total')}</span>
                  <span className="font-num">{formatBdt(billPreviewTotals.originalPaisa)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">{bi(lang, 'সাবটোটাল', 'Subtotal')}</span>
                <span className="font-num font-semibold">{formatBdt(billPreviewTotals.subtotalPaisa)}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-600">{bi(lang, 'ডিসকাউন্ট (৳)', 'Discount (BDT)')}</span>
                <input
                  type="number"
                  min="0"
                  value={discountTaka}
                  onChange={(e) => setDiscountTaka(e.target.value)}
                  className="w-28 min-h-[42px] px-3 rounded-xl border border-slate-300 text-right font-num text-sm"
                />
              </div>
              <div className="flex justify-between text-lg font-extrabold text-slate-900 pt-2">
                <span>{bi(lang, 'সর্বমোট বিল / Final Total', 'Final Bill Total')}</span>
                <span className="font-num">{formatBdt(billPreviewTotals.finalPaisa)}</span>
              </div>
            </div>

            {/* Payment Outcome Selector */}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['full', bi(lang, 'সম্পূর্ণ পেইড', 'Fully Paid')],
                  ['partial', bi(lang, 'আংশিক পেইড', 'Partial')],
                  ['due', bi(lang, 'বাকি (Due)', 'Unpaid / Due')],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPayMode(mode)}
                  className={`min-h-[48px] px-3 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
                    payMode === mode
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {payMode === 'partial' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'গ্রহণকৃত টাকার পরিমাণ (৳)', 'Amount Received Now (BDT)')}
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={paidInputTaka}
                  onChange={(e) => setPaidInputTaka(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[50px] px-4 rounded-xl border border-slate-300 font-num text-base"
                />
              </div>
            )}

            {payMode !== 'due' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {bi(lang, 'পেমেন্ট মাধ্যম', 'Payment Method')}
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {PAYMENT_METHODS.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPaymentMethod(pm.id as PaymentMethod)}
                      className={`min-h-[46px] px-3 rounded-xl text-xs font-bold border transition-colors ${
                        paymentMethod === pm.id
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {bi(lang, pm.bn, pm.en)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {billPreviewTotals.duePaisa > 0 && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2.5">
                <div className="flex justify-between text-sm font-bold text-amber-950">
                  <span>{bi(lang, 'বাকি থাকবে / Remaining Due:', 'Remaining Due:')}</span>
                  <span className="font-num">{formatBdt(billPreviewTotals.duePaisa)}</span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-amber-900 mb-1">
                    {bi(lang, 'বাকির কারণ ও কাস্টমার নোট (আবশ্যক)', 'Due Reason / Customer Note (Required)')}
                  </label>
                  <input
                    type="text"
                    required
                    value={dueNote}
                    onChange={(e) => setDueNote(e.target.value)}
                    placeholder={bi(
                      lang,
                      'যেমন: নিয়মিত কাস্টমার করিম সাহেব - আগামীকাল দিবেন',
                      'e.g. Regular guest Mr. Karim — settling tomorrow'
                    )}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-amber-300 bg-white text-sm"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || selectedOrderIdsForBill.length === 0}
              className="w-full min-h-[58px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base sm:text-lg font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <CheckCircle2 className="w-6 h-6" />
              <span>
                {submitting
                  ? bi(lang, 'বিল সংরক্ষণ হচ্ছে...', 'Processing Bill...')
                  : bi(
                      lang,
                      `বিল নিশ্চিত ও টাকা গ্রহণ (${formatBdt(billPreviewTotals.paidPaisa)})`,
                      `Confirm Bill & Record ${formatBdt(billPreviewTotals.paidPaisa)}`
                    )}
              </span>
            </button>
          </form>
        </div>
      )}

      {/* =====================================================================
          SCREEN 6: FINAL RECEIPT & "টেবিল খালি / TABLE IS EMPTY NOW"
         ===================================================================== */}
      {flowScreen === 'receipt' && activeReceiptBill && (
        <div className="max-w-lg mx-auto space-y-5">
          <div className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 space-y-4">
            <div className="text-center border-b border-dashed border-slate-300 pb-4">
              <h2 className="text-xl font-extrabold text-slate-900">{data.restaurant.name}</h2>
              <p className="text-xs text-slate-600 mt-0.5">{data.restaurant.address}</p>
              <p className="text-xs font-num text-slate-600">{data.restaurant.contactPhone}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 border-b border-dashed border-slate-300 pb-3">
              <div>
                <div>
                  {bi(lang, 'বিল নম্বর:', 'Bill No:')}{' '}
                  <strong className="font-num text-slate-900">#{activeReceiptBill.billNumber}</strong>
                </div>
                <div>
                  {bi(lang, 'টেবিল:', 'Table:')}{' '}
                  <strong className="text-slate-900">{activeReceiptBill.tableNumber}</strong>
                </div>
              </div>
              <div className="text-right">
                <div className="font-num">{formatDhakaDateTime(activeReceiptBill.createdAt)}</div>
                <div>
                  {bi(lang, 'অর্ডার:', 'Orders:')}{' '}
                  <span className="font-num">
                    {activeReceiptBill.orderNumbers.map((n) => `#${n}`).join(', ')}
                  </span>
                </div>
              </div>
            </div>

            {/* Bill Items */}
            <div className="space-y-2 text-sm border-b border-dashed border-slate-300 pb-4">
              {activeReceiptBill.items.map((it) => (
                <div key={it.id} className="flex items-start justify-between gap-3">
                  <div>
                    <div className={it.billedQuantity === 0 ? 'line-through text-slate-400' : 'font-semibold text-slate-900'}>
                      {bi(lang, it.itemNameBn, it.itemNameEn)}
                    </div>
                    <div className="text-xs font-num text-slate-500">
                      {formatBdt(it.unitPricePaisa)} × {it.billedQuantity}
                      {it.originalQuantity !== it.billedQuantity && (
                        <span className="text-rose-600 ml-1">
                          (orig {it.originalQuantity})
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="font-num font-bold text-slate-900">
                    {formatBdt(it.lineTotalPaisa)}
                  </span>
                </div>
              ))}
            </div>

            {/* Adjustments Note if any */}
            {activeReceiptBill.adjustments.length > 0 && (
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl space-y-1">
                <div className="font-bold text-slate-800">
                  {bi(lang, 'সংশোধিত আইটেম নোট:', 'Recorded Item Adjustments:')}
                </div>
                {activeReceiptBill.adjustments.map((adj) => (
                  <div key={adj.id}>
                    • {bi(lang, adj.itemNameBn, adj.itemNameEn)}: {adj.previousQty} → {adj.newQty} ({adj.reason})
                  </div>
                ))}
              </div>
            )}

            {/* Totals & Payments */}
            <div className="space-y-1.5 text-sm">
              {activeReceiptBill.discountPaisa > 0 && (
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{bi(lang, 'ডিসকাউন্ট', 'Discount')}</span>
                  <span className="font-num">-{formatBdt(activeReceiptBill.discountPaisa)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold text-slate-900">
                <span>{bi(lang, 'মোট বিল / Total', 'Total')}</span>
                <span className="font-num">{formatBdt(activeReceiptBill.finalTotalPaisa)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-bold">
                <span>{bi(lang, 'জমা / Paid', 'Amount Received')}</span>
                <span className="font-num">{formatBdt(activeReceiptBill.paidAmountPaisa)}</span>
              </div>
              {activeReceiptBill.dueAmountPaisa > 0 && (
                <div className="flex justify-between text-rose-700 font-bold">
                  <span>{bi(lang, 'বাকি / Due', 'Remaining Due')}</span>
                  <span className="font-num">{formatBdt(activeReceiptBill.dueAmountPaisa)}</span>
                </div>
              )}
              {activeReceiptBill.dueNote && (
                <div className="text-xs text-slate-600 pt-1">
                  {bi(lang, 'বাকির কারণ:', 'Due Note:')} {activeReceiptBill.dueNote}
                </div>
              )}
            </div>

            {activeReceiptBill.payments.length > 0 && (
              <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                {activeReceiptBill.payments.map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>
                      {p.method.toUpperCase()} · {p.collectedByName}
                    </span>
                    <span className="font-num">{formatBdt(p.amountPaisa)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 no-print">
            {selectedTable?.currentSessionId && (
              <button
                type="button"
                onClick={() => setShowCloseTableConfirm(true)}
                className="w-full min-h-[60px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base sm:text-lg font-extrabold flex items-center justify-center gap-2.5 shadow-sm"
              >
                <CheckCircle2 className="w-6 h-6 shrink-0" />
                <span>টেবিল খালি / TABLE IS EMPTY NOW</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[50px] rounded-2xl border border-slate-200 bg-white text-sm font-bold text-slate-800 flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>{bi(lang, 'প্রিন্ট রিসিট', 'Print Receipt')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFlowScreen(selectedTable?.currentSessionId ? 'session_hub' : 'none');
                }}
                className="min-h-[50px] rounded-2xl bg-slate-900 text-white text-sm font-bold"
              >
                {bi(lang, 'ফিরে যান', 'Done')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL A: AUDITED ITEM QUANTITY ADJUSTMENT
         ===================================================================== */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {bi(lang, 'আইটেম পরিমাণ সংশোধন (অডিটেড)', 'Audited Item Quantity Correction')}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm">
              <div className="font-bold text-slate-900">
                {bi(lang, adjustTarget.item.itemNameBn, adjustTarget.item.itemNameEn)}
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                ORDER #{adjustTarget.order.orderNumber} · {bi(lang, 'বর্তমান পরিমাণ:', 'Current Qty:')}{' '}
                <strong className="font-num">{adjustTarget.item.currentQuantity}</strong>
              </div>
            </div>

            {adjustTarget.order.status === 'picked_up' && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-900">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong>{bi(lang, 'সতর্কতা — ইতিমধ্যে পরিবেশিত:', 'Warning — Already Served:')}</strong>{' '}
                  {bi(
                    lang,
                    'এই অর্ডারটি রান্নাঘর থেকে নিয়ে যাওয়া হয়েছে। পরিমাণ কমালে মালিকের অডিট রিপোর্টে বিশেষভাবে চিহ্নিত থাকবে।',
                    'This order was already picked up. Reducing charges requires authorized confirmation and is flagged in owner audit logs.'
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSaveItemAdjustment} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {bi(lang, 'নতুন পরিমাণ (০ মানে বাদ দেওয়া)', 'Updated Quantity (0 to remove item)')}
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustTarget((prev) =>
                        prev ? {...prev, newQty: Math.max(0, prev.newQty - 1)} : null
                      )
                    }
                    className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-300 flex items-center justify-center"
                  >
                    <Minus className="w-5 h-5" />
                  </button>
                  <span className="text-2xl font-extrabold font-num w-14 text-center">
                    {adjustTarget.newQty}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustTarget((prev) => (prev ? {...prev, newQty: prev.newQty + 1} : null))
                    }
                    className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-300 flex items-center justify-center"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'পরিবর্তনের কারণ (আবশ্যক)', 'Reason for Correction (Required)')}
                </label>
                <input
                  type="text"
                  required
                  value={adjustTarget.reason}
                  onChange={(e) =>
                    setAdjustTarget((prev) => (prev ? {...prev, reason: e.target.value} : null))
                  }
                  placeholder={bi(
                    lang,
                    'যেমন: কাস্টমার ২টির বদলে ১টি পানির বোতল নিয়েছেন',
                    'e.g. Guest consumed 1 water bottle instead of 2'
                  )}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {adjustTarget.order.status === 'picked_up' && (
                <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={adjustTarget.authorizedConfirm}
                    onChange={(e) =>
                      setAdjustTarget((prev) =>
                        prev ? {...prev, authorizedConfirm: e.target.checked} : null
                      )
                    }
                    className="mt-0.5 w-4 h-4 accent-rose-600"
                  />
                  <span>
                    {bi(
                      lang,
                      'আমি নিশ্চিত করছি যে পরিবেশিত খাবারের এই সংশোধন যথাযথভাবে অনুমোদিত',
                      'I confirm this post-service item adjustment is authorized'
                    )}
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'সংশোধন সংরক্ষণ করুন', 'Save Correction')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL B: SUBSEQUENT / SPLIT PAYMENT COLLECTION
         ===================================================================== */}
      {extraPaymentBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              {bi(lang, `বাকি টাকা গ্রহণ — বিল #${extraPaymentBill.billNumber}`, `Collect Due — Bill #${extraPaymentBill.billNumber}`)}
            </h3>
            <p className="text-xs text-slate-600">
              {bi(lang, 'বর্তমান বকেয়া:', 'Current Due:')}{' '}
              <strong className="font-num text-rose-700">
                {formatBdt(extraPaymentBill.dueAmountPaisa)}
              </strong>
            </p>
            <form onSubmit={handleRecordExtraPayment} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'জমা নেওয়া টাকা (৳)', 'Amount Received (BDT)')}
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={extraPayAmountTaka}
                  onChange={(e) => setExtraPayAmountTaka(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 font-num text-base"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_METHODS.map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setExtraPayMethod(pm.id as PaymentMethod)}
                    className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                      extraPayMethod === pm.id
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {bi(lang, pm.bn, pm.en)}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={extraPayNote}
                onChange={(e) => setExtraPayNote(e.target.value)}
                placeholder={bi(lang, 'নোট / বাকি থাকলে কারণ', 'Note / reason if balance remains')}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExtraPaymentBill(null)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-bold"
                >
                  {bi(lang, 'পেমেন্ট নিশ্চিত করুন', 'Confirm Payment')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL C: TABLE EMPTY CLOSURE CHECK & CONFIRMATION
         ===================================================================== */}
      {showCloseTableConfirm && selectedTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl space-y-4">
            <h3 className="text-lg font-extrabold text-slate-900">
              টেবিল খালি / TABLE IS EMPTY NOW
            </h3>

            {unbilledSessionOrders.length > 0 ? (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm text-rose-900 space-y-2">
                <div className="font-bold flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                  <span>
                    {bi(
                      lang,
                      `${unbilledSessionOrders.length}টি অর্ডারের বিল এখনো তৈরি হয়নি!`,
                      `${unbilledSessionOrders.length} unbilled order(s) remain!`
                    )}
                  </span>
                </div>
                <p className="text-xs">
                  {bi(
                    lang,
                    'টেবিল খালি করার আগে সব অর্ডারের বিল সম্পন্ন করুন।',
                    'Please generate a bill for all active orders before closing this table session.'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-slate-700">
                <p>
                  {bi(
                    lang,
                    `কাস্টমার চলে গেছেন এবং টেবিল ${selectedTable.tableNumber} এখন খালি হিসেবে চিহ্নিত করতে চান?`,
                    `Confirm that guests have left and mark Table ${selectedTable.tableNumber} as Available?`
                  )}
                </p>

                {sessionOrders.some((o) => o.status !== 'picked_up' && o.status !== 'cancelled') && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                    {bi(
                      lang,
                      'লক্ষ্য করুন: কিছু অর্ডার এখনো কিচেন পিকআপ হিসেবে মার্ক করা হয়নি।',
                      'Note: One or more orders in this session were not marked picked up from kitchen.'
                    )}
                  </div>
                )}

                {sessionBills.reduce((a, b) => a + b.dueAmountPaisa, 0) > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                    {bi(lang, 'লিপিবদ্ধ বকেয়া রয়েছে:', 'Documented Due Balance Remains:')}{' '}
                    <strong className="font-num">
                      {formatBdt(sessionBills.reduce((a, b) => a + b.dueAmountPaisa, 0))}
                    </strong>{' '}
                    {bi(lang, '(বাকির খাতায় সংরক্ষিত থাকবে)', '(preserved in due records)')}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCloseTableConfirm(false)}
                className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
              >
                {bi(lang, 'ফিরে যান', 'Cancel')}
              </button>
              {unbilledSessionOrders.length === 0 ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCloseTableSession}
                  className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold"
                >
                  {bi(lang, 'হ্যাঁ, টেবিল খালি নিশ্চিত করুন', 'Confirm Table Empty')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowCloseTableConfirm(false);
                    openMakeBillOnSelectedTable();
                  }}
                  className="min-h-[48px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'এখনই বিল তৈরি করুন', 'Make Bill Now')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
