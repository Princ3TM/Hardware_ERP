import React from 'react';

export type LoadingVariant = 'brick_crane' | 'saw_gear' | 'classic_spinner';

interface HardwareLoaderProps {
  variant?: LoadingVariant;
  label?: string;
  compact?: boolean;
}

export const HardwareLoader: React.FC<HardwareLoaderProps> = ({
  variant,
  label = 'Loading workspace...',
  compact = false,
}) => {
  const activeVariant: LoadingVariant =
    variant ||
    (typeof document !== 'undefined'
      ? (document.documentElement.dataset.loader as LoadingVariant) || 'brick_crane'
      : 'brick_crane');

  return (
    <div
      className={`hw-loader-wrap ${compact ? 'compact' : ''}`}
      role="status"
      aria-live="polite"
    >
      {activeVariant === 'brick_crane' && (
        <div className="loader-bricks" aria-hidden="true">
          <div className="crane-line">
            <span className="crane-hook" />
          </div>
          <div className="brick-stack">
            <span className="brick brick-1" />
            <span className="brick brick-2" />
            <span className="brick brick-3" />
          </div>
        </div>
      )}
      {activeVariant === 'saw_gear' && (
        <div className="loader-saw-gear" aria-hidden="true">
          <div className="blueprint-ring" />
          <svg
            className="saw-blade-svg"
            viewBox="0 0 64 64"
            width="44"
            height="44"
          >
            <path
              d="M32 4 L37 15 L49 10 L46 22 L59 24 L49 32 L59 40 L46 42 L49 54 L37 49 L32 60 L27 49 L15 54 L18 42 L5 40 L15 32 L5 24 L18 22 L15 10 L27 15 Z"
              fill="currentColor"
            />
            <circle cx="32" cy="32" r="10" fill="var(--bg-surface, #fff)" />
            <circle cx="32" cy="32" r="4" fill="currentColor" />
          </svg>
        </div>
      )}
      {activeVariant === 'classic_spinner' && (
        <div className="loader-classic-spinner" aria-hidden="true" />
      )}
      {label && <span className="hw-loader-label">{label}</span>}
    </div>
  );
};
