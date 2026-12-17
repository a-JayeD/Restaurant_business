# UI/UX Design System — RasoiOS

## 1. Visual Language: Tactile Liquid Glass
RasoiOS pairs **frosted glass translucency** (`backdrop-blur-xl bg-white/85 border border-slate-200/80 shadow-sm`) with **high-contrast, daylight-legible Bangladeshi floor ergonomics**:
- **60% Neutral Canvas**: Soft cool alabaster (`#F8FAFC`) in operational interfaces to preserve battery & readability under fluorescent kitchen lighting.
- **30% Frosted Structural Surfaces**: Rounded 20px–24px single-elevation glass panels with crisp hairline dividers.
- **10% Semantic Action Accents**:
  - **Available / Confirm / Ready**: Emerald (`#059669` / `#10B981`) paired with Check/Dish icons + bilingual text.
  - **Occupied / Attention**: Crimson (`#DC2626` / `#E11D48`) paired with Users/Alert icons + bilingual text.
  - **Preparing / Kitchen Active**: Warm Amber (`#D97706`) paired with Flame/Timer icons + bilingual text.

## 2. Typography & Bilingual Pairing
- **Display & English UI**: `Plus Jakarta Sans` (600, 700)
- **Bangla Script**: `Hind Siliguri` (400, 500, 600, 700) — high x-height, clear vowel matras on low-DPI Android screens.
- **Classic / Editorial Menu Accent**: `Fraunces` (600, 700)
- **Monetary Figures & Order IDs**: `JetBrains Mono` with `font-variant-numeric: tabular-nums` so `৳` totals align vertically without jitter.

## 3. Touch, Accessibility & Low-Literacy Safeguards
- **56px Operational Touch Targets**: Primary floor actions (`নতুন অর্ডার / New Order`, `রান্না শুরু / Start Preparing`, `তৈরি হয়েছে / Ready`, `নিয়ে গেছি / Picked Up`, `বিল তৈরি / Make Bill`, `টেবিল খালি / TABLE IS EMPTY NOW`) enforce `min-h-[56px]`.
- **Never Color Alone**: Every table and ticket state pairs distinct surface tint + icon + explicit Bangla/English label.
- **Optional Audio Voice Guide**: Staff can toggle a speaker button in the top bar that uses `window.speechSynthesis` (`bn-BD` / `en-US` fallback) to announce order confirmation, ready alerts, and table empty states.
- **15% Mobile Sticky Cap**: Compact 56px top bar + optional bottom navigation bar remain well within the mobile viewport budget.

## 4. Five Digital Menu Templates
1. **Classic Restaurant (`classic`)**: Warm ivory paper tone, serif course headers (`Fraunces`), dotted price leaders, timeless fine-dining composure.
2. **Modern Cards (`modern_cards`)**: Appetizing 2-column/3-column visual dish cards, crisp photography/artwork headers, tactile category bar.
3. **Minimal Menu (`minimal`)**: Ultra-lightweight typographic list built for instant scanning on 3G connections.
4. **Premium Dark (`premium_dark`)**: Deep obsidian slate (`#0B0F17`) with champagne gold (`#E5C158`) accents for upscale lounges and steak/biryani houses.
5. **Bengali Heritage (`bengali_heritage`)**: Terracotta & mustard palette with subtle Jamdani geometric weave SVG header, celebrating Bangladeshi hospitality.
