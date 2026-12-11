import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Slider } from '@base-ui/react/slider';
import NumberFlow from '@number-flow/react';
import clsx from 'clsx';
import { TUNER_FIELDS, type TunerField } from '../config';
import type { PhysicsSquishConfig } from '../types';

interface FloatingDockProps {
  count: number;
  maxCount: number;
  autoFilling: boolean;
  darkMode: boolean;
  config: PhysicsSquishConfig;
  onToggleAutoFill: () => void;
  onToggleDarkMode: () => void;
  onClear: () => void;
  onChangeConfig: <K extends keyof PhysicsSquishConfig>(
    key: K,
    value: PhysicsSquishConfig[K],
  ) => void;
  onResetConfig: () => void;
}

function TunerSliderRow({
  field,
  value,
  index,
  onChange,
}: {
  field: TunerField;
  value: number;
  index: number;
  onChange: (val: number) => void;
}) {
  return (
    <div
      className="plushie-slider-row"
      data-stagger={index}
    >
      <Slider.Root
        id={`slider-${field.key}`}
        value={value}
        min={field.min}
        max={field.max}
        step={field.step}
        onValueChange={(next) => {
          const v = Array.isArray(next) ? next[0] : next;
          if (typeof v === 'number' && !Number.isNaN(v)) {
            onChange(v);
          }
        }}
        className="plushie-slider-root"
      >
        <div className="plushie-slider-meta">
          <Slider.Label className="plushie-slider-name">{field.label}</Slider.Label>
          <span className="plushie-slider-val">{field.format(value)}</span>
        </div>
        <Slider.Control className="plushie-slider-control">
          <Slider.Track className="plushie-slider-track">
            <Slider.Indicator className="plushie-slider-indicator" />
            <Slider.Thumb className="plushie-slider-thumb" />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    </div>
  );
}

