import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import {
  DEFAULT_BACKGROUND,
  DEFAULT_CONTAINER,
  DEFAULT_MAX_PLUSHIES,
  DEFAULT_PHYSICS_SQUISH_CONFIG,
} from '../config';
import { DEFAULT_PLUSHIE_REGISTRY, pickWeightedPlushie } from '../registry';
import type {
  PhysicsSquishConfig,
  PlushieInstance,
  PlushiePitProps,
} from '../types';
import { FloatingDock } from './FloatingDock';
import { PlushieScene } from './PlushieScene';
import '../styles/plushie-pit.css';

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
  onCountChange,
  className,
  style,
}: PlushiePitProps) {
  const defaultConfig = useMemo<PhysicsSquishConfig>(
    () => ({
      ...DEFAULT_PHYSICS_SQUISH_CONFIG,
      ...initialConfig,
    }),
    [initialConfig],
  );

  const [config, setConfig] = useState<PhysicsSquishConfig>(defaultConfig);
  const [plushies, setPlushies] = useState<PlushieInstance[]>([]);
  const [autoFilling, setAutoFilling] = useState(false);

  const nextIdRef = useRef(1);
  const lastDefinitionIdRef = useRef<string | undefined>(undefined);

  const isEmpty = plushies.length === 0;
  const isFull = plushies.length >= maxCount;
  const activeAutoFill = autoFilling && !isFull;

  // Notify parent when count changes
  useEffect(() => {
    onCountChange?.(plushies.length, maxCount);
  }, [plushies.length, maxCount, onCountChange]);

  const spawnAt = useCallback(
    (x: number, y: number, z?: number) => {
      setPlushies((prev) => {
        if (prev.length >= maxCount) return prev;
        const def = pickWeightedPlushie(registry, lastDefinitionIdRef.current);
        lastDefinitionIdRef.current = def.id;

        const spawnZ =
          z ?? (Math.random() - 0.5) * Math.max(0.25, container.depth * 0.45);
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
    [container.depth, maxCount, registry],
  );

  // Smooth Auto-Fill streamer across the expanded portrait cavity
  useEffect(() => {
    if (!activeAutoFill) return;

    const timer = window.setInterval(() => {
      const spreadX = (Math.random() - 0.5) * (container.width - 1.25);
      const spreadY = (Math.random() - 0.5) * (container.height - 1.3);
      spawnAt(spreadX, spreadY);
    }, 68);

    return () => window.clearInterval(timer);
  }, [activeAutoFill, container.height, container.width, spawnAt]);

  const handleToggleAutoFill = useCallback(() => {
    if (isFull) {
      setAutoFilling(false);
      return;
    }
    setAutoFilling((prev) => !prev);
  }, [isFull]);

  const handleClear = useCallback(() => {
    setAutoFilling(false);
    setPlushies([]);
  }, []);

  const handleChangeConfig = useCallback(
    <K extends keyof PhysicsSquishConfig>(key: K, value: PhysicsSquishConfig[K]) => {
      setConfig((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const handleResetConfig = useCallback(() => {
    setConfig(defaultConfig);
  }, [defaultConfig]);

  return (
    <div
      className={`plushie-pit-root ${className ?? ''}`}
      style={{ backgroundColor, ...style }}
    >
      <div className="plushie-pit-canvas-wrap">
        <Canvas
          dpr={[1, 1.5]}
          shadows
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
              container={container}
              registry={registry}
              plushies={plushies}
              maxCount={maxCount}
              config={config}
              backgroundColor={backgroundColor}
              onSpawnAt={spawnAt}
            />
          </Suspense>
        </Canvas>
      </div>

      {/* Subtle empty-state gallery cue that fades out on first spawn */}
      <div
        className={`plushie-empty-cue ${isEmpty ? 'is-visible' : ''}`}
        aria-hidden={!isEmpty}
      >
        <div className="plushie-empty-frame" />
        <p className="plushie-empty-text">Hover to fill</p>
      </div>

      {/* Subtle status whisper once full */}
      <div
        className={`plushie-status-whisper ${isFull ? 'is-visible' : ''}`}
        aria-hidden={!isFull}
      >
        Drag to move · Tap to spread
      </div>

      {showControls && (
        <FloatingDock
          count={plushies.length}
          maxCount={maxCount}
          autoFilling={activeAutoFill}
          config={config}
          onToggleAutoFill={handleToggleAutoFill}
          onClear={handleClear}
          onChangeConfig={handleChangeConfig}
          onResetConfig={handleResetConfig}
        />
      )}
    </div>
  );
}
