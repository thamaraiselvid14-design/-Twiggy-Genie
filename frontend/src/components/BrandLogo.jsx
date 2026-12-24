import React from 'react';
import { Sparkles } from 'lucide-react';

export default function BrandLogo({ dark = false, size = 'md' }) {
  const iconBox = size === 'sm' ? 'h-8 w-8 rounded-lg' : 'h-10 w-10 rounded-xl';
  const titleSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconBox} bg-gradient-to-br from-brand-orange to-brand-amber text-white flex items-center justify-center shadow-sm`}
      >
        <Sparkles className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
      </div>
      <div className="leading-tight">
        <div
          className={`${titleSize} font-display font-extrabold tracking-tight ${
            dark ? 'text-white' : 'text-brand-ink'
          }`}
        >
          Twiggy <span className="text-brand-orange">Genie</span>
        </div>
      </div>
    </div>
  );
}