export const FloatingDock = memo(function FloatingDock({
  count,
  maxCount,
  autoFilling,
  darkMode,
  config,
  onToggleAutoFill,
  onToggleDarkMode,
  onClear,
  onChangeConfig,
  onResetConfig,
}: FloatingDockProps) {
  const [tunerOpen, setTunerOpen] = useState(false);
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleResetClick = useCallback(() => {
    onResetConfig();
    setResetConfirmed(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setResetConfirmed(false);
      resetTimerRef.current = null;
    }, 900);
  }, [onResetConfig]);

  const isFull = count >= maxCount;
  const isEmpty = count === 0;
  const fillFraction = Math.min(1, count / Math.max(1, maxCount));

  const physicsFields = TUNER_FIELDS.filter((f) => f.group === 'physics');
  const squishFields = TUNER_FIELDS.filter((f) => f.group === 'squish');

  return (
    <div className="plushie-dock-anchor">
      <nav
        id="plushie-floating-dock"
        className="plushie-dock"
        aria-label="Plushie sandbox controls"
      >
        {/* FILL / FULL Counter with NumberFlow rolling digits + blur-masked badge morph */}
        <div
          id="plushie-counter"
          className={clsx('plushie-counter', isFull && 'is-full')}
          aria-live="polite"
        >
          <span className="plushie-counter-badge">
            <span className="plushie-morph-stack">
              <span
                className={clsx('plushie-morph-item', !isFull && 'is-current')}
                aria-hidden={isFull}
              >
                FILL
              </span>
              <span
                className={clsx('plushie-morph-item', isFull && 'is-current')}
                aria-hidden={!isFull}
              >
                FULL
              </span>
            </span>
          </span>

          <span className="plushie-counter-nums">
            <NumberFlow
              value={count}
              format={{ minimumIntegerDigits: 2 }}
              willChange
            />
            <span className="plushie-counter-sep">/</span>
            <span>{new Intl.NumberFormat().format(maxCount)}</span>
          </span>

          <span className="plushie-counter-bar" aria-hidden="true">
            <span
              className="plushie-counter-bar-fill"
              style={{ transform: `scaleX(${fillFraction})` }}
            />
          </span>
        </div>

        <span className="plushie-dock-divider" aria-hidden="true" />

        {/* Auto-Fill / Pause with zero-shift blur-masked label morph */}
        <button
          id="btn-auto-fill"
          type="button"
          className={clsx('plushie-dock-btn', autoFilling && 'is-active')}
          disabled={isFull}
          onClick={onToggleAutoFill}
        >
          <span className="plushie-morph-stack">
            <span
              className={clsx('plushie-morph-item', !autoFilling && 'is-current')}
              aria-hidden={autoFilling}
            >
              Auto-Fill
            </span>
            <span
              className={clsx('plushie-morph-item', autoFilling && 'is-current')}
              aria-hidden={!autoFilling}
            >
              Pause
            </span>
          </span>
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

        {/* Base UI Popover for Collapsible Physics & Squish Tuner */}
        <Popover.Root open={tunerOpen} onOpenChange={setTunerOpen}>
          <Popover.Trigger
            id="btn-toggle-tuner"
            aria-label="Physics and Squish Tuner"
            className={clsx(
              'plushie-dock-btn',
              'plushie-dock-btn-tuner',
              tunerOpen && 'is-active',
            )}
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
            <span className="plushie-tuner-label">Tuner</span>
          </Popover.Trigger>

          <Popover.Portal>
            <Popover.Positioner
              side="top"
              align="end"
              sideOffset={12}
              collisionPadding={12}
              className="plushie-tuner-positioner"
            >
              <Popover.Popup
                id="plushie-tuner-panel"
                data-theme={darkMode ? 'dark' : 'light'}
                className="plushie-tuner"
              >
                <header className="plushie-tuner-header">
                  <Popover.Title className="plushie-tuner-title">
                    Physics &amp; Squish Tuner
                  </Popover.Title>
                  <div className="plushie-tuner-header-actions">
                    <button
                      id="btn-reset-tuner"
                      type="button"
                      className="plushie-tuner-reset"
                      onClick={handleResetClick}
                    >
                      <span className="plushie-morph-stack">
                        <span
                          className={clsx('plushie-morph-item', !resetConfirmed && 'is-current')}
                          aria-hidden={resetConfirmed}
                        >
                          Reset
                        </span>
                        <span
                          className={clsx('plushie-morph-item', resetConfirmed && 'is-current')}
                          aria-hidden={!resetConfirmed}
                        >
                          Done
                        </span>
                      </span>
                    </button>
                    <Popover.Close
                      id="btn-close-tuner"
                      className="plushie-tuner-close"
                      aria-label="Close tuner"
                    >
                      ×
                    </Popover.Close>
                  </div>
                </header>

                <div className="plushie-tuner-columns">
                  <div className="plushie-tuner-group">
                    <div className="plushie-tuner-group-label">Physics</div>
                    {physicsFields.map((field, idx) => (
                      <TunerSliderRow
                        key={field.key}
                        field={field}
                        value={config[field.key]}
                        index={idx}
                        onChange={(v) => onChangeConfig(field.key, v)}
                      />
                    ))}
                  </div>

                  <div className="plushie-tuner-group">
                    <div className="plushie-tuner-group-label">Squish &amp; Glow</div>
                    {squishFields.map((field, idx) => (
                      <TunerSliderRow
                        key={field.key}
                        field={field}
                        value={config[field.key]}
                        index={idx}
                        onChange={(v) => onChangeConfig(field.key, v)}
                      />
                    ))}
                  </div>
                </div>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>

        {/* Dark / Light Mode Toggle with rotational blur-masked icon morph */}
        <button
          id="btn-toggle-theme"
          type="button"
          className="plushie-dock-btn plushie-dock-btn-icon"
          onClick={onToggleDarkMode}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-pressed={darkMode}
        >
          <span className="plushie-morph-stack" aria-hidden="true">
            <span
              className={clsx(
                'plushie-morph-item',
                'plushie-morph-icon',
                !darkMode && 'is-current',
              )}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path
                  d="M12.9 10.2A5.5 5.5 0 0 1 5.8 3.1a5.5 5.5 0 1 0 7.1 7.1Z"
                  stroke="currentColor"
                  strokeWidth="1.45"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span
              className={clsx(
                'plushie-morph-item',
                'plushie-morph-icon',
                darkMode && 'is-current',
              )}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <circle cx="8" cy="8" r="2.8" stroke="currentColor" strokeWidth="1.45" />
                <path
                  d="M8 1.8V3M8 13V14.2M1.8 8H3M13 8H14.2M3.6 3.6L4.5 4.5M11.5 11.5L12.4 12.4M12.4 3.6L11.5 4.5M4.5 11.5L3.6 12.4"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </span>
        </button>
      </nav>
    </div>
  );
});
