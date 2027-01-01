import { memo, useEffect, useRef } from 'react';
import { formatPrice } from '../utils/format.ts';

interface LivePriceValueProps {
  price: number | null | undefined;
  className?: string;
}

export const LivePriceValue = memo(function LivePriceValue({
  price,
  className = '',
}: LivePriceValueProps) {
  const prevRef = useRef<number | null>(null);
  const spanRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return;
    const prev = prevRef.current;
    if (prev !== null && prev > 0 && price !== prev && spanRef.current) {
      const el = spanRef.current;
      el.classList.remove('qb-tick-up', 'qb-tick-down');
      // Force CSS animation restart without remounting the DOM node
      void el.offsetWidth;
      el.classList.add(price > prev ? 'qb-tick-up' : 'qb-tick-down');
    }
    prevRef.current = price;
  }, [price]);

  return (
    <span ref={spanRef} className={`font-mono tabular-nums ${className}`}>
      {formatPrice(price)}
    </span>
  );
});
