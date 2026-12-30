import React, { useMemo } from 'react';
import { getLunarPhaseInfo } from '../utils/plantaoSchedule';

interface LunarPhaseIconProps {
  dateStr?: string | null;
  className?: string;
}

/**
 * Ícone SVG dinâmico da fase lunar (Hemisfério Sul / Brasil) para a data informada.
 */
export const LunarPhaseIcon: React.FC<LunarPhaseIconProps> = ({
  dateStr,
  className = 'w-3.5 h-3.5 text-emerald-300 shrink-0'
}) => {
  const info = useMemo(() => getLunarPhaseInfo(dateStr), [dateStr]);
  const titleText = `${info.label} (${info.illuminationPct}%)`;

  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      role="img"
      aria-label={titleText}
    >
      <title>{titleText}</title>
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.9"
      />
      {info.isFull ? (
        <circle cx="12" cy="12" r="9" fill="currentColor" />
      ) : info.litPathD ? (
        <path d={info.litPathD} fill="currentColor" />
      ) : null}
    </svg>
  );
};
