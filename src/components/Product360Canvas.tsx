import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Box,
  ChevronDown,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildPhotoPrismModel,
  buildProceduralProductModel,
  createTurntablePedestal,
  type BuiltProductModel,
} from '../lib/product3dModels';
import type { LanguageCode } from '../types/inventory';

type LightingPreset = 'studio' | 'warm' | 'cool';
type ViewerMode = 'model' | 'photo';

interface LightingConfig {
  label: string;
  labelBn: string;
  swatch: string;
  stageBg: string;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  fillColor: number;
  fillIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  ringColor: number;
}

const LIGHTING_PRESETS: Record<LightingPreset, LightingConfig> = {
  studio: {
    label: 'Studio',
    labelBn: 'স্টুডিও',
    swatch: '#e2e8f0',
    stageBg: 'radial-gradient(circle at 50% 34%, #ffffff 0%, #edf2f7 56%, #d5e0eb 100%)',
    hemiSky: 0xf8fafc,
    hemiGround: 0xcbd5e1,
    hemiIntensity: 1.05,
    keyColor: 0xfffaf0,
    keyIntensity: 2.35,
    fillColor: 0xdbeafe,
    fillIntensity: 0.72,
    rimColor: 0xffffff,
    rimIntensity: 0.95,
    exposure: 1.05,
    ringColor: 0x64748b,
  },
  warm: {
    label: 'Warm',
    labelBn: 'ওয়ার্ম',
    swatch: '#f59e0b',
    stageBg: 'radial-gradient(circle at 50% 34%, #fffaf2 0%, #f5ebdc 56%, #e3d0b5 100%)',
    hemiSky: 0xfff7ed,
    hemiGround: 0xd6bfa2,
    hemiIntensity: 1.0,
    keyColor: 0xffe4b5,
    keyIntensity: 2.6,
    fillColor: 0xfed7aa,
    fillIntensity: 0.65,
    rimColor: 0xfef3c7,
    rimIntensity: 1.05,
    exposure: 1.02,
    ringColor: 0xb45309,
  },
  cool: {
    label: 'Cool',
    labelBn: 'কুল',
    swatch: '#0284c7',
    stageBg: 'radial-gradient(circle at 50% 34%, #f4f9ff 0%, #e1edf8 56%, #c6d7ea 100%)',
    hemiSky: 0xe0f2fe,
    hemiGround: 0x94a3b8,
    hemiIntensity: 1.08,
    keyColor: 0xf0f9ff,
    keyIntensity: 2.45,
    fillColor: 0x93c5fd,
    fillIntensity: 0.85,
    rimColor: 0xbae6fd,
    rimIntensity: 1.15,
    exposure: 1.04,
    ringColor: 0x0284c7,
  },
};

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl =
      probe.getContext('webgl2') ||
      probe.getContext('webgl') ||
      probe.getContext('experimental-webgl');
    if (!gl) return true;
    const dbg = (gl as WebGLRenderingContext).getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String((gl as WebGLRenderingContext).getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : String((gl as WebGLRenderingContext).getParameter((gl as WebGLRenderingContext).RENDERER));
    const isSoft = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    const lose = (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return isSoft;
  } catch {
    return true;
  }
}

interface Product360CanvasProps {
  category: string;
  name: string;
  imageSrc: string;
  imageLabel: string;
  accent: string;
  language?: LanguageCode;
  heightClass?: string;
}

