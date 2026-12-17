import {AlertTriangle, CheckCircle2, ChefHat, Clock, Flame} from 'lucide-react';
import React, {useCallback, useEffect, useState} from 'react';
import {useRealtime} from '../../hooks/useRealtime.ts';
import {apiFetch} from '../../lib/api.ts';
import {elapsedMinutesLabel, formatDhakaTime} from '../../lib/format.ts';
import {bi, playAlertChime, primaryText, secondaryText, speakVoiceAssist} from '../../lib/i18n.ts';
import type {LanguageMode, OrderRecord, RestaurantBootstrapData} from '../../types.ts';

interface ChefDashboardProps {
  restaurantId: string;
  lang: LanguageMode;
  voiceEnabled: boolean;
  onWsStatusChange?: (connected: boolean) => void;
}

export const ChefDashboard: React.FC<ChefDashboardProps> = ({
  restaurantId,
  lang,
  voiceEnabled,
  onWsStatusChange,
}) => {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'active' | 'ready'>('active');

  const fetchTickets = useCallback(async () => {
    try {
      const data = await apiFetch<RestaurantBootstrapData>(
        `/api/restaurants/${restaurantId}/bootstrap`
      );
      setOrders(data.activeOrders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load kitchen tickets');
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    fetchTickets();
    // Tick elapsed timers every 30s
    const timer = window.setInterval(() => {
      setOrders((prev) => [...prev]);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [fetchTickets]);

  const {wsConnected} = useRealtime(restaurantId, (msg) => {
    if (
      msg.event === 'order:created' ||
      msg.event === 'order:updated' ||
      msg.event === 'order:adjusted' ||
      msg.event === 'reconnected'
    ) {
      if (msg.event === 'order:created' || msg.event === 'order:adjusted') {
        playAlertChime(true);
        if (msg.event === 'order:created') {
          speakVoiceAssist(voiceEnabled, 'নতুন অর্ডার এসেছে', 'New kitchen order arrived');
        } else {
          speakVoiceAssist(voiceEnabled, 'অর্ডারে পরিবর্তন হয়েছে', 'Kitchen order modified');
        }
      }
      fetchTickets();
    }
  });

  useEffect(() => {
    onWsStatusChange?.(wsConnected);
  }, [wsConnected, onWsStatusChange]);

  const handleTransition = async (order: OrderRecord, nextStatus: 'preparing' | 'ready') => {
    setBusyOrderId(order.id);
    setError(null);
    try {
      await apiFetch(`/api/restaurants/${restaurantId}/orders/${order.id}/status`, {
        method: 'POST',
        body: JSON.stringify({status: nextStatus}),
      });
      if (nextStatus === 'preparing') {
        speakVoiceAssist(
          voiceEnabled,
          `অর্ডার ${order.orderNumber} রান্না শুরু`,
          `Order ${order.orderNumber} started preparing`
        );
      } else {
        speakVoiceAssist(
          voiceEnabled,
          `অর্ডার ${order.orderNumber} তৈরি হয়েছে`,
          `Order ${order.orderNumber} is ready`
        );
      }
      await fetchTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyOrderId(null);
    }
  };

  // Kitchen queue sorted oldest-first (FIFO) so chefs cook in arrival order
  const cookingQueue = orders
    .filter((o) => o.status === 'new' || o.status === 'preparing')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const readyQueue = orders
    .filter((o) => o.status === 'ready')
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const visibleTickets = filterMode === 'active' ? cookingQueue : readyQueue;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Ultra-simple High-Contrast Kitchen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <ChefHat className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {bi(lang, 'কিচেন অর্ডার বোর্ড', 'Kitchen Ticket Board')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              {bi(lang, 'বাকি রান্না:', 'To Cook:')}{' '}
              <strong className="font-num text-slate-900">{cookingQueue.length}</strong>
              {' · '}
              {bi(lang, 'ওয়েটার পিকআপের অপেক্ষায়:', 'Awaiting Waiter Pickup:')}{' '}
              <strong className="font-num text-emerald-700">{readyQueue.length}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-200/80 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setFilterMode('active')}
            className={`min-h-[48px] px-4 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
              filterMode === 'active' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            {bi(lang, 'চলমান অর্ডার', 'Cooking Queue')} ({cookingQueue.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('ready')}
            className={`min-h-[48px] px-4 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
              filterMode === 'ready' ? 'bg-emerald-700 text-white' : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            {bi(lang, 'তৈরি (পিকআপ বাকি)', 'Ready Queue')} ({readyQueue.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm font-bold text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-base font-medium text-slate-500">
          {bi(lang, 'অর্ডার লোড হচ্ছে...', 'Loading kitchen tickets...')}
        </div>
      ) : visibleTickets.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-14 text-center">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h2 className="mt-3 text-xl font-bold text-slate-900">
            {filterMode === 'active'
              ? bi(lang, 'কোনো পেন্ডিং রান্নার অর্ডার নেই', 'All caught up — no pending orders')
              : bi(lang, 'পিকআপের অপেক্ষায় কোনো অর্ডার নেই', 'No orders awaiting waiter pickup')}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {bi(
              lang,
              'ওয়েটার নতুন অর্ডার কনফার্ম করলে সাথে সাথে এখানে দেখা যাবে।',
              'New waiter orders appear here automatically in real time.'
            )}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibleTickets.map((order) => {
            const isNew = order.status === 'new';
            const isPrep = order.status === 'preparing';
            const isReady = order.status === 'ready';

            return (
              <article
                key={order.id}
                className={`rounded-3xl bg-white border-2 p-5 sm:p-6 flex flex-col justify-between gap-5 ${
                  order.hasKitchenModification
                    ? 'border-rose-500'
                    : isNew
                      ? 'border-slate-900'
                      : isPrep
                        ? 'border-amber-500'
                        : 'border-emerald-500'
                }`}
              >
                <div className="space-y-4">
                  {/* Ticket Header */}
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <div className="text-xl sm:text-2xl font-extrabold font-num text-slate-900">
                        ORDER #{order.orderNumber} — {bi(lang, `টেবিল ${order.tableNumber}`, `TABLE ${order.tableNumber}`)}
                      </div>
                      <div className="mt-1 text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
                        <span>{order.createdByName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-num">{formatDhakaTime(order.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                          <Clock className="w-3.5 h-3.5" />
                          {elapsedMinutesLabel(order.createdAt)}
                        </span>
                      </div>
                    </div>

                    {/* Explicit Icon + Text Status */}
                    <div className="text-right shrink-0">
                      {isNew && (
                        <span className="text-xs font-extrabold text-slate-900">
                          {bi(lang, 'নতুন অর্ডার', 'NEW')}
                        </span>
                      )}
                      {isPrep && (
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-700">
                          <Flame className="w-4 h-4" />
                          {bi(lang, 'রান্না চলছে', 'PREPARING')}
                        </span>
                      )}
                      {isReady && (
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          {bi(lang, 'তৈরি', 'READY')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Kitchen Modification Warning Banner */}
                  {order.hasKitchenModification && (
                    <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-900">
                      <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                      <div className="text-xs font-bold leading-snug">
                        {bi(
                          lang,
                          'সতর্কতা: ওয়েটার এই অর্ডারের পরিমাণ পরিবর্তন করেছেন!',
                          'ALERT: Item quantity on this ticket was updated!'
                        )}
                      </div>
                    </div>
                  )}

                  {/* Items List */}
                  <ul className="space-y-3">
                    {order.items.map((item) => {
                      const wasReduced = item.currentQuantity !== item.originalQuantity;
                      return (
                        <li
                          key={item.id}
                          className={`pb-2.5 border-b border-slate-100 last:border-b-0 ${
                            item.currentQuantity === 0 ? 'opacity-45 line-through' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                                {primaryText(lang, item.itemNameBn, item.itemNameEn)}
                              </div>
                              {secondaryText(lang, item.itemNameBn, item.itemNameEn) && (
                                <div className="text-xs text-slate-500">
                                  {secondaryText(lang, item.itemNameBn, item.itemNameEn)}
                                </div>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-xl sm:text-2xl font-extrabold font-num text-slate-900">
                                × {item.currentQuantity}
                              </span>
                              {wasReduced && (
                                <div className="text-[11px] font-bold text-rose-700 font-num">
                                  ({bi(lang, 'আগে ছিল', 'was')} {item.originalQuantity})
                                </div>
                              )}
                            </div>
                          </div>

                          {(item.customizations.length > 0 || item.customNote) && (
                            <div className="mt-1.5 text-xs font-bold text-amber-800 bg-amber-50/90 border border-amber-200/80 rounded-xl px-2.5 py-1.5">
                              {item.customizations.join(' · ')}
                              {item.customizations.length > 0 && item.customNote ? ' · ' : ''}
                              {item.customNote}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {order.notes && (
                    <div className="p-3 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800">
                      {bi(lang, 'নোট:', 'Note:')} {order.notes}
                    </div>
                  )}
                </div>

                {/* Single Massive Primary Action Button per State (56px+ height) */}
                <div>
                  {isNew && (
                    <button
                      type="button"
                      disabled={busyOrderId === order.id}
                      onClick={() => handleTransition(order, 'preparing')}
                      className="w-full min-h-[58px] rounded-2xl bg-amber-600 hover:bg-amber-700 active:scale-[0.99] text-white text-base sm:text-lg font-extrabold flex items-center justify-center gap-2.5 transition-all disabled:opacity-50"
                    >
                      <Flame className="w-5 h-5 shrink-0" />
                      <span>{bi(lang, 'রান্না শুরু / Start Preparing', 'Start Preparing')}</span>
                    </button>
                  )}

                  {isPrep && (
                    <button
                      type="button"
                      disabled={busyOrderId === order.id}
                      onClick={() => handleTransition(order, 'ready')}
                      className="w-full min-h-[58px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-base sm:text-lg font-extrabold flex items-center justify-center gap-2.5 transition-all disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-6 h-6 shrink-0" />
                      <span>{bi(lang, 'তৈরি হয়েছে / Mark Ready', 'Mark Ready')}</span>
                    </button>
                  )}

                  {isReady && (
                    <div className="w-full min-h-[54px] rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold flex items-center justify-center gap-2 px-4 text-center">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span>
                        {bi(
                          lang,
                          'ওয়েটারকে জানানো হয়েছে (পিকআপের অপেক্ষায়)',
                          'Waiters Notified — Awaiting Pickup'
                        )}
                      </span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
