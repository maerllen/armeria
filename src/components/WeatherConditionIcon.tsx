import React, { useEffect, useState } from 'react';
import {
  PlantaoWeatherDataset,
  ShiftWeatherCondition,
  fetchPlantaoWeatherForecast
} from '../utils/plantaoWeather';

interface WeatherConditionIconProps {
  condition?: ShiftWeatherCondition | null;
  period: 'D' | 'N';
  className?: string;
}

/**
 * Ícone SVG compacto e nítido da condição climática (sol claro / céu limpo,
 * parcialmente nublado, nublado, chuva ou tempestade) para exibição ao lado
 * do ícone de sol (D) ou fase lunar (N) na escala de plantão.
 */
export const WeatherConditionIcon: React.FC<WeatherConditionIconProps> = ({
  condition,
  period,
  className = 'w-3.5 h-3.5 shrink-0'
}) => {
  if (!condition) return null;

  const titleParts = [condition.label];
  if (typeof condition.rainProbPct === 'number' && condition.rainProbPct > 0) {
    titleParts.push(`${condition.rainProbPct}% chuva`);
  }
  if (typeof condition.tempMin === 'number' && typeof condition.tempMax === 'number') {
    titleParts.push(
      condition.tempMin === condition.tempMax
        ? `${condition.tempMax}°C`
        : `${condition.tempMin}°–${condition.tempMax}°C`
    );
  }
  const titleText = `${titleParts.join(' • ')} (${condition.sourceLabel})`;

  switch (condition.kind) {
    case 'CLEAR':
      if (period === 'D') {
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
              r="4.6"
              fill="#fde047"
              stroke="#facc15"
              strokeWidth="1.8"
            />
            <path
              d="M12 2.2v2.4M12 19.4v2.4M4.8 4.8l1.7 1.7M17.5 17.5l1.7 1.7M2.2 12h2.4M19.4 12h2.4M4.8 19.2l1.7-1.7M17.5 6.5l1.7-1.7"
              stroke="#fde047"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>
        );
      }
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          role="img"
          aria-label={titleText}
        >
          <title>{titleText}</title>
          <path
            d="M12 2.2l1.6 4.4L18 8.2l-4.4 1.6L12 14.2l-1.6-4.4L6 8.2l4.4-1.6L12 2.2z"
            fill="#bae6fd"
          />
          <path
            d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z"
            fill="#e0f2fe"
          />
          <circle cx="6.5" cy="17.5" r="1.4" fill="#7dd3fc" />
        </svg>
      );

    case 'PARTLY_CLOUDY':
      if (period === 'D') {
        return (
          <svg
            viewBox="0 0 24 24"
            className={className}
            role="img"
            aria-label={titleText}
          >
            <title>{titleText}</title>
            <circle cx="16.5" cy="7.5" r="3.4" fill="#fde047" stroke="#f59e0b" strokeWidth="1.4" />
            <path
              d="M16.5 1.8v1.5M22 7.5h-1.5M20.4 3.6l-1 1"
              stroke="#fde047"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M7.2 19h9.5a3.8 3.8 0 0 0 .5-7.55A5.2 5.2 0 0 0 7.1 10.6a3.7 3.7 0 0 0 .1 8.4Z"
              fill="#e2e8f0"
              stroke="#94a3b8"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        );
      }
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          role="img"
          aria-label={titleText}
        >
          <title>{titleText}</title>
          <path
            d="M18.2 3l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7.7-1.9z"
            fill="#bae6fd"
          />
          <path
            d="M7.2 19h9.5a3.8 3.8 0 0 0 .5-7.55A5.2 5.2 0 0 0 7.1 10.6a3.7 3.7 0 0 0 .1 8.4Z"
            fill="#cbd5e1"
            stroke="#94a3b8"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'CLOUDY':
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          role="img"
          aria-label={titleText}
        >
          <title>{titleText}</title>
          <path
            d="M6.8 18.5h10.8a4 4 0 0 0 .6-7.95A5.6 5.6 0 0 0 7.1 9.5a4.2 4.2 0 0 0-.3 9Z"
            fill="#cbd5e1"
            stroke="#64748b"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'RAIN':
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          role="img"
          aria-label={titleText}
        >
          <title>{titleText}</title>
          <path
            d="M6.6 14.4h10.9a3.6 3.6 0 0 0 .5-7.15A5.1 5.1 0 0 0 7.9 6.5a3.8 3.8 0 0 0-1.3 7.9Z"
            fill="#bae6fd"
            stroke="#38bdf8"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M8.5 17.4l-1.1 3.1M12.6 17.4l-1.1 3.1M16.7 17.4l-1.1 3.1"
            stroke="#38bdf8"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'STORM':
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          role="img"
          aria-label={titleText}
        >
          <title>{titleText}</title>
          <path
            d="M6.6 13.8h10.9a3.5 3.5 0 0 0 .5-6.95A5 5 0 0 0 7.9 6.1a3.7 3.7 0 0 0-1.3 7.7Z"
            fill="#94a3b8"
            stroke="#e2e8f0"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M13.2 13.2l-2.5 4.4h2.3l-1.4 4.1 4.2-5.3h-2.4l1.3-3.2z"
            fill="#facc15"
            stroke="#f59e0b"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
          <path
            d="M7.6 17.2l-.9 2.7"
            stroke="#38bdf8"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
  }
};

/**
 * Hook reutilizável para carregar a previsão climática gratuita (Open-Meteo)
 * para a cidade da unidade (com fallback automático para Belo Horizonte - MG).
 */
export function usePlantaoWeatherForecast(cityName?: string | null): PlantaoWeatherDataset | null {
  const [dataset, setDataset] = useState<PlantaoWeatherDataset | null>(null);

  useEffect(() => {
    let active = true;
    fetchPlantaoWeatherForecast(cityName)
      .then((data) => {
        if (active) setDataset(data);
      })
      .catch(() => {
        // Silencioso: nunca interrompe o funcionamento da escala
      });
    return () => {
      active = false;
    };
  }, [cityName]);

  return dataset;
}
