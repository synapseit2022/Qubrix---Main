import { useId } from 'react';
import { useTheme } from '../context/ThemeContext.tsx';
import {
  buildQubrixEmblemDefs,
  buildQubrixEmblemMarkup,
} from '../utils/qubrixBrandVector.ts';

interface QubrixLogoProps {
  variant?: 'full' | 'compact' | 'mark' | 'hero';
  /** Optionally force light or dark surface styling */
  surface?: 'auto' | 'light' | 'dark' | 'alternate';
  className?: string;
}

/**
 * Official code-designed Qubrix by Zorted Labs logo component.
 * Renders the pure vector hexagonal 3D Q emblem with 3 glowing candlesticks,
 * neon orbital swoosh with upper-right flare, "Qubrix" wordmark with purple
 * diamond dot on the "i", and "by Zorted Labs" sub-line.
 * Always overrides legacy image slots so no old logo appears anywhere.
 */
export function QubrixLogo({
  variant = 'full',
  surface = 'auto',
  className = '',
}: QubrixLogoProps) {
  const uid = useId().replace(/:/g, '');
  const { isDark } = useTheme();
  const idPrefix = `qbl-${uid}`;

  const useDarkInk = surface === 'light' || (surface === 'auto' && !isDark);

  const emblemSvg = (sizeClass: string) => (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${sizeClass} shrink-0 transition-transform duration-300 ease-out group-hover:scale-[1.03]`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{
        __html: `<defs>${buildQubrixEmblemDefs(idPrefix)}</defs>${buildQubrixEmblemMarkup(idPrefix)}`,
      }}
    />
  );

  const wordmarkText = (sizeClass: string) => (
    <span
      className={`font-display font-extrabold tracking-[-0.03em] leading-none inline-flex items-baseline ${sizeClass} ${
        useDarkInk
          ? 'text-slate-900'
          : 'bg-gradient-to-b from-white via-slate-100 to-indigo-100 bg-clip-text text-transparent'
      }`}
    >
      <span>Qubr</span>
      <span className="relative inline-block">
        <span className="inline-block">ı</span>
        <span
          aria-hidden="true"
          className="absolute left-1/2 -translate-x-1/2 -top-[0.14em] w-[0.23em] h-[0.23em] rotate-45 rounded-[1px] bg-gradient-to-br from-fuchsia-400 via-purple-500 to-violet-600 shadow-[0_0_8px_rgba(192,38,211,0.55)]"
        />
      </span>
      <span>x</span>
    </span>
  );

  if (variant === 'mark') {
    return (
      <span
        className={`inline-flex items-center group select-none ${className}`}
        aria-label="Qubrix by Zorted Labs"
      >
        {emblemSvg('w-9 h-9')}
      </span>
    );
  }

  if (variant === 'hero') {
    return (
      <div
        className={`inline-flex flex-col items-center group select-none ${className}`}
        aria-label="Qubrix by Zorted Labs"
      >
        {emblemSvg('w-28 h-28 sm:w-32 sm:h-32')}
        <div className="mt-1.5 flex flex-col items-center">
          {wordmarkText('text-[36px] sm:text-[42px]')}
          <div className="mt-2 flex items-center gap-2.5 w-full justify-center">
            <span
              className={`h-[1px] w-10 bg-gradient-to-r from-transparent ${
                useDarkInk ? 'to-slate-400/80' : 'to-indigo-300/70'
              }`}
            />
            <span className="text-[11px] font-sans font-semibold tracking-wide leading-none whitespace-nowrap">
              <span className={useDarkInk ? 'text-indigo-600' : 'text-indigo-300'}>by </span>
              <span className={useDarkInk ? 'text-slate-900 font-bold' : 'text-white font-bold'}>
                Zorted Labs
              </span>
            </span>
            <span
              className={`h-[1px] w-10 bg-gradient-to-l from-transparent ${
                useDarkInk ? 'to-slate-400/80' : 'to-indigo-300/70'
              }`}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-2.5 group select-none ${className}`}
      aria-label="Qubrix by Zorted Labs"
    >
      {emblemSvg(variant === 'compact' ? 'w-9 h-9' : 'w-10 h-10')}
      <div className="min-w-0 flex flex-col">
        {wordmarkText(variant === 'compact' ? 'text-[17px]' : 'text-[20px]')}
        <div className="flex items-center gap-1.5 mt-[3px]">
          <span
            className={`h-[1px] w-2.5 bg-gradient-to-r from-transparent ${
              useDarkInk ? 'to-slate-400/75' : 'to-indigo-300/65'
            }`}
          />
          <span
            className={`font-sans font-semibold leading-none whitespace-nowrap ${
              variant === 'compact' ? 'text-[8.5px]' : 'text-[9.5px]'
            }`}
          >
            <span className={useDarkInk ? 'text-indigo-600' : 'text-indigo-300'}>by </span>
            <span className={useDarkInk ? 'text-slate-900 font-bold' : 'text-slate-100 font-bold'}>
              Zorted Labs
            </span>
          </span>
          <span
            className={`h-[1px] w-2.5 bg-gradient-to-l from-transparent ${
              useDarkInk ? 'to-slate-400/75' : 'to-indigo-300/65'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
