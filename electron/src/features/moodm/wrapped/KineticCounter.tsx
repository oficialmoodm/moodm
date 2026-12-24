import React, { useEffect, useState } from 'react';

export interface KineticCounterProps {
  value: number;
  durationMs?: number;
  delayMs?: number;
  locale?: string;
  className?: string;
  suffix?: string;
}

const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

export const KineticCounter: React.FC<KineticCounterProps> = ({
  value,
  durationMs = 1400,
  delayMs = 150,
  locale = 'es-MX',
  className = '',
  suffix = '',
}) => {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    let rafId = 0;
    let startTime: number | null = null;
    setDisplayValue(0);

    const timeoutId = window.setTimeout(() => {
      const tick = (now: number) => {
        if (startTime === null) startTime = now;
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / durationMs, 1);
        const eased = easeOutExpo(progress);

        setDisplayValue(Math.round(eased * value));

        if (progress < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };

      rafId = requestAnimationFrame(tick);
    }, delayMs);

    return () => {
      clearTimeout(timeoutId);
      cancelAnimationFrame(rafId);
    };
  }, [value, durationMs, delayMs]);

  return (
    <span
      className={className}
      style={{ fontVariantNumeric: 'tabular-nums' }}
    >
      {new Intl.NumberFormat(locale).format(displayValue)}
      {suffix}
    </span>
  );
};
