import { useState } from 'react';
import { TUNER_FIELDS } from '../config';
import type { PhysicsSquishConfig } from '../types';

interface FloatingDockProps {
  count: number;
  maxCount: number;
  autoFilling: boolean;
  config: PhysicsSquishConfig;
  onToggleAutoFill: () => void;
  onBoop: () => void;
  onClear: () => void;
  onChangeConfig: <K extends keyof PhysicsSquishConfig>(
    key: K,
    value: PhysicsSquishConfig[K],
  ) => void;
  onResetConfig: () => void;
}

export function FloatingDock({
  count,
  maxCount,
  autoFilling,
  config,
  onToggleAutoFill,
  onBoop,
  onClear,
  onChangeConfig,
  onResetConfig,
}: FloatingDockProps) {
  const [tunerOpen, setTunerOpen] = useState(false);

  const isFull = count >= maxCount;
  const isEmpty = count === 0;
  const fillPercent = Math.min(100, Math.round((count / Math.max(1, maxCount)) * 100));

  const physicsFields = TUNER_FIELDS.filter((f) => f.group === 'physics');
  const squishFields = TUNER_FIELDS.filter((f) => f.group === 'squish');

  return (
    <div className="plushie-dock-anchor">
      {/* Collapsible Physics & Squish Tuner */}
      {tunerOpen && (
        <section
          id="plushie-tuner-panel"
          className="plushie-tuner"
          aria-label="Physics and Squish Tuner"
        >
          <header className="plushie-tuner-header">
            <span className="plushie-tuner-title">Physics &amp; Squish Tuner</span>
            <div className="plushie-tuner-header-actions">
              <button
                id="btn-reset-tuner"
                type="button"
                className="plushie-tuner-reset"
                onClick={onResetConfig}
              >
                Reset
              </button>
              <button
                id="btn-close-tuner"
                type="button"
                className="plushie-tuner-close"
                aria-label="Close tuner"
                onClick={() => setTunerOpen(false)}
              >
                ×
              </button>
            </div>
          </header>

          <div className="plushie-tuner-columns">
            <div className="plushie-tuner-group">
              <div className="plushie-tuner-group-label">Physics</div>
              {physicsFields.map((field) => {
                const value = config[field.key];
                return (
                  <label key={field.key} className="plushie-slider-row">
                    <span className="plushie-slider-meta">
                      <span className="plushie-slider-name">{field.label}</span>
                      <span className="plushie-slider-val">{field.format(value)}</span>
                    </span>
                    <input
                      id={`slider-${field.key}`}
                      type="range"
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={value}
                      onChange={(e) =>
                        onChangeConfig(field.key, parseFloat(e.target.value))
                      }
                      className="plushie-slider"
                    />
                  </label>
                );
              })}
            </div>

            <div className="plushie-tuner-group">
              <div className="plushie-tuner-group-label">Squish &amp; Jelly</div>
              {squishFields.map((field) => {
                const value = config[field.key];
                return (
                  <label key={field.key} className="plushie-slider-row">
                    <span className="plushie-slider-meta">
                      <span className="plushie-slider-name">{field.label}</span>
                      <span className="plushie-slider-val">{field.format(value)}</span>
                    </span>
                    <input
                      id={`slider-${field.key}`}
                      type="range"
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={value}
                      onChange={(e) =>
                        onChangeConfig(field.key, parseFloat(e.target.value))
                      }
                      className="plushie-slider"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Main Floating Dock */}
      <nav id="plushie-floating-dock" className="plushie-dock" aria-label="Plushie sandbox controls">
        {/* FILL / FULL Counter */}
        <div
          id="plushie-counter"
          className={`plushie-counter ${isFull ? 'is-full' : ''}`}
          aria-live="polite"
        >
          <span className="plushie-counter-badge">{isFull ? 'FULL' : 'FILL'}</span>
          <span className="plushie-counter-nums">
            {String(count).padStart(2, '0')}
            <span className="plushie-counter-sep">/</span>
            {maxCount}
          </span>
          <span className="plushie-counter-bar" aria-hidden="true">
            <span
              className="plushie-counter-bar-fill"
              style={{ width: `${fillPercent}%` }}
            />
          </span>
        </div>

        <span className="plushie-dock-divider" aria-hidden="true" />

        {/* Auto-Fill */}
        <button
          id="btn-auto-fill"
          type="button"
          className={`plushie-dock-btn ${autoFilling ? 'is-active' : ''}`}
          disabled={isFull}
          onClick={onToggleAutoFill}
        >
          {autoFilling ? 'Pause' : 'Auto-Fill'}
        </button>

        {/* Boop */}
        <button
          id="btn-boop"
          type="button"
          className="plushie-dock-btn"
          disabled={isEmpty}
          onClick={onBoop}
        >
          Boop
        </button>

        {/* Clear */}
        <button
          id="btn-clear"
          type="button"
          className="plushie-dock-btn plushie-dock-btn-subtle"
          disabled={isEmpty && !autoFilling}
          onClick={onClear}
        >
          Clear
        </button>

        <span className="plushie-dock-divider" aria-hidden="true" />

        {/* Collapsible Tuner Toggle */}
        <button
          id="btn-toggle-tuner"
          type="button"
          className={`plushie-dock-btn plushie-dock-btn-tuner ${tunerOpen ? 'is-active' : ''}`}
          aria-expanded={tunerOpen}
          aria-controls="plushie-tuner-panel"
          onClick={() => setTunerOpen((prev) => !prev)}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="plushie-dock-icon"
          >
            <path
              d="M2.5 4.5H13.5M2.5 8H13.5M2.5 11.5H13.5"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <circle cx="5.5" cy="4.5" r="1.5" fill="currentColor" />
            <circle cx="10.5" cy="8" r="1.5" fill="currentColor" />
            <circle cx="6.5" cy="11.5" r="1.5" fill="currentColor" />
          </svg>
          <span>Tuner</span>
        </button>
      </nav>
    </div>
  );
}
