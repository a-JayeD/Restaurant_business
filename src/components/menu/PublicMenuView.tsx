import {ArrowLeft, MapPin, Phone, Search} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {apiFetch} from '../../lib/api.ts';
import {formatBdt} from '../../lib/format.ts';
import {bi, primaryText, secondaryText} from '../../lib/i18n.ts';
import type {
  LanguageMode,
  MenuCategory,
  MenuItem,
  MenuTemplateSlug,
  PublicMenuPayload,
} from '../../types.ts';
import {DishArtwork} from '../common/DishArtwork.tsx';

interface MenuTemplateRendererProps {
  restaurantName: string;
  contactPhone: string;
  address: string;
  template: MenuTemplateSlug;
  categories: MenuCategory[];
  items: MenuItem[];
  lang: LanguageMode;
  onChangeLang: (l: LanguageMode) => void;
  isPreview?: boolean;
}

export const MenuTemplateRenderer: React.FC<MenuTemplateRendererProps> = ({
  restaurantName,
  contactPhone,
  address,
  template,
  categories,
  items,
  lang,
  onChangeLang,
  isPreview = false,
}) => {
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [search, setSearch] = useState('');

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories]
  );

  const visibleItems = useMemo(() => {
    return items.filter((it) => {
      if (it.isArchived) return false;
      if (selectedCat !== 'all' && it.categoryId !== selectedCat) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        it.nameBn.toLowerCase().includes(q) ||
        it.nameEn.toLowerCase().includes(q) ||
        it.descriptionBn.toLowerCase().includes(q) ||
        it.descriptionEn.toLowerCase().includes(q)
      );
    });
  }, [items, selectedCat, search]);

  const grouped = useMemo(() => {
    return activeCategories
      .map((cat) => ({
        category: cat,
        items: visibleItems.filter((it) => it.categoryId === cat.id),
      }))
      .filter((g) => g.items.length > 0);
  }, [activeCategories, visibleItems]);

  const isDark = template === 'premium_dark';
  const isHeritage = template === 'bengali_heritage';
  const isClassic = template === 'classic';

  const outerBg = isDark
    ? 'bg-[#0B0F17] text-slate-100'
    : isHeritage
      ? 'bg-[#FAF6F0] text-stone-900'
      : isClassic
        ? 'bg-[#FDFBF7] text-stone-900'
        : 'bg-slate-50 text-slate-900';

  return (
    <div className={`${outerBg} ${isPreview ? 'rounded-3xl overflow-hidden border border-slate-200' : 'min-h-screen'}`}>
      {/* Bengali Heritage Jamdani Geometric Banner */}
      {isHeritage && (
        <div className="bg-[#8F2D1B] text-amber-50 overflow-hidden">
          <svg viewBox="0 0 600 28" className="w-full h-5 opacity-45" preserveAspectRatio="none" aria-hidden="true">
            <pattern id="jamdani" width="40" height="28" patternUnits="userSpaceOnUse">
              <path d="M20 2L34 14L20 26L6 14Z" fill="none" stroke="#FCD34D" strokeWidth="1.8" />
              <circle cx="20" cy="14" r="3" fill="#FDE68A" />
            </pattern>
            <rect width="600" height="28" fill="url(#jamdani)" />
          </svg>
        </div>
      )}

      {/* Restaurant Identity Header */}
      <div
        className={`px-4 sm:px-8 pt-7 pb-6 border-b ${
          isDark
            ? 'border-slate-800 bg-[#101624]'
            : isHeritage
              ? 'border-amber-200/80 bg-[#F5EDE0]'
              : isClassic
                ? 'border-stone-200 bg-[#FAF6EE]'
                : 'border-slate-200 bg-white'
        }`}
      >
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1
              className={`text-2xl sm:text-4xl font-bold tracking-tight text-balance ${
                isClassic ? 'font-editorial' : ''
              } ${isDark ? 'text-[#E5C158]' : isHeritage ? 'text-[#7C2314]' : ''}`}
            >
              {restaurantName}
            </h1>
            <div
              className={`mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm ${
                isDark ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              {address && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{address}</span>
                </span>
              )}
              {contactPhone && (
                <span className="inline-flex items-center gap-1.5 font-num">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span>{contactPhone}</span>
                </span>
              )}
            </div>
          </div>

          {/* Customer Language Switcher */}
          <div
            className={`flex items-center p-1 rounded-xl w-fit shrink-0 ${
              isDark ? 'bg-slate-800/90 border border-slate-700' : 'bg-black/5'
            }`}
          >
            {(
              [
                ['bn_en', 'বাংলা + EN'],
                ['bn', 'বাংলা'],
                ['en', 'English'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLang(code)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  lang === code
                    ? isDark
                      ? 'bg-[#E5C158] text-slate-950'
                      : 'bg-white text-slate-900 shadow-xs'
                    : isDark
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Search & Interactive Category Filter */}
        <div className="max-w-5xl mx-auto mt-5 space-y-3">
          <div className="relative">
            <Search
              className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                isDark ? 'text-slate-500' : 'text-slate-400'
              }`}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi(lang, 'পছন্দের খাবার খুঁজুন...', 'Search dishes...')}
              className={`w-full min-h-[46px] pl-10 pr-4 rounded-xl text-sm focus:outline-none ${
                isDark
                  ? 'bg-slate-900/90 border border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-[#E5C158]'
                  : 'bg-white border border-slate-200/90 text-slate-900 focus:border-slate-900'
              }`}
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedCat === 'all'
                  ? isDark
                    ? 'bg-[#E5C158] text-slate-950'
                    : isHeritage
                      ? 'bg-[#8F2D1B] text-white'
                      : 'bg-slate-900 text-white'
                  : isDark
                    ? 'bg-slate-800/80 text-slate-300 hover:text-white'
                    : 'bg-white/90 border border-slate-200 text-slate-700 hover:bg-white'
              }`}
            >
              {bi(lang, 'সব খাবার', 'All Categories')}
            </button>
            {activeCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCat(c.id)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedCat === c.id
                    ? isDark
                      ? 'bg-[#E5C158] text-slate-950'
                      : isHeritage
                        ? 'bg-[#8F2D1B] text-white'
                        : 'bg-slate-900 text-white'
                    : isDark
                      ? 'bg-slate-800/80 text-slate-300 hover:text-white'
                      : 'bg-white/90 border border-slate-200 text-slate-700 hover:bg-white'
                }`}
              >
                {bi(lang, c.nameBn, c.nameEn)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Menu Content Body */}
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-10">
        {grouped.length === 0 ? (
          <div className="py-16 text-center text-sm opacity-70">
            {bi(lang, 'কোনো খাবার পাওয়া যায়নি', 'No menu items match your search')}
          </div>
        ) : (
          grouped.map(({category, items: catItems}) => (
            <section key={category.id} className="space-y-4">
              {/* Category Header */}
              <div
                className={`pb-2 border-b ${
                  isDark
                    ? 'border-[#E5C158]/25'
                    : isHeritage
                      ? 'border-[#8F2D1B]/25'
                      : 'border-slate-200'
                }`}
              >
                <h2
                  className={`text-xl sm:text-2xl font-bold ${
                    isClassic ? 'font-editorial' : ''
                  } ${isDark ? 'text-[#E5C158]' : isHeritage ? 'text-[#7C2314]' : ''}`}
                >
                  {primaryText(lang, category.nameBn, category.nameEn)}
                </h2>
                {secondaryText(lang, category.nameBn, category.nameEn) && (
                  <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {secondaryText(lang, category.nameBn, category.nameEn)}
                  </p>
                )}
              </div>

              {/* TEMPLATE 1: CLASSIC RESTAURANT */}
              {template === 'classic' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6 pt-1">
                  {catItems.map((it) => (
                    <div key={it.id} className={!it.isAvailable ? 'opacity-55' : ''}>
                      <div className="flex items-baseline gap-2">
                        <h3 className="font-editorial text-base sm:text-lg font-bold text-stone-900">
                          {primaryText(lang, it.nameBn, it.nameEn)}
                        </h3>
                        <div className="flex-1 border-b border-dotted border-stone-400 min-w-[24px]" />
                        <span className="font-num text-base font-bold text-stone-900 shrink-0">
                          {formatBdt(it.pricePaisa)}
                        </span>
                      </div>
                      {secondaryText(lang, it.nameBn, it.nameEn) && (
                        <div className="text-xs font-medium text-stone-600 mt-0.5">
                          {secondaryText(lang, it.nameBn, it.nameEn)}
                        </div>
                      )}
                      {(it.descriptionBn || it.descriptionEn) && (
                        <p className="text-xs sm:text-sm text-stone-600 mt-1 leading-relaxed">
                          {bi(lang, it.descriptionBn, it.descriptionEn)}
                        </p>
                      )}
                      {!it.isAvailable && (
                        <p className="text-xs font-semibold text-rose-700 mt-1">
                          {bi(lang, 'সাময়িকভাবে শেষ', 'Currently Sold Out')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* TEMPLATE 2: MODERN CARDS */}
              {template === 'modern_cards' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {catItems.map((it) => (
                    <article
                      key={it.id}
                      className={`rounded-2xl bg-white border border-slate-200 overflow-hidden flex flex-col justify-between ${
                        !it.isAvailable ? 'opacity-60' : ''
                      }`}
                    >
                      <div>
                        <DishArtwork
                          imageUrl={it.imageUrl}
                          artworkKey={it.artworkKey}
                          alt={it.nameEn || it.nameBn}
                          className="w-full h-44"
                        />
                        <div className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-bold text-slate-900 leading-snug">
                              {primaryText(lang, it.nameBn, it.nameEn)}
                            </h3>
                            <span className="font-num text-base font-bold text-emerald-700 shrink-0">
                              {formatBdt(it.pricePaisa)}
                            </span>
                          </div>
                          {secondaryText(lang, it.nameBn, it.nameEn) && (
                            <p className="text-xs font-medium text-slate-500 mt-0.5">
                              {secondaryText(lang, it.nameBn, it.nameEn)}
                            </p>
                          )}
                          {(it.descriptionBn || it.descriptionEn) && (
                            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                              {bi(lang, it.descriptionBn, it.descriptionEn)}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="px-4 pb-3.5 text-xs font-medium">
                        {it.isAvailable ? (
                          <span className="text-emerald-700">
                            {bi(lang, 'পাওয়া যাচ্ছে', 'Available')}
                          </span>
                        ) : (
                          <span className="text-rose-700">
                            {bi(lang, 'সাময়িক শেষ', 'Sold Out')}
                          </span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {/* TEMPLATE 3: MINIMAL MENU */}
              {template === 'minimal' && (
                <div className="divide-y divide-slate-200/80 bg-white rounded-2xl border border-slate-200 px-4 sm:px-6">
                  {catItems.map((it) => (
                    <div
                      key={it.id}
                      className={`py-4 flex items-start justify-between gap-4 ${
                        !it.isAvailable ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-bold text-slate-900">
                          {bi(lang, it.nameBn, it.nameEn)}
                        </h3>
                        {(it.descriptionBn || it.descriptionEn) && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            {bi(lang, it.descriptionBn, it.descriptionEn)}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-num text-sm sm:text-base font-bold text-slate-900">
                          {formatBdt(it.pricePaisa)}
                        </div>
                        {!it.isAvailable && (
                          <div className="text-[11px] font-semibold text-rose-600">
                            {bi(lang, 'শেষ', 'Sold Out')}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* TEMPLATE 4: PREMIUM DARK */}
              {template === 'premium_dark' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {catItems.map((it) => (
                    <div
                      key={it.id}
                      className={`rounded-2xl bg-[#131926] border border-slate-800/90 p-4 flex gap-4 ${
                        !it.isAvailable ? 'opacity-55' : ''
                      }`}
                    >
                      <DishArtwork
                        imageUrl={it.imageUrl}
                        artworkKey={it.artworkKey}
                        alt={it.nameEn || it.nameBn}
                        className="w-24 h-24 rounded-xl shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-bold text-white leading-snug">
                            {primaryText(lang, it.nameBn, it.nameEn)}
                          </h3>
                          <span className="font-num text-base font-bold text-[#E5C158] shrink-0">
                            {formatBdt(it.pricePaisa)}
                          </span>
                        </div>
                        {secondaryText(lang, it.nameBn, it.nameEn) && (
                          <div className="text-xs text-slate-400 mt-0.5">
                            {secondaryText(lang, it.nameBn, it.nameEn)}
                          </div>
                        )}
                        {(it.descriptionBn || it.descriptionEn) && (
                          <p className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                            {bi(lang, it.descriptionBn, it.descriptionEn)}
                          </p>
                        )}
                        {!it.isAvailable && (
                          <p className="text-xs font-semibold text-rose-400 mt-1.5">
                            {bi(lang, 'সাময়িক শেষ', 'Unavailable')}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* TEMPLATE 5: BENGALI HERITAGE */}
              {template === 'bengali_heritage' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {catItems.map((it) => (
                    <div
                      key={it.id}
                      className={`rounded-2xl bg-[#FFFDF9] border border-amber-200/90 p-4 flex gap-4 ${
                        !it.isAvailable ? 'opacity-55' : ''
                      }`}
                    >
                      <DishArtwork
                        imageUrl={it.imageUrl}
                        artworkKey={it.artworkKey}
                        alt={it.nameEn || it.nameBn}
                        className="w-24 h-24 rounded-xl shrink-0 border border-amber-200/60"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-bold text-[#6E1E11] leading-snug">
                            {it.nameBn || it.nameEn}
                          </h3>
                          <span className="font-num text-base font-bold text-[#9A3412] shrink-0">
                            {formatBdt(it.pricePaisa)}
                          </span>
                        </div>
                        {it.nameEn && it.nameEn !== it.nameBn && lang !== 'bn' && (
                          <div className="text-xs font-medium text-amber-900/70 mt-0.5">{it.nameEn}</div>
                        )}
                        {(it.descriptionBn || it.descriptionEn) && (
                          <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                            {bi(lang, it.descriptionBn, it.descriptionEn)}
                          </p>
                        )}
                        <div className="mt-2 text-xs font-semibold">
                          {it.isAvailable ? (
                            <span className="text-emerald-800">
                              {bi(lang, 'গরম পরিবেশনযোগ্য', 'Freshly Available')}
                            </span>
                          ) : (
                            <span className="text-rose-700">
                              {bi(lang, 'সাময়িক শেষ', 'Sold Out')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))
        )}
      </div>

      {/* Quiet Footer */}
      <footer
        className={`px-4 py-6 text-center text-xs border-t ${
          isDark ? 'border-slate-800 text-slate-500' : 'border-slate-200/70 text-slate-500'
        }`}
      >
        {bi(
          lang,
          'অর্ডার করতে আপনার টেবিলের ওয়েটারকে ডাকুন · ডিজিটাল মেনু',
          'Please call your table waiter to place an order · Digital QR Menu'
        )}
      </footer>
    </div>
  );
};

interface PublicMenuPageProps {
  slug: string;
  lang: LanguageMode;
  onChangeLang: (l: LanguageMode) => void;
  onBackToStaffLogin?: () => void;
}

export const PublicMenuPage: React.FC<PublicMenuPageProps> = ({
  slug,
  lang,
  onChangeLang,
  onBackToStaffLogin,
}) => {
  const [data, setData] = useState<PublicMenuPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<PublicMenuPayload>(`/api/public/menu/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Menu unavailable');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="text-lg font-bold text-slate-900">
            {bi(lang, 'ডিজিটাল মেনু লোড হচ্ছে...', 'Loading Digital Menu...')}
          </div>
          <div className="text-xs text-slate-500 font-num">/menu/{slug}</div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-xl font-bold text-slate-900">
          {bi(lang, 'মেনু পাওয়া যায়নি', 'Digital Menu Unavailable')}
        </h1>
        <p className="text-sm text-slate-600 mt-2 max-w-md">{error}</p>
        {onBackToStaffLogin && (
          <button
            type="button"
            onClick={onBackToStaffLogin}
            className="mt-6 min-h-[48px] px-5 rounded-2xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{bi(lang, 'স্টাফ লগইনে ফিরে যান', 'Back to Staff Login')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      {onBackToStaffLogin && (
        <div className="bg-slate-900 text-slate-300 px-4 py-2 text-xs flex items-center justify-between no-print">
          <span>{bi(lang, 'পাবলিক কাস্টমার QR মেনু ভিউ', 'Public Customer QR Menu View')}</span>
          <button
            type="button"
            onClick={onBackToStaffLogin}
            className="text-white font-semibold underline hover:no-underline"
          >
            {bi(lang, 'স্টাফ অ্যাপে ফিরুন', 'Return to App')}
          </button>
        </div>
      )}
      <MenuTemplateRenderer
        restaurantName={data.restaurant.name}
        contactPhone={data.restaurant.contactPhone}
        address={data.restaurant.address}
        template={data.restaurant.activeTemplateSlug}
        categories={data.categories}
        items={data.items}
        lang={lang}
        onChangeLang={onChangeLang}
      />
    </div>
  );
};
