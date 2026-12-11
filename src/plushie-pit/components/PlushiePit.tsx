import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import clsx from 'clsx';
import {
  DEFAULT_BACKGROUND,
  DEFAULT_CONTAINER,
  DEFAULT_MAX_PLUSHIES,
  DEFAULT_PHYSICS_SQUISH_CONFIG,
} from '../config';
import { DEFAULT_PLUSHIE_REGISTRY, pickWeightedPlushie } from '../registry';
import type {
  ContainerDimensions,
  PhysicsSquishConfig,
  PlushieInstance,
  PlushiePitProps,
} from '../types';
import { FloatingDock } from './FloatingDock';
import { PlushieScene } from './PlushieScene';
import '../styles/plushie-pit.css';

interface TapRipple {
  id: number;
  x: number;
  y: number;
}

/**
 * Self-contained interactive 3D pillowy plushies sandbox.
 * Designed to run standalone or drop directly into an infinite-canvas portfolio.
 */
export function PlushiePit({
  maxCount = DEFAULT_MAX_PLUSHIES,
  container = DEFAULT_CONTAINER,
  registry = DEFAULT_PLUSHIE_REGISTRY,
  initialConfig,
  showControls = true,
  backgroundColor = DEFAULT_BACKGROUND,
  syncPageTheme = false,
  onCountChange,
  className,
  style,
}: PlushiePitProps) {
  // Defensive boundary clamps so invalid external props never crash or freeze the simulation
  const safeMaxCount = Math.max(1, Math.min(96, Math.round(Number.isFinite(maxCount) ? maxCount : DEFAULT_MAX_PLUSHIES)));
  const safeRegistry = registry.length > 0 ? registry : DEFAULT_PLUSHIE_REGISTRY;
  const safeContainer = useMemo<ContainerDimensions>(
    () => ({
      width: Math.max(1.8, Number.isFinite(container.width) ? container.width : DEFAULT_CONTAINER.width),
      height: Math.max(1.8, Number.isFinite(container.height) ? container.height : DEFAULT_CONTAINER.height),
      depth: Math.max(0.9, Number.isFinite(container.depth) ? container.depth : DEFAULT_CONTAINER.depth),
    }),
    [container.width, container.height, container.depth],
  );

  const defaultConfig = useMemo<PhysicsSquishConfig>(
    () => ({
      ...DEFAULT_PHYSICS_SQUISH_CONFIG,
      ...initialConfig,
    }),
    [initialConfig],
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const [config, setConfig] = useState<PhysicsSquishConfig>(defaultConfig);
  const [plushies, setPlushies] = useState<PlushieInstance[]>([]);
  const [autoFilling, setAutoFilling] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [ripples, setRipples] = useState<TapRipple[]>([]);

  const nextIdRef = useRef(1);
  const nextRippleIdRef = useRef(1);
  const clearTimerRef = useRef<number | null>(null);
  const lastDefinitionIdRef = useRef<string | undefined>(undefined);

  const isEmpty = plushies.length === 0;
  const isFull = plushies.length >= safeMaxCount;
  const activeAutoFill = autoFilling && !isFull && !clearing;

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  // Notify parent when count changes
  useEffect(() => {
    onCountChange?.(plushies.length, safeMaxCount);
  }, [plushies.length, safeMaxCount, onCountChange]);

  const spawnAt = useCallback(
    (x: number, y: number, z?: number) => {
      if (clearing) return;
      setPlushies((prev) => {
        if (prev.length >= safeMaxCount) return prev;
        const def = pickWeightedPlushie(safeRegistry, lastDefinitionIdRef.current);
        lastDefinitionIdRef.current = def.id;

        const spawnZ =
          z ?? (Math.random() - 0.5) * Math.max(0.25, safeContainer.depth * 0.45);
        const instance: PlushieInstance = {
          id: nextIdRef.current++,
          definitionId: def.id,
          spawnPosition: [x, y, spawnZ],
          spawnRotation: [
            (Math.random() - 0.5) * 0.9,
            (Math.random() - 0.5) * 0.9,
            (Math.random() - 0.5) * 0.8,
          ],
          spawnVelocity: [
            (Math.random() - 0.5) * 0.75,
            (Math.random() - 0.5) * 0.75,
            (Math.random() - 0.5) * 0.4,
          ],
          scaleJitter: 0.92 + Math.random() * 0.16,
          spawnedAt: performance.now() * 0.001,
        };
        return [...prev, instance];
      });
    },
    [clearing, safeContainer.depth, safeMaxCount, safeRegistry],
  );

  // Same-frame visual ripple ring at tap location (cleaned up via CSS onAnimationEnd)
  const handleTapRipple = useCallback((clientX: number, clientY: number) => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const id = nextRippleIdRef.current++;
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    setRipples((prev) => [...prev.slice(-3), { id, x, y }]);
  }, []);

  const handleRippleEnd = useCallback((id: number) => {
    setRipples((prev) => prev.filter((r) => r.id !== id));
  }, []);

  // Smooth Auto-Fill streamer across the portrait cavity
  useEffect(() => {
    if (!activeAutoFill) return;

    const spanX = Math.max(0.25, safeContainer.width - 1.25);
    const spanY = Math.max(0.25, safeContainer.height - 1.3);

    const timer = window.setInterval(() => {
      const spreadX = (Math.random() - 0.5) * spanX;
      const spreadY = (Math.random() - 0.5) * spanY;
      spawnAt(spreadX, spreadY);
    }, 68);

    return () => window.clearInterval(timer);
  }, [activeAutoFill, safeContainer.height, safeContainer.width, spawnAt]);

  const handleToggleAutoFill = useCallback(() => {
    if (isFull || clearing) {
      setAutoFilling(false);
      return;
    }
    setAutoFilling((prev) => !prev);
  }, [isFull, clearing]);

  // Tactile 135ms organic deflate before clearing all plushies
  const handleClear = useCallback(() => {
    setAutoFilling(false);
    if (plushies.length === 0) return;

    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      setClearing(false);
      setPlushies([]);
      return;
    }

    setClearing(true);
    clearTimerRef.current = window.setTimeout(() => {
      setPlushies([]);
      setClearing(false);
      clearTimerRef.current = null;
    }, 135);
  }, [plushies.length]);

  const handleChangeConfig = useCallback(
    <K extends keyof PhysicsSquishConfig>(key: K, value: PhysicsSquishConfig[K]) => {
      setConfig((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const handleResetConfig = useCallback(() => {
    setConfig(defaultConfig);
  }, [defaultConfig]);

  const handleToggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  // Sync page chrome / mobile theme-color only when explicitly opted in (standalone page)
  useEffect(() => {
    if (!syncPageTheme) return;
    const bg = darkMode ? '#090a10' : backgroundColor;
    document.body.style.backgroundColor = bg;
    document.documentElement.style.backgroundColor = bg;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
  }, [syncPageTheme, darkMode, backgroundColor]);

  const canvasDpr = useMemo<[number, number]>(
    () =>
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
        ? [1, 1.3]
        : [1, 1.5],
    [],
  );

  return (
    <div
      ref={rootRef}
      data-theme={darkMode ? 'dark' : 'light'}
      className={clsx('plushie-pit-root', className)}
      style={{ backgroundColor: darkMode ? '#090a10' : backgroundColor, ...style }}
    >
      <div className="plushie-pit-canvas-wrap">
        <Canvas
          dpr={canvasDpr}
          camera={{ position: [0, -0.32, 12.6], fov: 34, near: 0.1, far: 50 }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
        >
          <Suspense fallback={null}>
            <PlushieScene
              container={safeContainer}
              registry={safeRegistry}
              plushies={plushies}
              maxCount={safeMaxCount}
              config={config}
              backgroundColor={backgroundColor}
              darkMode={darkMode}
              clearing={clearing}
              onSpawnAt={spawnAt}
              onTapRipple={handleTapRipple}
            />
          </Suspense>
        </Canvas>
      </div>

      {/* Same-frame expanding hairline ripple on tap-to-spread */}
      <div className="plushie-ripple-layer" aria-hidden="true">
        {ripples.map((r) => (
          <span
            key={r.id}
            className="plushie-tap-ripple"
            style={{ left: `${r.x}px`, top: `${r.y}px` }}
            onAnimationEnd={() => handleRippleEnd(r.id)}
          />
        ))}
      </div>

      {/* Subtle empty-state gallery cue that fades out on first spawn */}
      <div
        className={clsx('plushie-empty-cue', isEmpty && 'is-visible')}
        aria-hidden={!isEmpty}
      >
        <div className="plushie-empty-frame" />
        <p className="plushie-empty-text">
          <span className="plushie-cue-hover">Hover to fill</span>
          <span className="plushie-cue-touch">Tap or drag to fill</span>
        </p>
      </div>

      {showControls && (
        <FloatingDock
          count={plushies.length}
          maxCount={safeMaxCount}
          autoFilling={activeAutoFill}
          darkMode={darkMode}
          config={config}
          onToggleAutoFill={handleToggleAutoFill}
          onToggleDarkMode={handleToggleDarkMode}
          onClear={handleClear}
          onChangeConfig={handleChangeConfig}
          onResetConfig={handleResetConfig}
        />
      )}
    </div>
  );
}
