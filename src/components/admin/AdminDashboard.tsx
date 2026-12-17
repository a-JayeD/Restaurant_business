import {
  Building2,
  CheckCircle2,
  CreditCard,
  Edit3,
  ExternalLink,
  KeyRound,
  PauseCircle,
  Plus,
  Search,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useState} from 'react';
import {apiFetch} from '../../lib/api.ts';
import {formatBdt, formatDhakaDateTime, paisaToTaka} from '../../lib/format.ts';
import {bi} from '../../lib/i18n.ts';
import type {
  AuditLogRecord,
  LanguageMode,
  RestaurantRecord,
  RestaurantStatus,
  SubscriptionRecord,
} from '../../types.ts';

interface AdminDashboardProps {
  lang: LanguageMode;
  onOpenPublicMenu: (slug: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({lang, onOpenPublicMenu}) => {
  const [restaurants, setRestaurants] = useState<RestaurantRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RestaurantStatus>('all');
  const [activeTab, setActiveTab] = useState<'restaurants' | 'subscriptions' | 'activity'>('restaurants');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingRest, setEditingRest] = useState<RestaurantRecord | null>(null);
  const [resetOwnerRest, setResetOwnerRest] = useState<RestaurantRecord | null>(null);
  const [subModalRest, setSubModalRest] = useState<RestaurantRecord | null>(null);

  // Create form state
  const [formRestName, setFormRestName] = useState('');
  const [formOwnerName, setFormOwnerName] = useState('');
  const [formOwnerPhone, setFormOwnerPhone] = useState('+8801');
  const [formContactPhone, setFormContactPhone] = useState('+8801');
  const [formAddress, setFormAddress] = useState('');
  const [formInitialPassword, setFormInitialPassword] = useState('');
  const [formMonthlyFeeTaka, setFormMonthlyFeeTaka] = useState('1500');
  const [formStatus, setFormStatus] = useState<RestaurantStatus>('active');
  const [submitting, setSubmitting] = useState(false);

  // Sub & Reset fields
  const [newOwnerPassword, setNewOwnerPassword] = useState('');
  const [subPeriod, setSubPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [subAmountTaka, setSubAmountTaka] = useState('1500');
  const [subStatus, setSubStatus] = useState<'paid' | 'due' | 'waived'>('paid');
  const [subNote, setSubNote] = useState('');

  const loadOverview = useCallback(async () => {
    try {
      setError(null);
      const data = await apiFetch<{
        restaurants: RestaurantRecord[];
        subscriptions: SubscriptionRecord[];
        auditLogs: AuditLogRecord[];
      }>('/api/admin/overview');
      setRestaurants(data.restaurants);
      setSubscriptions(data.subscriptions);
      setAuditLogs(data.auditLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load platform overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleCreateRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/admin/restaurants', {
        method: 'POST',
        body: JSON.stringify({
          restaurantName: formRestName,
          ownerName: formOwnerName,
          ownerPhone: formOwnerPhone,
          contactPhone: formContactPhone || formOwnerPhone,
          address: formAddress,
          initialPassword: formInitialPassword,
          monthlyFeeTaka: Number(formMonthlyFeeTaka || 0),
          status: formStatus,
        }),
      });
      setShowCreateModal(false);
      setFormRestName('');
      setFormOwnerName('');
      setFormOwnerPhone('+8801');
      setFormContactPhone('+8801');
      setFormAddress('');
      setFormInitialPassword('');
      setNotice(bi(lang, 'নতুন রেস্তোরাঁ ও মালিক অ্যাকাউন্ট তৈরি হয়েছে', 'Restaurant and owner account created'));
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create restaurant');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRest) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/restaurants/${editingRest.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: formRestName,
          contactPhone: formContactPhone,
          address: formAddress,
          monthlyFeeTaka: Number(formMonthlyFeeTaka || 0),
          status: formStatus,
        }),
      });
      setEditingRest(null);
      setNotice(bi(lang, 'রেস্তোরাঁর তথ্য আপডেট হয়েছে', 'Restaurant updated'));
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update restaurant');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRestaurantStatus = async (r: RestaurantRecord) => {
    const nextStatus: RestaurantStatus = r.status === 'active' ? 'inactive' : 'active';
    try {
      await apiFetch(`/api/admin/restaurants/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({status: nextStatus}),
      });
      setNotice(
        nextStatus === 'active'
          ? bi(lang, `${r.name} সক্রিয় করা হয়েছে`, `${r.name} activated`)
          : bi(lang, `${r.name} সাময়িক বন্ধ করা হয়েছে (সব হিসাব সংরক্ষিত)`, `${r.name} deactivated (records preserved)`)
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status change failed');
    }
  };

  const handleResetOwnerPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetOwnerRest) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/restaurants/${resetOwnerRest.id}/reset-owner-password`, {
        method: 'POST',
        body: JSON.stringify({newPassword: newOwnerPassword}),
      });
      setResetOwnerRest(null);
      setNewOwnerPassword('');
      setNotice(bi(lang, 'মালিকের পাসওয়ার্ড রিসেট করা হয়েছে', 'Owner password reset complete'));
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subModalRest) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/restaurants/${subModalRest.id}/subscriptions`, {
        method: 'POST',
        body: JSON.stringify({
          periodMonth: subPeriod,
          amountTaka: Number(subAmountTaka || 0),
          status: subStatus,
          note: subNote,
        }),
      });
      setSubModalRest(null);
      setSubNote('');
      setNotice(bi(lang, 'মাসিক ফি রেকর্ড সংরক্ষিত হয়েছে', 'Subscription fee record saved'));
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record fee');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRestaurants = restaurants.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      r.slug.toLowerCase().includes(q) ||
      (r.ownerName && r.ownerName.toLowerCase().includes(q)) ||
      (r.ownerPhone && r.ownerPhone.toLowerCase().includes(q)) ||
      r.address.toLowerCase().includes(q)
    );
  });

  const activeCount = restaurants.filter((r) => r.status === 'active').length;
  const totalMonthlyFeePaisa = restaurants
    .filter((r) => r.status === 'active')
    .reduce((acc, r) => acc + r.monthlyFeePaisa, 0);
  const totalCollectedSubPaisa = subscriptions
    .filter((s) => s.status === 'paid')
    .reduce((acc, s) => acc + s.amountPaisa, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Create CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {bi(lang, 'প্ল্যাটফর্ম অ্যাডমিন ড্যাশবোর্ড', 'Platform Admin Console')}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {bi(
              lang,
              'সব নিবন্ধিত রেস্তোরাঁ, মালিক অ্যাকাউন্ট এবং মাসিক ফি পরিচালনা',
              'Manage registered restaurants, owner credentials, and monthly fee records'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormRestName('');
            setFormOwnerName('');
            setFormOwnerPhone('+8801');
            setFormContactPhone('+8801');
            setFormAddress('');
            setFormInitialPassword('');
            setFormMonthlyFeeTaka('1500');
            setFormStatus('active');
            setShowCreateModal(true);
          }}
          className="min-h-[52px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors shrink-0"
        >
          <Plus className="w-5 h-5 shrink-0" />
          <span>{bi(lang, 'নতুন রেস্তোরাঁ যোগ করুন', 'Create Restaurant')}</span>
        </button>
      </div>

      {notice && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-900 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-700 font-bold px-2">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-900 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-rose-700 font-bold px-2">
            ✕
          </button>
        </div>
      )}

      {/* Platform KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white p-5 border border-slate-200">
          <div className="text-xs font-medium text-slate-500">
            {bi(lang, 'মোট রেস্তোরাঁ', 'Total Restaurants')}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-num text-slate-900">
            {restaurants.length}
          </div>
        </div>
        <div className="rounded-2xl bg-white p-5 border border-slate-200">
          <div className="text-xs font-medium text-slate-500">
            {bi(lang, 'সক্রিয় রেস্তোরাঁ', 'Active Accounts')}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-num text-emerald-700">
            {activeCount}
          </div>
        </div>
        <div className="rounded-2xl bg-white p-5 border border-slate-200">
          <div className="text-xs font-medium text-slate-500">
            {bi(lang, 'মাসিক নির্ধারিত ফি (সক্রিয়)', 'Active Monthly Fee Run-Rate')}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-num text-slate-900">
            {formatBdt(totalMonthlyFeePaisa)}
          </div>
        </div>
        <div className="rounded-2xl bg-white p-5 border border-slate-200">
          <div className="text-xs font-medium text-slate-500">
            {bi(lang, 'মোট সংগৃহীত সাবস্ক্রিপশন', 'Collected Subscriptions')}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-num text-slate-900">
            {formatBdt(totalCollectedSubPaisa)}
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1.5 bg-slate-200/70 p-1 rounded-2xl w-fit">
        {(
          [
            ['restaurants', bi(lang, 'রেস্তোরাঁ তালিকা', 'Restaurants')],
            ['subscriptions', bi(lang, 'মাসিক ফি রেকর্ড', 'Subscriptions')],
            ['activity', bi(lang, 'অ্যাক্টিভিটি লগ', 'Activity Overview')],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              activeTab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'restaurants' && (
        <div className="space-y-4">
          {/* Search & Status Filter */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={bi(
                  lang,
                  'রেস্তোরাঁ, মালিকের নাম বা মোবাইল নম্বর খুঁজুন...',
                  'Search restaurant, owner name, or phone...'
                )}
                className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-slate-200 overflow-x-auto">
              {(
                [
                  ['all', bi(lang, 'সব', 'All')],
                  ['active', bi(lang, 'সক্রিয়', 'Active')],
                  ['inactive', bi(lang, 'নিষ্ক্রিয়', 'Inactive')],
                  ['suspended', bi(lang, 'স্থগিত', 'Suspended')],
                ] as const
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    statusFilter === st ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">Loading restaurants...</div>
          ) : filteredRestaurants.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-200 p-12 text-center">
              <Building2 className="w-10 h-10 text-slate-400 mx-auto" />
              <h3 className="mt-3 text-base font-bold text-slate-900">
                {bi(lang, 'কোনো রেস্তোরাঁ পাওয়া যায়নি', 'No restaurants found')}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {bi(
                  lang,
                  'উপরের "নতুন রেস্তোরাঁ যোগ করুন" বাটনে ক্লিক করে প্রথম রেস্তোরাঁ খুলুন।',
                  'Click Create Restaurant above to onboard a restaurant.'
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRestaurants.map((r) => (
                <div
                  key={r.id}
                  className="rounded-3xl bg-white border border-slate-200 p-6 flex flex-col justify-between gap-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold text-slate-900">{r.name}</h3>
                        <div className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span className="font-num">/menu/{r.slug}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDhakaDateTime(r.createdAt)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs font-bold shrink-0">
                        {r.status === 'active' ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span className="text-emerald-700">{bi(lang, 'সক্রিয়', 'Active')}</span>
                          </>
                        ) : (
                          <>
                            <PauseCircle className="w-4 h-4 text-rose-600" />
                            <span className="text-rose-700">
                              {r.status === 'suspended'
                                ? bi(lang, 'স্থগিত', 'Suspended')
                                : bi(lang, 'নিষ্ক্রিয়', 'Inactive')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-slate-500">{bi(lang, 'মালিক', 'Owner')}</div>
                        <div className="font-semibold text-slate-900 mt-0.5">{r.ownerName || '—'}</div>
                        <div className="font-num text-slate-600">{r.ownerPhone || r.contactPhone}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">{bi(lang, 'মাসিক ফি', 'Monthly Fee')}</div>
                        <div className="font-bold font-num text-slate-900 text-sm mt-0.5">
                          {formatBdt(r.monthlyFeePaisa)}
                        </div>
                        <div className="text-slate-600 truncate" title={r.address}>
                          {r.address}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFormRestName(r.name);
                        setFormContactPhone(r.contactPhone);
                        setFormAddress(r.address);
                        setFormMonthlyFeeTaka(String(paisaToTaka(r.monthlyFeePaisa)));
                        setFormStatus(r.status);
                        setEditingRest(r);
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{bi(lang, 'সম্পাদনা', 'Edit')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSubAmountTaka(String(paisaToTaka(r.monthlyFeePaisa)));
                        setSubModalRest(r);
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>{bi(lang, 'ফি রেকর্ড', 'Fee')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNewOwnerPassword('');
                        setResetOwnerRest(r);
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{bi(lang, 'পাসওয়ার্ড রিসেট', 'Reset Owner')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleRestaurantStatus(r)}
                      className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                        r.status === 'active'
                          ? 'border border-rose-200 text-rose-700 hover:bg-rose-50'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      <span>
                        {r.status === 'active'
                          ? bi(lang, 'নিষ্ক্রিয় করুন', 'Deactivate')
                          : bi(lang, 'পুনরায় চালু', 'Restore')}
                      </span>
                    </button>

                    {r.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => onOpenPublicMenu(r.slug)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 ml-auto"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{bi(lang, 'মেনু', 'Menu')}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'subscriptions' && (
        <div className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
          {subscriptions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {bi(lang, 'কোনো মাসিক ফি রেকর্ড নেই', 'No subscription records yet')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {subscriptions.map((s) => (
                <div key={s.id} className="p-4 sm:px-6 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{s.restaurantName}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      <span className="font-num">{s.periodMonth}</span>
                      {s.note && ` · ${s.note}`}
                      {' · '}
                      <span>{formatDhakaDateTime(s.createdAt)}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold font-num text-slate-900">{formatBdt(s.amountPaisa)}</div>
                    <div
                      className={`text-xs font-semibold ${
                        s.status === 'paid'
                          ? 'text-emerald-700'
                          : s.status === 'due'
                            ? 'text-rose-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {s.status.toUpperCase()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'activity' && (
        <div className="rounded-3xl bg-white border border-slate-200 overflow-hidden divide-y divide-slate-100">
          {auditLogs.map((log) => (
            <div key={log.id} className="p-4 sm:px-6 flex items-center justify-between gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-900">{log.action.replace(/_/g, ' ')}</div>
                <div className="text-slate-500 mt-0.5">
                  {log.actorName} · {log.entityType}
                </div>
              </div>
              <div className="font-num text-slate-500 shrink-0">{formatDhakaDateTime(log.createdAt)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Create Restaurant Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-7 border border-slate-200 shadow-xl my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {bi(lang, 'নতুন রেস্তোরাঁ অ্যাকাউন্ট তৈরি', 'Create Restaurant Account')}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRestaurant} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'রেস্তোরাঁর নাম', 'Restaurant Name')}
                </label>
                <input
                  type="text"
                  required
                  value={formRestName}
                  onChange={(e) => setFormRestName(e.target.value)}
                  placeholder="যেমন: সুলতান ডাইন / Sultan's Dine"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'মালিকের নাম', 'Owner Name')}
                  </label>
                  <input
                    type="text"
                    required
                    value={formOwnerName}
                    onChange={(e) => setFormOwnerName(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'মালিকের মোবাইল নম্বর (লগইন)', 'Owner Login Phone')}
                  </label>
                  <input
                    type="tel"
                    required
                    value={formOwnerPhone}
                    onChange={(e) => setFormOwnerPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'রেস্তোরাঁর যোগাযোগ নম্বর', 'Restaurant Contact Phone')}
                  </label>
                  <input
                    type="tel"
                    required
                    value={formContactPhone}
                    onChange={(e) => setFormContactPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'মালিকের প্রাথমিক পাসওয়ার্ড', 'Initial Owner Password')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={formInitialPassword}
                    onChange={(e) => setFormInitialPassword(e.target.value)}
                    placeholder="কমপক্ষে ৬ অক্ষর"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'ঠিকানা / লোকেশন', 'Location / Address')}
                </label>
                <input
                  type="text"
                  required
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'মাসিক ফি (৳)', 'Monthly Fee (BDT)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formMonthlyFeeTaka}
                    onChange={(e) => setFormMonthlyFeeTaka(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'অ্যাকাউন্ট স্ট্যাটাস', 'Account Status')}
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as RestaurantStatus)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="active">Active (সক্রিয়)</option>
                    <option value="inactive">Inactive (নিষ্ক্রিয়)</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {submitting
                    ? bi(lang, 'তৈরি হচ্ছে...', 'Creating...')
                    : bi(lang, 'রেস্তোরাঁ তৈরি করুন', 'Create Restaurant')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Restaurant Modal */}
      {editingRest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {bi(lang, 'রেস্তোরাঁ সম্পাদনা', 'Edit Restaurant')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRest(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateRestaurant} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'রেস্তোরাঁর নাম', 'Restaurant Name')}
                </label>
                <input
                  type="text"
                  required
                  value={formRestName}
                  onChange={(e) => setFormRestName(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'যোগাযোগ নম্বর', 'Contact Number')}
                </label>
                <input
                  type="tel"
                  required
                  value={formContactPhone}
                  onChange={(e) => setFormContactPhone(e.target.value)}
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
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'মাসিক ফি (৳)', 'Monthly Fee (BDT)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formMonthlyFeeTaka}
                    onChange={(e) => setFormMonthlyFeeTaka(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 font-num text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'স্ট্যাটাস', 'Status')}
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as RestaurantStatus)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRest(null)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'সংরক্ষণ করুন', 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Owner Password Modal */}
      {resetOwnerRest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {bi(lang, 'মালিকের পাসওয়ার্ড রিসেট', 'Reset Owner Password')}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {resetOwnerRest.name} · {resetOwnerRest.ownerName} ({resetOwnerRest.ownerPhone})
            </p>
            <form onSubmit={handleResetOwnerPwd} className="mt-4 space-y-4">
              <input
                type="password"
                required
                minLength={6}
                value={newOwnerPassword}
                onChange={(e) => setNewOwnerPassword(e.target.value)}
                placeholder={bi(lang, 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'New password (min 6 chars)')}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetOwnerRest(null)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] px-5 rounded-xl bg-slate-900 text-white text-sm font-bold"
                >
                  {bi(lang, 'রিসেট নিশ্চিত করুন', 'Confirm Reset')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Subscription Modal */}
      {subModalRest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 border border-slate-200 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {bi(lang, 'মাসিক ফি রেকর্ড যোগ করুন', 'Record Monthly Subscription Fee')}
            </h3>
            <p className="text-xs text-slate-500 mt-1">{subModalRest.name}</p>
            <form onSubmit={handleRecordSubscription} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'মাস (YYYY-MM)', 'Billing Month')}
                  </label>
                  <input
                    type="month"
                    required
                    value={subPeriod}
                    onChange={(e) => setSubPeriod(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 font-num text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {bi(lang, 'পরিমাণ (৳)', 'Amount (BDT)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={subAmountTaka}
                    onChange={(e) => setSubAmountTaka(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 font-num text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'স্ট্যাটাস', 'Payment Status')}
                </label>
                <select
                  value={subStatus}
                  onChange={(e) => setSubStatus(e.target.value as 'paid' | 'due' | 'waived')}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="paid">Paid (পরিশোধিত)</option>
                  <option value="due">Due (বকেয়া)</option>
                  <option value="waived">Waived (মওকুফ)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {bi(lang, 'নোট', 'Note')}
                </label>
                <input
                  type="text"
                  value={subNote}
                  onChange={(e) => setSubNote(e.target.value)}
                  placeholder="bKash / Cash reference"
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubModalRest(null)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-semibold"
                >
                  {bi(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[48px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-bold"
                >
                  {bi(lang, 'সংরক্ষণ করুন', 'Save Record')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
