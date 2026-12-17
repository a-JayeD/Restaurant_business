import React, {useState} from 'react';

interface DishArtworkProps {
  imageUrl?: string | null;
  artworkKey?: string;
  alt: string;
  className?: string;
}

const ARTWORK_PALETTES: Record<string, {bg: string; fg: string; accent: string}> = {
  biryani: {bg: 'from-amber-100 to-orange-50', fg: '#9a3412', accent: '#ea580c'},
  kebab: {bg: 'from-rose-100 to-amber-50', fg: '#9f1239', accent: '#e11d48'},
  curry: {bg: 'from-orange-100 to-yellow-50', fg: '#7c2d12', accent: '#d97706'},
  momo: {bg: 'from-emerald-100 to-teal-50', fg: '#065f46', accent: '#10b981'},
  burger: {bg: 'from-amber-100 to-lime-50', fg: '#78350f', accent: '#f59e0b'},
  drink: {bg: 'from-teal-100 to-cyan-50', fg: '#115e59', accent: '#0d9488'},
  tea: {bg: 'from-stone-200 to-amber-100', fg: '#57534e', accent: '#b45309'},
  dessert: {bg: 'from-yellow-100 to-rose-50', fg: '#854d0e', accent: '#eab308'},
  water: {bg: 'from-sky-100 to-slate-50', fg: '#075985', accent: '#0284c7'},
};

export const DishArtwork: React.FC<DishArtworkProps> = ({
  imageUrl,
  artworkKey = 'biryani',
  alt,
  className = 'w-full h-36',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${className} object-cover`}
      />
    );
  }

  const palette = ARTWORK_PALETTES[artworkKey] || ARTWORK_PALETTES.biryani;

  return (
    <div
      className={`${className} bg-gradient-to-br ${palette.bg} flex items-center justify-center relative overflow-hidden select-none`}
      aria-label={alt}
    >
      <svg viewBox="0 0 160 120" className="w-24 h-20" fill="none" aria-hidden="true">
        {artworkKey === 'drink' || artworkKey === 'water' ? (
          <>
            <path d="M56 26H104L98 96C97.5 100 94 103 90 103H70C66 103 62.5 100 62 96L56 26Z" fill="white" fillOpacity="0.85" stroke={palette.fg} strokeWidth="3.5" />
            <path d="M60 52C70 48 90 56 100 52L97 94H63L60 52Z" fill={palette.accent} fillOpacity="0.35" />
            <path d="M84 14L74 74" stroke={palette.fg} strokeWidth="3" strokeLinecap="round" />
          </>
        ) : artworkKey === 'tea' ? (
          <>
            <path d="M46 46H102V76C102 90 90 98 74 98C58 98 46 90 46 76V46Z" fill="white" fillOpacity="0.9" stroke={palette.fg} strokeWidth="3.5" />
            <path d="M102 54H112C118 54 122 58 122 64C122 70 118 74 112 74H102" stroke={palette.fg} strokeWidth="3.5" />
            <path d="M64 26C64 32 68 34 68 40M78 22C78 28 82 30 82 36" stroke={palette.accent} strokeWidth="3" strokeLinecap="round" />
            <line x1="38" y1="102" x2="110" y2="102" stroke={palette.fg} strokeWidth="3.5" strokeLinecap="round" />
          </>
        ) : artworkKey === 'burger' ? (
          <>
            <path d="M42 56C42 38 58 28 80 28C102 28 118 38 118 56H42Z" fill={palette.accent} fillOpacity="0.55" stroke={palette.fg} strokeWidth="3.5" />
            <rect x="38" y="62" width="84" height="12" rx="6" fill={palette.fg} />
            <path d="M44 80H116C116 90 106 96 80 96C54 96 44 90 44 80Z" fill="white" fillOpacity="0.9" stroke={palette.fg} strokeWidth="3.5" />
          </>
        ) : (
          <>
            <ellipse cx="80" cy="82" rx="52" ry="18" fill="white" fillOpacity="0.9" stroke={palette.fg} strokeWidth="3.5" />
            <path d="M42 78C46 54 62 42 80 42C98 42 114 54 118 78" fill={palette.accent} fillOpacity="0.38" stroke={palette.fg} strokeWidth="3.5" />
            <circle cx="70" cy="64" r="4" fill={palette.fg} />
            <circle cx="88" cy="60" r="3.5" fill={palette.accent} />
            <circle cx="82" cy="72" r="3.5" fill={palette.fg} />
            <path d="M68 24C68 30 72 32 72 36M86 20C86 26 90 28 90 34" stroke={palette.accent} strokeWidth="2.8" strokeLinecap="round" />
          </>
        )}
      </svg>
    </div>
  );
};