export function Product360Canvas({
  category,
  name,
  imageSrc,
  imageLabel,
  accent,
  language = 'en',
  heightClass = 'h-[360px] sm:h-[440px]',
}: Product360CanvasProps) {
  const bn = language === 'bn';
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<ViewerMode>('model');
  const [lighting, setLighting] = useState<LightingPreset>('studio');
  const [autoSpin, setAutoSpin] = useState(true);
  const [explode, setExplode] = useState(0);
  const [dockOpen, setDockOpen] = useState(true);
  const [modelLabel, setModelLabel] = useState('');
  const [webglFailed, setWebglFailed] = useState(false);
  const [angleReadout, setAngleReadout] = useState({ yaw: 0, pitch: 22, zoom: 100 });

  // Refs allow UI controls to update the running WebGL loop without recreating the renderer
  const modeRef = useRef<ViewerMode>(mode);
  const lightingRef = useRef<LightingPreset>(lighting);
  const autoSpinRef = useRef<boolean>(autoSpin);
  const explodeRef = useRef<number>(explode);
  const activeKeyRef = useRef({ category, name, imageSrc, imageLabel, accent });

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const switchModelRef = useRef<((nextMode: ViewerMode) => void) | null>(null);
  const applyLightingRef = useRef<((preset: LightingPreset) => void) | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const nudgeZoomRef = useRef<((factor: number) => void) | null>(null);

  useEffect(() => {
    activeKeyRef.current = { category, name, imageSrc, imageLabel, accent };
    switchModelRef.current?.(modeRef.current);
  }, [category, name, imageSrc, imageLabel, accent]);

  useEffect(() => {
    modeRef.current = mode;
    switchModelRef.current?.(mode);
  }, [mode]);

  useEffect(() => {
    lightingRef.current = lighting;
    applyLightingRef.current?.(lighting);
  }, [lighting]);

  useEffect(() => {
    autoSpinRef.current = autoSpin;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoSpin;
    }
  }, [autoSpin]);

  useEffect(() => {
    explodeRef.current = explode;
  }, [explode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      autoSpinRef.current = false;
      setAutoSpin(false);
    }

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 260);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = LIGHTING_PRESETS[lightingRef.current].exposure;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();

    // Mandatory Studio IBL via RoomEnvironment + PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Camera framed comfortably for full 360° product inspection
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 60);
    const defaultCamPos = new THREE.Vector3(3.15, 2.35, 3.85);
    const defaultTarget = new THREE.Vector3(0, 1.0, 0);
    camera.position.copy(defaultCamPos);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 8.4;
    controls.minPolarAngle = 0.1;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.autoRotate = autoSpinRef.current;
    controls.autoRotateSpeed = 2.2;
    controls.update();
    controlsRef.current = controls;

    // 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 2.35);
    keyLight.position.set(4.5, 6.2, 4.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 18;
      keyLight.shadow.camera.left = -3.2;
      keyLight.shadow.camera.right = 3.2;
      keyLight.shadow.camera.top = 3.2;
      keyLight.shadow.camera.bottom = -3.2;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.72);
    fillLight.position.set(-4.2, 2.8, -2.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.95);
    rimLight.position.set(0.6, 3.8, -5.0);
    scene.add(rimLight);

    // Circular studio turntable pedestal
    const pedestal = createTurntablePedestal(maxAnisotropy);
    scene.add(pedestal.group);

    // Subtle architectural 5D orbital halo ring around the pedestal stage
    const haloMat = new THREE.MeshStandardMaterial({
      color: LIGHTING_PRESETS[lightingRef.current].ringColor,
      metalness: 0.78,
      roughness: 0.25,
      transparent: true,
      opacity: 0.28,
    });
    const haloGeo = new THREE.TorusGeometry(2.15, 0.014, 12, 96);
    const haloRing = new THREE.Mesh(haloGeo, haloMat);
    haloRing.rotation.x = Math.PI / 2 - 0.14;
    haloRing.position.y = 0.42;
    scene.add(haloRing);

    const productAnchor = new THREE.Group();
    scene.add(productAnchor);

    let currentModel: BuiltProductModel | null = null;
    let baseOffsets: Array<{ object: THREE.Object3D; basePos: THREE.Vector3; offset: THREE.Vector3 }> =
      [];
    let smoothedExplode = explodeRef.current;
    let disposed = false;

    const loadModel = (targetMode: ViewerMode) => {
      if (disposed) return;
      if (currentModel) {
        productAnchor.remove(currentModel.group);
        currentModel.dispose();
        currentModel = null;
        baseOffsets = [];
      }

      const info = activeKeyRef.current;
      const next =
        targetMode === 'photo'
          ? buildPhotoPrismModel(info.imageSrc, info.imageLabel, info.accent, maxAnisotropy, () => {
              if (!disposed) {
                renderer.render(scene, camera);
              }
            })
          : buildProceduralProductModel(info.category, info.name, maxAnisotropy);

      currentModel = next;
      productAnchor.add(next.group);
      baseOffsets = next.explodeParts.map((part) => ({
        object: part.object,
        basePos: part.object.position.clone(),
        offset: part.offset.clone(),
      }));
      setModelLabel(next.modelLabel);
    };

    const applyLighting = (preset: LightingPreset) => {
      const cfg = LIGHTING_PRESETS[preset];
      hemiLight.color.setHex(cfg.hemiSky);
      hemiLight.groundColor.setHex(cfg.hemiGround);
      hemiLight.intensity = cfg.hemiIntensity;
      keyLight.color.setHex(cfg.keyColor);
      keyLight.intensity = cfg.keyIntensity;
      fillLight.color.setHex(cfg.fillColor);
      fillLight.intensity = cfg.fillIntensity;
      rimLight.color.setHex(cfg.rimColor);
      rimLight.intensity = cfg.rimIntensity;
      renderer.toneMappingExposure = cfg.exposure;
      haloMat.color.setHex(cfg.ringColor);
    };

    const resetView = () => {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
      setExplode(0);
      explodeRef.current = 0;
      setAutoSpin(!reducedMotion);
      autoSpinRef.current = !reducedMotion;
      controls.autoRotate = !reducedMotion;
    };

    const nudgeZoom = (factor: number) => {
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = THREE.MathUtils.clamp(
        offset.length() * factor,
        controls.minDistance,
        controls.maxDistance,
      );
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };

    switchModelRef.current = loadModel;
    applyLightingRef.current = applyLighting;
    resetViewRef.current = resetView;
    nudgeZoomRef.current = nudgeZoom;

    applyLighting(lightingRef.current);
    loadModel(modeRef.current);

    // Pause auto-spin while user actively drags (keep smooth manual orbit)
    const onControlStart = () => {
      if (autoSpinRef.current) {
        autoSpinRef.current = false;
        controls.autoRotate = false;
        setAutoSpin(false);
      }
    };
    controls.addEventListener('start', onControlStart);

    // Resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 1);
        const h = Math.max(entry.contentRect.height, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Animation loop with software-WebGL pacing & GPU fence guard
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    let lastHudUpdate = 0;
    const defaultDist = defaultCamPos.distanceTo(defaultTarget);

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        timerId = window.setTimeout(() => {
          if (!disposed) {
            rafId = window.requestAnimationFrame(tick);
          }
        }, 70);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Smoothly damp 5D explode/depth separation
      smoothedExplode = THREE.MathUtils.damp(smoothedExplode, explodeRef.current, 6, dt);
      for (const part of baseOffsets) {
        part.object.position.copy(part.basePos).addScaledVector(part.offset, smoothedExplode);
      }

      // Subtle floating orbital halo motion when spinning
      if (controls.autoRotate && !reducedMotion) {
        haloRing.rotation.z += dt * 0.25;
      }

      controls.update();
      renderer.render(scene, camera);

      // Throttle HUD angle readout updates so React stays super smooth
      if (now - lastHudUpdate > 110) {
        lastHudUpdate = now;
        const offset = camera.position.clone().sub(controls.target);
        const yawRad = Math.atan2(offset.x, offset.z);
        const yawDeg = (((yawRad * 180) / Math.PI) + 360) % 360;
        const horiz = Math.hypot(offset.x, offset.z);
        const pitchDeg = (Math.atan2(offset.y, horiz) * 180) / Math.PI;
        const zoomPct = Math.round((defaultDist / Math.max(offset.length(), 0.01)) * 100);
        setAngleReadout({
          yaw: Math.round(yawDeg),
          pitch: Math.round(pitchDeg),
          zoom: zoomPct,
        });
      }

      scheduleNext();
    };

    // Context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      if (currentModel) {
        currentModel.dispose();
      }
      pedestal.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      switchModelRef.current = null;
      applyLightingRef.current = null;
      resetViewRef.current = null;
      nudgeZoomRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  const lightCfg = LIGHTING_PRESETS[lighting];

  if (webglFailed) {
    return (
      <div
        className={`relative ${heightClass} rounded-xl border border-border overflow-hidden flex items-center justify-center p-6`}
        style={{ background: lightCfg.stageBg }}
      >
        <img
          src={imageSrc}
          alt={name}
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full rounded-xl object-contain shadow-lg"
        />
        <span className="absolute top-3 left-3 text-[11px] font-medium text-foreground bg-[rgba(255,255,255,0.92)] border border-border rounded-md px-2.5 py-1">
          {bn ? 'স্টুডিও ভিউ (WebGL বন্ধ)' : 'Studio View (WebGL unavailable)'}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative ${heightClass} rounded-xl border border-border overflow-hidden select-none`}
      style={{ background: lightCfg.stageBg }}
    >
      {/* Pure WebGL Canvas Container — zero backdrop-blur overlays inside */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left Hint & Active Model Label */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-col items-start gap-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-foreground bg-[rgba(255,255,255,0.92)] border border-border/80 rounded-md px-2.5 py-1 shadow-xs">
          <Box className="w-3.5 h-3.5 text-foreground/80" />
          {bn ? '360° / 5D লাইভ · ড্র্যাগ করে ঘোরান' : '360° / 5D Live · Drag to orbit'}
        </span>
        {modelLabel && (
          <span className="text-[10px] font-medium text-muted-foreground bg-[rgba(255,255,255,0.88)] border border-border/60 rounded px-2 py-0.5">
            {modelLabel}
          </span>
        )}
      </div>

      {/* Top-Right Angle Telemetry */}
      <div className="pointer-events-none absolute top-3 right-3 text-[11px] font-mono tabular-nums text-foreground/85 bg-[rgba(255,255,255,0.92)] border border-border/80 rounded-md px-2.5 py-1 shadow-xs">
        {angleReadout.yaw}° · {angleReadout.pitch}° · {angleReadout.zoom}%
      </div>

      {/* Unified Collapsible Bottom Control Dock (no backdrop-filter over WebGL!) */}
      <div className="absolute bottom-3 inset-x-3 flex justify-center pointer-events-none">
        {dockOpen ? (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 bg-[rgba(255,255,255,0.95)] border border-border rounded-xl px-2.5 py-2 shadow-sm max-w-full">
            {/* Mode Toggle: 3D Model vs Photo 360° */}
            <div className="inline-flex items-center rounded-lg bg-muted p-0.5">
              <button
                type="button"
                onClick={() => setMode('model')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'model'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Box className="w-3 h-3" />
                {bn ? '3D মডেল' : '3D Model'}
              </button>
              <button
                type="button"
                onClick={() => setMode('photo')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'photo'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                {bn ? 'ফটো 360°' : 'Photo 360°'}
              </button>
            </div>

            <span className="hidden sm:block h-5 w-px bg-border" />

            {/* Auto-Spin Toggle */}
            <button
              type="button"
              onClick={() => setAutoSpin((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                autoSpin
                  ? 'bg-foreground text-background border-foreground'
                  : 'bg-background text-foreground border-border hover:bg-muted'
              }`}
              title={autoSpin ? (bn ? 'ঘোরা থামান' : 'Pause spin') : bn ? 'অটো 360° ঘোরান' : 'Auto 360° spin'}
            >
              {autoSpin ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span className="hidden sm:inline">{autoSpin ? (bn ? 'থামান' : 'Spin') : bn ? 'ঘোরান' : 'Spin'}</span>
            </button>

            {/* Lighting Presets */}
            <div className="inline-flex items-center gap-1 px-1" role="group" aria-label="Lighting presets">
              {(['studio', 'warm', 'cool'] as LightingPreset[]).map((preset) => {
                const cfg = LIGHTING_PRESETS[preset];
                const active = lighting === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setLighting(preset)}
                    title={bn ? cfg.labelBn : cfg.label}
                    aria-label={`${cfg.label} lighting`}
                    className={`w-5 h-5 rounded-full border-2 transition-transform cursor-pointer ${
                      active ? 'border-foreground scale-110' : 'border-border hover:scale-105'
                    }`}
                    style={{ backgroundColor: cfg.swatch }}
                  />
                );
              })}
            </div>

            <span className="hidden sm:block h-5 w-px bg-border" />

            {/* 5D Exploded Depth Slider */}
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-foreground/85 px-1 cursor-pointer">
              <Layers className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="hidden md:inline">5D</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(explode * 100)}
                onChange={(e) => setExplode(Number(e.target.value) / 100)}
                aria-label="5D exploded layer depth"
                className="w-16 sm:w-20 accent-foreground h-1.5 cursor-pointer"
              />
              <span className="font-mono tabular-nums w-7 text-[10px] text-muted-foreground">
                {Math.round(explode * 100)}%
              </span>
            </label>

            <span className="hidden sm:block h-5 w-px bg-border" />

            {/* Zoom & Reset */}
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => nudgeZoomRef.current?.(1.18)}
                aria-label="Zoom out"
                className="p-1.5 rounded-lg border border-border bg-background text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeZoomRef.current?.(0.84)}
                aria-label="Zoom in"
                className="p-1.5 rounded-lg border border-border bg-background text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => resetViewRef.current?.()}
                aria-label="Reset 360 view"
                title={bn ? 'রিসেট ভিউ' : 'Reset view'}
                className="p-1.5 rounded-lg border border-border bg-background text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDockOpen(false)}
                aria-label="Hide controls"
                title={bn ? 'কন্ট্রোল লুকান' : 'Hide controls'}
                className="p-1.5 rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDockOpen(true)}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium bg-[rgba(255,255,255,0.94)] border border-border rounded-full text-foreground shadow-sm hover:bg-background transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {bn ? 'কন্ট্রোল' : 'Controls'}
          </button>
        )}
      </div>
    </div>
  );
}
