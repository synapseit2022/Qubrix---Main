import { useId } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  buildQubrixEmblemDefs,
  buildQubrixEmblemMarkup,
} from '../utils/qubrixBrandVector.ts';

interface QubrixLoginLoaderProps {
  visible: boolean;
  label?: string;
  sublabel?: string;
  /** Render inside a positioned parent card (`absolute`) or across the full screen (`fixed`). */
  fullscreen?: boolean;
}

/**
 * Animated official Qubrix by Zorted Labs hexagonal Q emblem shown during login.
 */
export function QubrixLoginLoader({
  visible,
  label = 'Authenticating session',
  sublabel = 'Verifying encrypted credentials...',
  fullscreen = true,
}: QubrixLoginLoaderProps) {
  const uid = useId().replace(/:/g, '');
  const idPrefix = `qbload-${uid}`;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          aria-label={label}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className={`${
            fullscreen ? 'fixed inset-0 z-[100]' : 'absolute inset-0 z-40 rounded-[inherit]'
          } flex items-center justify-center p-6 bg-slate-950/80 dark:bg-[#040614]/88 backdrop-blur-md`}
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(139,92,246,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.05) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: -6 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex flex-col items-center gap-5 px-9 py-8 rounded-2xl border border-violet-400/25 bg-[#07091B]/95 shadow-[0_24px_80px_-16px_rgba(0,0,0,0.9),0_0_0_1px_rgba(56,189,248,0.14)] max-w-xs w-full overflow-hidden"
          >
            {/* Ambient radial glows behind emblem */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 w-56 h-56 rounded-full bg-violet-600/22 blur-3xl qb-login-breathe"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-14 right-4 w-44 h-44 rounded-full bg-cyan-500/18 blur-3xl qb-login-breathe-delay"
            />

            {/* Animated Logo Emblem Container */}
            <div className="relative w-32 h-32 flex items-center justify-center">
              {/* Outer clockwise magenta/cyan orbit arc */}
              <svg
                viewBox="0 0 128 128"
                className="absolute inset-0 w-full h-full qb-login-spin-cw"
                aria-hidden="true"
              >
                <circle
                  cx="64"
                  cy="64"
                  r="58"
                  fill="none"
                  stroke="rgba(139,92,246,0.2)"
                  strokeWidth="1"
                />
                <circle
                  cx="64"
                  cy="64"
                  r="58"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray="68 296"
                />
                <circle
                  cx="64"
                  cy="64"
                  r="58"
                  fill="none"
                  stroke="#E879F9"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeDasharray="34 330"
                  strokeDashoffset="-180"
                />
              </svg>

              {/* Inner counter-rotating dashed lattice ring */}
              <svg
                viewBox="0 0 128 128"
                className="absolute inset-0 w-full h-full qb-login-spin-ccw"
                aria-hidden="true"
              >
                <circle
                  cx="64"
                  cy="64"
                  r="49"
                  fill="none"
                  stroke="rgba(165,180,252,0.25)"
                  strokeWidth="1"
                  strokeDasharray="4 8"
                />
              </svg>

              {/* Official Coded Hexagonal 3D Q Emblem */}
              <svg
                viewBox="0 0 120 120"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="relative w-20 h-20 qb-login-mark-float"
                aria-hidden="true"
                dangerouslySetInnerHTML={{
                  __html: `<defs>${buildQubrixEmblemDefs(idPrefix)}</defs>${buildQubrixEmblemMarkup(idPrefix)}`,
                }}
              />
            </div>

            {/* Brand Wordmark */}
            <div className="relative text-center space-y-1.5">
              <div className="flex items-center justify-center">
                <span className="font-display font-extrabold text-2xl tracking-[-0.03em] bg-gradient-to-b from-white via-slate-100 to-indigo-100 bg-clip-text text-transparent leading-none inline-flex items-baseline">
                  <span>Qubr</span>
                  <span className="relative inline-block">
                    <span className="inline-block">ı</span>
                    <span
                      aria-hidden="true"
                      className="absolute left-1/2 -translate-x-1/2 -top-[0.14em] w-[0.23em] h-[0.23em] rotate-45 rounded-[1px] bg-gradient-to-br from-fuchsia-400 via-purple-500 to-violet-600 shadow-[0_0_8px_rgba(192,38,211,0.65)]"
                    />
                  </span>
                  <span>x</span>
                </span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <span className="h-[1px] w-7 bg-gradient-to-r from-transparent to-indigo-300/70" />
                <span className="text-[10px] font-sans font-semibold leading-none whitespace-nowrap">
                  <span className="text-indigo-300">by </span>
                  <span className="text-white font-bold">Zorted Labs</span>
                </span>
                <span className="h-[1px] w-7 bg-gradient-to-l from-transparent to-indigo-300/70" />
              </div>
            </div>

            {/* Status Text */}
            <div className="relative text-center space-y-0.5">
              <div className="text-xs font-semibold text-slate-100 tracking-wide">{label}</div>
              <div className="text-[11px] font-mono text-slate-400">{sublabel}</div>
            </div>

            {/* Precision Horizontal Progress Rail */}
            <div className="relative w-full h-[2px] rounded-full bg-white/[0.08] overflow-hidden">
              <div className="absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-fuchsia-500 via-violet-400 to-cyan-400 qb-login-beam" />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
