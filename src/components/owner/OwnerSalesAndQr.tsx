import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileJson,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import React, {useCallback, useEffect, useState} from 'react';
import {apiFetch, makeIdempotencyKey} from '../../lib/api.ts';
import {formatBdt, formatDhakaDateTime, paisaToTaka} from '../../lib/format.ts';
import {PAYMENT_METHODS, bi} from '../../lib/i18n.ts';
import type {
  BillRecord,
  EmployeeRecord,
  FinancialReportResponse,
  LanguageMode,
  MenuItem,
  PaymentMethod,
  RestaurantBootstrapData,
  RestaurantTable,
} from '../../types.ts';

// ============================================================================
// 1. MODULE F: OWNER SALES, REPORTS & DRILL-DOWN ATTRIBUTION
// ============================================================================
interface OwnerSalesViewProps {
  restaurantId: string;
  employees: EmployeeRecord[];
  tables: RestaurantTable[];
  lang: LanguageMode;
  initialPaymentFilter?: string;
}

export const OwnerSalesView: React.FC<OwnerSalesViewProps> = ({
  restaurantId,
  employees,
  tables,
  lang,
  initialPaymentFilter = '',
}) => {
  const [preset, setPreset] = useState<'today' | 'yesterday' | 'last7' | 'month' | 'custom'>('today');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [waiterId, setWaiterId] = useState('');
  const [tableId, setTableId] = useState('');
  const [paymentStatus, setPaymentStatus] = useState(initialPaymentFilter);

  const [report, setReport] = useState<FinancialReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Drill-down state: Summary -> Collector -> Bills -> Full Bill Details
  const [drillCollectorKey, setDrillCollectorKey] = useState<string | null>(null);
  const [selectedBillDetail, setSelectedBillDetail] = useState<BillRecord | null>(null);
  const [attributionTab, setAttributionTab] = useState<'collection' | 'creation'>('collection');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({preset});
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      if (waiterId) qs.set('waiterId', waiterId);
      if (tableId) qs.set('tableId', tableId);
      if (paymentStatus) qs.set('paymentStatus', paymentStatus);

      const res = await apiFetch<FinancialReportResponse>(
        `/api/restaurants/${restaurantId}/reports?${qs.toString()}`
      );
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial report');
    } finally {
      setLoading(false);
    }
  }, [restaurantId, preset, startDate, endDate, waiterId, tableId, paymentStatus]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const activeCollector = report?.collectorBreakdown.find(
    (c) => `${c.userId}:${c.isDirectOwnerSale ? 'direct' : 'table'}` === drillCollectorKey
  );

  const displayedBills = report
    ? activeCollector && !activeCollector.isDirectOwnerSale
      ? report.bills.filter((b) => activeCollector.billIds.includes(b.id))
      : report.bills
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          {bi(lang, 'বিক্রয় রিপোর্ট ও আর্থিক হিসাব', 'Sales Reports & Audited Financial Ledger')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
          {bi(
            lang,
            'ডাটাবেস থেকে সরাসরি সংগৃহীত হিসাব · টাকা গ্রহণকারী ও অর্ডার তৈরিকারীর আলাদা বিশ্লেষণ',
            'Database-verified totals with separate Payment Collector vs. Order Creator attribution'
          )}
        </p>
      </div>

      {/* Filters Bar */}
      <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['today', bi(lang, 'আজ / Today', 'Today')],
              ['yesterday', bi(lang, 'গতকাল / Yesterday', 'Yesterday')],
              ['last7', bi(lang, 'গত ৭ দিন', 'Last 7 Days')],
              ['month', bi(lang, 'এই মাস', 'This Month')],
              ['custom', bi(lang, 'তারিখ নির্বাচন', 'Custom Range')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setDrillCollectorKey(null);
                setPreset(key);
              }}
              className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                preset === key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {bi(lang, 'শুরুর তারিখ', 'From Date')}
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 font-num text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {bi(lang, 'শেষ তারিখ', 'To Date')}
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 font-num text-xs"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={waiterId}
            onChange={(e) => {
              setDrillCollectorKey(null);
              setWaiterId(e.target.value);
            }}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
          >
            <option value="">{bi(lang, 'সব কর্মী / All Staff', 'All Staff')}</option>
            {employees
              .filter((e) => e.role !== 'chef')
              .map((e) => (
                <option key={e.userId} value={e.userId}>
                  {e.fullName} ({e.role})
                </option>
              ))}
          </select>

          <select
            value={tableId}
            onChange={(e) => setTableId(e.target.value)}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
          >
            <option value="">{bi(lang, 'সব টেবিল / All Tables', 'All Tables')}</option>
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                Table {t.tableNumber}
              </option>
            ))}
          </select>

          <select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
          >
            <option value="">{bi(lang, 'সব পেমেন্ট স্ট্যাটাস', 'All Payment Statuses')}</option>
            <option value="paid">{bi(lang, 'সম্পূর্ণ পরিশোধিত (Paid)', 'Paid')}</option>
            <option value="partial">{bi(lang, 'আংশিক পরিশোধিত (Partial)', 'Partial')}</option>
            <option value="unpaid">{bi(lang, 'বাকি (Unpaid / Due)', 'Unpaid / Due')}</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading || !report ? (
        <div className="p-10 text-center text-sm text-slate-500">
          {bi(lang, 'হিসাব লোড হচ্ছে...', 'Calculating database ledger...')}
        </div>
      ) : (
        <>
          {/* Summary KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-white border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">
                {bi(lang, 'মোট বিলকৃত বিক্রয়', 'Total Billed Sales')}
              </div>
              <div className="mt-2 text-2xl font-extrabold font-num text-slate-900">
                {formatBdt(report.summary.totalBilledSalesPaisa)}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-num">
                {bi(lang, 'টেবিল:', 'Tables:')} {formatBdt(report.summary.tableBilledPaisa)} ·{' '}
                {bi(lang, 'ডাইরেক্ট:', 'Direct:')} {formatBdt(report.summary.directSalesPaisa)}
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">
                {bi(lang, 'মোট নগদ/পেমেন্ট আদায়', 'Total Money Collected')}
              </div>
              <div className="mt-2 text-2xl font-extrabold font-num text-emerald-700">
                {formatBdt(report.summary.totalCollectedPaisa)}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-num">
                {report.summary.billCount} {bi(lang, 'টি বিল', 'bills')} · {report.summary.orderCount}{' '}
                {bi(lang, 'টি অর্ডার', 'orders')}
              </div>
            </div>

            <div className="col-span-2 lg:col-span-1 rounded-2xl bg-white border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">
                {bi(lang, 'মোট বকেয়া / বাকি', 'Outstanding Dues')}
              </div>
              <div className="mt-2 text-2xl font-extrabold font-num text-rose-700">
                {formatBdt(report.summary.totalOutstandingDuesPaisa)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {bi(lang, 'ডাইরেক্ট সেলস সংখ্যা:', 'Direct Sales:')} {report.summary.directSaleCount}
              </div>
            </div>
          </div>

          {/* Employee Attribution Toggle: Payment Collectors vs Order Creators */}
          <div className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {attributionTab === 'collection'
                    ? bi(lang, 'টাকা গ্রহণকারী অনুযায়ী আদায় (ড্রিল-ডাউন করতে ক্লিক করুন)', 'Collection by Payment Receiver (Click to Drill Down)')
                    : bi(lang, 'অর্ডার তৈরিকারী ওয়েটার অনুযায়ী রিপোর্ট', 'Orders Grouped by Original Creating Waiter')}
                </h3>
              </div>
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => setAttributionTab('collection')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-bold whitespace-nowrap ${
                    attributionTab === 'collection' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {bi(lang, 'টাকা আদায়কারী', 'Payment Collectors')}
                </button>
                <button
                  type="button"
                  onClick={() => setAttributionTab('creation')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-bold whitespace-nowrap ${
                    attributionTab === 'creation' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {bi(lang, 'অর্ডার তৈরিকারী', 'Order Creators')}
                </button>
              </div>
            </div>

            {attributionTab === 'collection' ? (
              report.collectorBreakdown.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  {bi(lang, 'নির্বাচিত সময়ে কোনো পেমেন্ট আদায় হয়নি', 'No payments collected in this period')}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {report.collectorBreakdown.map((c) => {
                    const key = `${c.userId}:${c.isDirectOwnerSale ? 'direct' : 'table'}`;
                    const selected = drillCollectorKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDrillCollectorKey(selected ? null : key)}
                        className={`p-4 rounded-2xl border text-left transition-colors ${
                          selected
                            ? 'border-emerald-600 bg-emerald-50/70'
                            : 'border-slate-200 bg-slate-50/60 hover:bg-white'
                        }`}
                      >
                        <div className="text-sm font-bold text-slate-900">
                          {c.isDirectOwnerSale
                            ? `${c.fullName} — ${bi(lang, 'ডাইরেক্ট সেলস', 'Owner Direct Sales')}`
                            : c.fullName}
                        </div>
                        <div className="mt-1 text-xl font-extrabold font-num text-emerald-700">
                          {formatBdt(c.collectedPaisa)}
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {c.paymentCount} {bi(lang, 'টি পেমেন্ট গ্রহণ', 'payment(s) collected')}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )
            ) : report.orderCreatorBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                {bi(lang, 'নির্বাচিত সময়ে কোনো অর্ডার তৈরি হয়নি', 'No orders created in this period')}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {report.orderCreatorBreakdown.map((oc) => (
                  <div key={oc.userId} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60">
                    <div className="text-sm font-bold text-slate-900">{oc.fullName}</div>
                    <div className="mt-1 text-xl font-extrabold font-num text-slate-900">
                      {oc.orderCount} {bi(lang, 'টি অর্ডার', 'Orders')}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 font-num">
                      {bi(lang, 'অর্ডার মূল্যমান:', 'Order Value:')} {formatBdt(oc.orderValuePaisa)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Individual Bills List (Drill-down Target) */}
          <div className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {activeCollector
                  ? bi(
                      lang,
                      `${activeCollector.fullName}-এর আদায়কৃত বিলসমূহ`,
                      `Bills Collected by ${activeCollector.fullName}`
                    )
                  : bi(lang, 'সব বিলের তালিকা (বিস্তারিত দেখতে ক্লিক করুন)', 'Individual Bills (Tap for Full Details)')}
              </h3>
              {drillCollectorKey && (
                <button
                  type="button"
                  onClick={() => setDrillCollectorKey(null)}
                  className="text-xs font-bold text-emerald-700 hover:underline"
                >
                  {bi(lang, 'সব বিল দেখান', 'Show All Bills')}
                </button>
              )}
            </div>

            {displayedBills.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {bi(lang, 'কোনো বিল পাওয়া যায়নি', 'No bills match the current filter')}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {displayedBills.map((bill) => (
                  <button
                    key={bill.id}
                    type="button"
                    onClick={() => setSelectedBillDetail(bill)}
                    className="w-full p-4 sm:px-6 text-left hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                  >
                    <div>
                      <div className="text-sm sm:text-base font-bold text-slate-900 font-num">
                        BILL #{bill.billNumber} · Table {bill.tableNumber}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {bi(lang, 'অর্ডার:', 'Orders:')} {bill.orderNumbers.map((n) => `#${n}`).join(', ')}
                        {' · '}
                        {bi(lang, 'তৈরিকারী:', 'Waiter:')} {bill.originalWaiters.join(', ')}
                        {' · '}
                        <span className="font-num">{formatDhakaDateTime(bill.createdAt)}</span>
                      </div>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <div className="text-base font-extrabold font-num text-slate-900">
                        {formatBdt(bill.finalTotalPaisa)}
                      </div>
                      <div className="text-xs font-semibold">
                        <span className="text-emerald-700 font-num">
                          {bi(lang, 'জমা:', 'Paid:')} {formatBdt(bill.paidAmountPaisa)}
                        </span>
                        {bill.dueAmountPaisa > 0 && (
                          <span className="text-rose-700 font-num ml-2">
                            {bi(lang, 'বাকি:', 'Due:')} {formatBdt(bill.dueAmountPaisa)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Direct Sales List if present */}
          {report.directSales.length > 0 && (
            <div className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="text-base font-bold text-slate-900">
                  {bi(lang, 'মালিকের ডাইরেক্ট সেলস রেকর্ড', 'Owner Direct Sales Records')}
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {report.directSales.map((ds) => (
                  <div key={ds.id} className="p-4 sm:px-6 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-bold text-slate-900 font-num">
                        DIRECT #{ds.saleNumber} · {ds.paymentMethod.toUpperCase()}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        {ds.items.map((i) => `${i.descriptionBn || i.descriptionEn} ×${i.quantity}`).join(', ')}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 font-num">
                        {ds.createdByName} · {formatDhakaDateTime(ds.createdAt)}
                        {ds.dueReason && ` · Due: ${ds.dueReason}`}
                      </div>
                    </div>
                    <div className="text-right font-num shrink-0">
                      <div className="text-sm font-bold text-slate-900">{formatBdt(ds.totalPaisa)}</div>
                      {ds.dueAmountPaisa > 0 && (
                        <div className="text-xs font-semibold text-rose-700">
                          Due {formatBdt(ds.dueAmountPaisa)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Full Bill Details Audit Modal */}
      {selectedBillDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-3xl bg-white p-6 sm:p-7 border border-slate-200 shadow-xl my-8 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-xl font-extrabold font-num text-slate-900">
                  BILL #{selectedBillDetail.billNumber} — Table {selectedBillDetail.tableNumber}
                </h3>
                <p className="text-xs text-slate-500 font-num mt-0.5">
                  {formatDhakaDateTime(selectedBillDetail.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBillDetail(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Triple Employee Attribution Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div>
                <div className="text-slate-500">{bi(lang, 'অর্ডার তৈরিকারী ওয়েটার', 'Original Order Waiter(s)')}</div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {selectedBillDetail.originalWaiters.join(', ') || '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{bi(lang, 'কিচেন পিকআপ ওয়েটার', 'Kitchen Pickup Waiter(s)')}</div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {selectedBillDetail.pickupWaiters.join(', ') || bi(lang, 'রেকর্ড নেই', 'Not recorded')}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{bi(lang, 'টাকা গ্রহণকারী', 'Payment Collector(s)')}</div>
                <div className="font-bold text-emerald-700 mt-0.5">
                  {Array.from(new Set(selectedBillDetail.payments.map((p) => p.collectedByName))).join(', ') ||
                    bi(lang, 'বাকি বিল (Unpaid)', 'Unpaid / Due')}
                </div>
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">
                {bi(lang, 'খাবারের তালিকা', 'Billed Items')} (Orders:{' '}
                {selectedBillDetail.orderNumbers.map((n) => `#${n}`).join(', ')})
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl px-4">
                {selectedBillDetail.items.map((it) => (
                  <div key={it.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <span className="font-semibold text-slate-900">
                        {bi(lang, it.itemNameBn, it.itemNameEn)}
                      </span>
                      <span className="text-xs font-num text-slate-500 ml-2">
                        (#{it.orderNumber}) · {formatBdt(it.unitPricePaisa)} × {it.billedQuantity}
                        {it.originalQuantity !== it.billedQuantity && (
                          <strong className="text-rose-600 ml-1">
                            [orig: {it.originalQuantity}]
                          </strong>
                        )}
                      </span>
                    </div>
                    <span className="font-num font-bold">{formatBdt(it.lineTotalPaisa)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Adjustment History Log */}
            {selectedBillDetail.adjustments.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                <div className="font-bold text-amber-950">
                  {bi(lang, 'আইটেম সংশোধনের অডিট ইতিহাস', 'Item Adjustment Audit History')}
                </div>
                {selectedBillDetail.adjustments.map((adj) => (
                  <div key={adj.id} className="text-amber-900">
                    • <strong>{bi(lang, adj.itemNameBn, adj.itemNameEn)}</strong>: {adj.previousQty} →{' '}
                    {adj.newQty} · {bi(lang, 'কারণ:', 'Reason:')} "{adj.reason}" · {adj.adjustedByName} (
                    {formatDhakaDateTime(adj.createdAt)})
                    {adj.wasAlreadyServed && (
                      <strong className="text-rose-700 ml-1">[Post-Service Authorized]</strong>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Financial Totals & Payment Collectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 text-sm">
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-700">
                  {bi(lang, 'পেমেন্ট রেকর্ডসমূহ', 'Payment Receipts')}
                </div>
                {selectedBillDetail.payments.length === 0 ? (
                  <div className="text-xs text-slate-500">No payments received yet</div>
                ) : (
                  selectedBillDetail.payments.map((p) => (
                    <div key={p.id} className="text-xs flex justify-between bg-slate-50 p-2 rounded-xl">
                      <span>
                        <strong>{p.method.toUpperCase()}</strong> · {p.collectedByName} (
                        {formatDhakaDateTime(p.collectedAt)})
                      </span>
                      <strong className="font-num text-emerald-700">{formatBdt(p.amountPaisa)}</strong>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-1.5 text-right">
                <div className="text-xs text-slate-500">
                  {bi(lang, 'মূল অর্ডার মোট:', 'Original Total:')}{' '}
                  <span className="font-num">{formatBdt(selectedBillDetail.originalTotalPaisa)}</span>
                </div>
                {selectedBillDetail.discountPaisa > 0 && (
                  <div className="text-xs text-slate-500">
                    {bi(lang, 'ডিসকাউন্ট:', 'Discount:')}{' '}
                    <span className="font-num">-{formatBdt(selectedBillDetail.discountPaisa)}</span>
                  </div>
                )}
                <div className="text-base font-extrabold text-slate-900">
                  {bi(lang, 'চূড়ান্ত বিল:', 'Final Bill:')}{' '}
                  <span className="font-num">{formatBdt(selectedBillDetail.finalTotalPaisa)}</span>
                </div>
                <div className="text-sm font-bold text-emerald-700">
                  {bi(lang, 'মোট জমা:', 'Received:')}{' '}
                  <span className="font-num">{formatBdt(selectedBillDetail.paidAmountPaisa)}</span>
                </div>
                {selectedBillDetail.dueAmountPaisa > 0 && (
                  <div className="text-sm font-bold text-rose-700">
                    {bi(lang, 'বাকি:', 'Due:')}{' '}
                    <span className="font-num">{formatBdt(selectedBillDetail.dueAmountPaisa)}</span>
                    {selectedBillDetail.dueNote && (
                      <div className="text-xs font-normal text-slate-600">
                        ({selectedBillDetail.dueNote})
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. OWNER DIRECT SALES RECORDING FORM (SEPARATE FROM WAITER INTERFACE)
// ============================================================================
interface OwnerDirectSalesViewProps {
  restaurantId: string;
  menuItems: MenuItem[];
  directSales: RestaurantBootstrapData['directSales'];
  lang: LanguageMode;
  onSaved: () => Promise<void>;
}

export const OwnerDirectSalesView: React.FC<OwnerDirectSalesViewProps> = ({
  restaurantId,
  menuItems,
  directSales,
  lang,
  onSaved,
}) => {
  const [lines, setLines] = useState<
    Array<{id: string; descriptionBn: string; descriptionEn: string; quantity: number; unitPriceTaka: string}>
  >([{id: makeIdempotencyKey(), descriptionBn: '', descriptionEn: '', quantity: 1, unitPriceTaka: ''}]);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [payType, setPayType] = useState<'full' | 'partial' | 'due'>('full');
  const [paidTakaInput, setPaidTakaInput] = useState('');
  const [dueReason, setDueReason] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  const quickPickMenuItem = (menuItemId: string) => {
    const found = menuItems.find((m) => m.id === menuItemId);
    if (!found) return;
    setLines((prev) => [
      ...prev.filter((l) => l.descriptionBn || l.descriptionEn),
      {
        id: makeIdempotencyKey(),
        descriptionBn: found.nameBn,
        descriptionEn: found.nameEn,
        quantity: 1,
        unitPriceTaka: String(paisaToTaka(found.pricePaisa)),
      },
    ]);
  };

  const totalTaka = lines.reduce(
    (acc, l) => acc + Math.max(1, l.quantity) * Math.max(0, Number(l.unitPriceTaka || 0)),
    0
  );
  const effectivePaidTaka =
    payType === 'full'
      ? totalTaka
      : payType === 'due'
        ? 0
        : Math.min(totalTaka, Math.max(0, Number(paidTakaInput || 0)));
  const remainingDueTaka = Math.max(0, totalTaka - effectivePaidTaka);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await apiFetch(`/api/restaurants/${restaurantId}/direct-sales`, {
        method: 'POST',
        body: JSON.stringify({
          items: lines.map((l) => ({
            descriptionBn: l.descriptionBn,
            descriptionEn: l.descriptionEn || l.descriptionBn,
            quantity: l.quantity,
            unitPriceTaka: Number(l.unitPriceTaka || 0),
          })),
          paidTaka: effectivePaidTaka,
          paymentMethod,
          dueReason,
          note,
          idempotencyKey: makeIdempotencyKey(),
        }),
      });
      setLines([{id: makeIdempotencyKey(), descriptionBn: '', descriptionEn: '', quantity: 1, unitPriceTaka: ''}]);
      setPayType('full');
      setPaidTakaInput('');
      setDueReason('');
      setNote('');
      setMsg({
        type: 'ok',
        text: bi(lang, 'ডাইরেক্ট সেল সফলভাবে সংরক্ষিত হয়েছে', 'Direct sale recorded and attributed to Owner'),
      });
      await onSaved();
    } catch (err) {
      setMsg({type: 'err', text: err instanceof Error ? err.message : 'Failed'});
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {bi(lang, 'মালিকের সরাসরি বিক্রয় (Direct Sale)', 'Owner Direct Sale Recording')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            {bi(
              lang,
              'ওয়েটার বা টেবিল অর্ডারের বাইরে সরাসরি কাউন্টার/পার্সেল বিক্রয় এখানে রেকর্ড করুন।',
              'Record counter, takeaway, or parcel sales processed directly by the owner.'
            )}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {bi(lang, 'মেনু থেকে দ্রুত নির্বাচন করুন (ঐচ্ছিক)', 'Quick-Fill from Menu Item (Optional)')}
            </label>
            <select
              value=""
              onChange={(e) => quickPickMenuItem(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
            >
              <option value="">{bi(lang, '+ মেনু আইটেম বেছে নিন...', '+ Pick a menu item...')}</option>
              {menuItems
                .filter((m) => !m.isArchived)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nameBn} / {m.nameEn} — {formatBdt(m.pricePaisa)}
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-3">
            {lines.map((line, idx) => (
              <div key={line.id} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">
                    {bi(lang, `আইটেম #${idx + 1}`, `Item #${idx + 1}`)}
                  </span>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((l) => l.id !== line.id))}
                      className="text-rose-600 hover:text-rose-800 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={line.descriptionBn}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.id === line.id ? {...l, descriptionBn: e.target.value, descriptionEn: e.target.value} : l
                      )
                    )
                  }
                  placeholder={bi(lang, 'খাবার বা বিক্রয়ের বিবরণ', 'Item or custom sale description')}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {bi(lang, 'পরিমাণ', 'Quantity')}
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={line.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) => (l.id === line.id ? {...l, quantity: Number(e.target.value || 1)} : l))
                        )
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white font-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {bi(lang, 'একক দাম (৳)', 'Unit Price (BDT)')}
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={line.unitPriceTaka}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) => (l.id === line.id ? {...l, unitPriceTaka: e.target.value} : l))
                        )
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white font-num text-sm"
                    />
                  </div>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {id: makeIdempotencyKey(), descriptionBn: '', descriptionEn: '', quantity: 1, unitPriceTaka: ''},
                ])
              }
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{bi(lang, 'আরও লাইন যোগ করুন', 'Add Another Line')}</span>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <span className="text-sm font-bold text-slate-700">{bi(lang, 'মোট বিক্রয় মূল্য', 'Total Amount')}</span>
            <span className="text-2xl font-extrabold font-num text-slate-900">
              {formatBdt(Math.round(totalTaka * 100))}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['full', bi(lang, 'সম্পূর্ণ নগদ/পেইড', 'Full Payment')],
                ['partial', bi(lang, 'আংশিক পেমেন্ট', 'Partial')],
                ['due', bi(lang, 'পুরোটা বাকি', 'Unpaid / Due')],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPayType(k)}
                className={`min-h-[46px] rounded-xl text-xs font-bold border ${
                  payType === k ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-200 text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {payType === 'partial' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {bi(lang, 'জমা নেওয়া টাকা (৳)', 'Payment Received (BDT)')}
              </label>
              <input
                type="number"
                min="0"
                required
                value={paidTakaInput}
                onChange={(e) => setPaidTakaInput(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
              />
            </div>
          )}

          {payType !== 'due' && (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {PAYMENT_METHODS.map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setPaymentMethod(pm.id as PaymentMethod)}
                  className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                    paymentMethod === pm.id
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  {bi(lang, pm.bn, pm.en)}
                </button>
              ))}
            </div>
          )}

          {remainingDueTaka > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
              <div className="text-xs font-bold text-amber-950">
                {bi(lang, 'বাকি থাকবে:', 'Remaining Due:')}{' '}
                <span className="font-num">{formatBdt(Math.round(remainingDueTaka * 100))}</span>
              </div>
              <input
                type="text"
                required
                value={dueReason}
                onChange={(e) => setDueReason(e.target.value)}
                placeholder={bi(lang, 'বাকির কারণ ও কাস্টমারের নাম লিখুন (আবশ্যক)', 'Customer name & due reason (Required)')}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-amber-300 bg-white text-sm"
              />
            </div>
          )}

          {msg && (
            <div
              className={`p-3.5 rounded-xl text-xs font-semibold ${
                msg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {msg.text}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[54px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>
              {saving
                ? bi(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...')
                : bi(lang, 'ডাইরেক্ট সেল সংরক্ষণ করুন', 'Save Direct Sale')}
            </span>
          </button>
        </form>
      </div>

      {/* Recent Direct Sales History */}
      <div className="lg:col-span-5 space-y-3">
        <h3 className="text-base font-bold text-slate-900">
          {bi(lang, 'সাম্প্রতিক ডাইরেক্ট সেলস', 'Recent Direct Sales')}
        </h3>
        <div className="rounded-3xl bg-white border border-slate-200 divide-y divide-slate-100">
          {directSales.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {bi(lang, 'এখনো কোনো ডাইরেক্ট সেল রেকর্ড নেই', 'No direct sales recorded yet')}
            </div>
          ) : (
            directSales.slice(0, 12).map((ds) => (
              <div key={ds.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold font-num text-slate-900">
                    DIRECT #{ds.saleNumber}
                  </span>
                  <span className="font-num text-sm font-extrabold text-slate-900">
                    {formatBdt(ds.totalPaisa)}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  {ds.items.map((i) => `${i.descriptionBn || i.descriptionEn} ×${i.quantity}`).join(', ')}
                </div>
                <div className="text-xs text-slate-500 flex justify-between pt-0.5">
                  <span>
                    {ds.paymentMethod.toUpperCase()} · {formatDhakaDateTime(ds.createdAt)}
                  </span>
                  {ds.dueAmountPaisa > 0 ? (
                    <span className="text-rose-700 font-bold font-num">
                      Due {formatBdt(ds.dueAmountPaisa)}
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-bold">Paid</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 3. MODULE 7: QR CODE GENERATOR, DOWNLOAD, PRINT & RESTAURANT SETTINGS
// ============================================================================
interface OwnerQrAndSettingsViewProps {
  restaurant: RestaurantBootstrapData['restaurant'];
  lang: LanguageMode;
  onUpdated: () => Promise<void>;
  onOpenPublicMenu: (slug: string) => void;
}

const QR_PALETTES = [
  {dark: '#0F172A', light: '#FFFFFF', label: 'Slate Classic'},
  {dark: '#065F46', light: '#F0FDF4', label: 'Emerald Fresh'},
  {dark: '#7C2314', light: '#FFFBEB', label: 'Bengali Heritage'},
  {dark: '#1E1B4B', light: '#FFFFFF', label: 'Midnight Royal'},
];

export const OwnerQrAndSettingsView: React.FC<OwnerQrAndSettingsViewProps> = ({
  restaurant,
  lang,
  onUpdated,
  onOpenPublicMenu,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [name, setName] = useState(restaurant.name);
  const [contactPhone, setContactPhone] = useState(restaurant.contactPhone);
  const [address, setAddress] = useState(restaurant.address);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const publicMenuUrl = `${window.location.origin}/menu/${restaurant.slug}`;
  const palette = QR_PALETTES[(restaurant.qrStyleVersion - 1) % QR_PALETTES.length];

  useEffect(() => {
    QRCode.toDataURL(publicMenuUrl, {
      width: 560,
      margin: 2,
      color: {
        dark: palette.dark,
        light: palette.light,
      },
    })
      .then(setQrDataUrl)
      .catch(console.error);
  }, [publicMenuUrl, palette.dark, palette.light]);

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${restaurant.slug}-menu-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleRegenerateVisualQr = async () => {
    setSaving(true);
    try {
      await apiFetch(`/api/restaurants/${restaurant.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({regenerateQrStyle: true}),
      });
      setMsg(
        bi(
          lang,
          'QR কোডের ভিজ্যুয়াল ডিজাইন নবায়ন হয়েছে (মেনু লিংক অপরিবর্তিত রয়েছে)',
          'Visual QR style regenerated without changing your stable public menu URL'
        )
      );
      await onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await apiFetch(`/api/restaurants/${restaurant.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({name, contactPhone, address}),
      });
      setMsg(bi(lang, 'রেস্তোরাঁর তথ্য সংরক্ষিত হয়েছে', 'Restaurant details saved'));
      await onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    const backup = await apiFetch<Record<string, unknown>>(
      `/api/restaurants/${restaurant.id}/export`
    );
    const blob = new Blob([JSON.stringify(backup, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${restaurant.slug}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* QR Poster Card (Print-Ready) */}
      <div className="lg:col-span-6 space-y-4">
        <div className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 text-center space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-700">
            <QrCode className="w-4 h-4" />
            <span>{bi(lang, 'ডিজিটাল মেনু QR কোড', 'Customer Digital Menu QR')}</span>
          </div>

          <h2 className="text-2xl font-extrabold text-slate-900">{restaurant.name}</h2>
          <p className="text-xs text-slate-500">{restaurant.address}</p>

          {qrDataUrl && (
            <div className="mx-auto w-60 h-60 p-3 rounded-3xl border-2 border-slate-200 bg-white flex items-center justify-center">
              <img
                src={qrDataUrl}
                alt={`QR Code for ${restaurant.name}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
          )}

          <div className="space-y-1">
            <div className="text-sm font-bold text-slate-900">
              স্ক্যান করে আমাদের মেনু দেখুন · Scan for Digital Menu
            </div>
            <div className="text-xs font-num text-slate-500 break-all">{publicMenuUrl}</div>
          </div>

          <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 no-print">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="min-h-[48px] px-4 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>{bi(lang, 'PNG ডাউনলোড করুন', 'Download PNG')}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 flex items-center justify-center gap-2 hover:bg-slate-50"
            >
              <Printer className="w-4 h-4" />
              <span>{bi(lang, 'প্রিন্ট / PDF কার্ড', 'Print / Save PDF')}</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={handleRegenerateVisualQr}
              className="min-h-[46px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{bi(lang, 'QR রঙ/স্টাইল বদলান', 'Regenerate QR Style')}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPublicMenu(restaurant.slug)}
              className="min-h-[46px] px-4 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-800 flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{bi(lang, 'পাবলিক মেনু খুলুন', 'Open Public Menu')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Restaurant Profile & Data Export */}
      <div className="lg:col-span-6 space-y-5 no-print">
        <form
          onSubmit={handleSaveSettings}
          className="rounded-3xl bg-white border border-slate-200 p-6 space-y-4"
        >
          <h3 className="text-lg font-bold text-slate-900">
            {bi(lang, 'রেস্তোরাঁর তথ্য ও সেটিংস', 'Restaurant Profile & Settings')}
          </h3>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {bi(lang, 'রেস্তোরাঁর নাম', 'Restaurant Name')}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {bi(lang, 'কাস্টমার যোগাযোগ নম্বর', 'Public Contact Number')}
            </label>
            <input
              type="tel"
              required
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {bi(lang, 'ঠিকানা', 'Address')}
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          {msg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {msg}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="min-h-[48px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
          >
            {bi(lang, 'সেটিংস সংরক্ষণ করুন', 'Save Settings')}
          </button>
        </form>

        <div className="rounded-3xl bg-white border border-slate-200 p-6 space-y-3">
          <h3 className="text-base font-bold text-slate-900">
            {bi(lang, 'ডাটা ব্যাকআপ ও এক্সপোর্ট', 'Data Backup & Migration Export')}
          </h3>
          <p className="text-xs text-slate-600">
            {bi(
              lang,
              'আপনার রেস্তোরাঁর সম্পূর্ণ মেনু, অর্ডার, বিল এবং বকেয়া হিসাব JSON ফাইলে ডাউনলোড করে রাখুন।',
              'Download a complete JSON snapshot of your menu, tables, orders, bills, and due records.'
            )}
          </p>
          <button
            type="button"
            onClick={handleExportBackup}
            className="min-h-[48px] px-4 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold text-slate-800 inline-flex items-center gap-2 hover:bg-slate-50"
          >
            <FileJson className="w-4 h-4" />
            <span>{bi(lang, 'সম্পূর্ণ ডাটা ডাউনলোড (JSON)', 'Export Restaurant Data')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
