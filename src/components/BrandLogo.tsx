'use client';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

export function BrandLogo({ size = 'md', showTagline = false }: BrandLogoProps) {
  const iconBox =
    size === 'sm' ? 'w-7 h-7 text-xs' : size === 'lg' ? 'w-12 h-12 text-lg' : 'w-9 h-9 text-sm';
  const titleSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-3xl' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconBox} rounded-xl bg-caskDeep text-[#F5E6D3] flex items-center justify-center shadow-sm border border-[#4A2E1B] shrink-0 relative overflow-hidden`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 36" className="w-[72%] h-[72%]" fill="none">
          {/* Glencairn-inspired tulip glass + amber dram */}
          <path
            d="M12.5 6.5H23.5L22.2 15.2C21.8 18.2 24.4 20.5 24.4 23.6C24.4 26.8 21.6 29 18 29C14.4 29 11.6 26.8 11.6 23.6C11.6 20.5 14.2 18.2 13.8 15.2L12.5 6.5Z"
            stroke="#E8C9A0"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 22.8C14.4 21.9 21.6 21.9 23.5 22.8C23.5 25.8 21.2 28 18 28C14.8 28 12.5 25.8 12.5 22.8Z"
            fill="#C77B30"
          />
          <path d="M13.5 31.5H22.5" stroke="#E8C9A0" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </div>
      <div className="leading-none">
        <div className={`${titleSize} font-serif font-bold tracking-tight text-ink`}>
          Whisky<span className="text-amberBrand">Log</span>
        </div>
        {showTagline && (
          <div className="text-[11px] text-ash mt-1 tracking-wide">
            Pour · Nose · Remember
          </div>
        )}
      </div>
    </div>
  );
}
