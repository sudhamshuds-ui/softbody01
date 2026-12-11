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
  PlushieDefinition,
  PlushieInstance,
  PlushiePitProps,
} from '../types';
import { FloatingDock } from './FloatingDock';
import { PlushieScene, type ProjectedCavityBounds } from './PlushieScene';
import '../styles/plushie-pit.css';

interface TapRipple {
  id: number;
  x: number;
  y: number;
}

const HERO_GROK_ID = 'grok-orb-indigo';

function createHeroPlushie(registry: PlushieDefinition[], id: number): PlushieInstance {
  const heroDef = registry.find((d) => d.id === HERO_GROK_ID) ?? registry[0];
  return {
    id,
    definitionId: heroDef.id,
    spawnPosition: [0, 0.14, 0.12],
    spawnRotation: [0, 0, 0],
    spawnVelocity: [0.16, 0.08, 0],
    scaleJitter: 1.06,
    spawnedAt: performance.now() * 0.001,
  };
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

  const config = useMemo<PhysicsSquishConfig>(
    () => ({
      ...DEFAULT_PHYSICS_SQUISH_CONFIG,
      ...initialConfig,
    }),
    [initialConfig],
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const [plushies, setPlushies] = useState<PlushieInstance[]>(() => [
    createHeroPlushie(safeRegistry, 1),
  ]);
  const [autoFilling, setAutoFilling] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [ripples, setRipples] = useState<TapRipple[]>([]);

  const nextIdRef = useRef(2);
  const nextRippleIdRef = useRef(1);
  const clearTimerRef = useRef<number | null>(null);
  const lastDefinitionIdRef = useRef<string | undefined>(HERO_GROK_ID);

  const showStarterCue = plushies.length <= 1 && !clearing;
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
            (Math.random() - 0.5) * 0.45,
            (Math.random() - 0.5) * 0.5,
            (Math.random() - 0.5) * 1.4,
          ],
          spawnVelocity: [
            (Math.random() - 0.5) * 0.65,
            (Math.random() - 0.5) * 0.65,
            (Math.random() - 0.5) * 0.22,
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

  // Tactile 135ms organic deflate before resetting back to the single hero Grok Bot
  const handleClear = useCallback(() => {
    setAutoFilling(false);
    if (plushies.length <= 1) return;

    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
    }

    const resetToHero = () => {
      lastDefinitionIdRef.current = HERO_GROK_ID;
      setPlushies([createHeroPlushie(safeRegistry, nextIdRef.current++)]);
    };

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      setClearing(false);
      resetToHero();
      return;
    }

    setClearing(true);
    clearTimerRef.current = window.setTimeout(() => {
      resetToHero();
      setClearing(false);
      clearTimerRef.current = null;
    }, 135);
  }, [plushies.length, safeRegistry]);

  const handleToggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  // Project exact 3D invisible bounding-box dimensions into CSS vars (zero React re-renders)
  const handleBoundsProject = useCallback((bounds: ProjectedCavityBounds) => {
    const el = rootRef.current;
    if (!el) return;
    el.style.setProperty('--plushie-cavity-w', `${bounds.width.toFixed(1)}px`);
    el.style.setProperty('--plushie-cavity-h', `${bounds.height.toFixed(1)}px`);
    el.style.setProperty('--plushie-cavity-cy', `${bounds.centerYOffset.toFixed(1)}px`);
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
              onBoundsProject={handleBoundsProject}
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

      {/* Subtle starter gallery cue matching the exact projected invisible 3D bounding box */}
      <div
        className={clsx('plushie-empty-cue', showStarterCue && 'is-visible')}
        aria-hidden={!showStarterCue}
      >
        <div className="plushie-empty-frame">
          <p className="plushie-empty-text">
            <span className="plushie-cue-hover">Hover to spawn more bots</span>
            <span className="plushie-cue-touch">Tap or drag to spawn more bots</span>
          </p>
        </div>
      </div>

      {showControls && (
        <FloatingDock
          count={plushies.length}
          maxCount={safeMaxCount}
          autoFilling={activeAutoFill}
          darkMode={darkMode}
          onToggleAutoFill={handleToggleAutoFill}
          onToggleDarkMode={handleToggleDarkMode}
          onClear={handleClear}
        />
      )}
    </div>
  );
}
