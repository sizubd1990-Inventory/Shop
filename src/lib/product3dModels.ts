import * as THREE from 'three';

export type ProductModelKind =
  | 'hdpe_coil'
  | 'upvc_pipe'
  | 'power_drill'
  | 'paint_tin'
  | 'electrical_spool'
  | 'brass_padlock';

export interface ExplodePart {
  object: THREE.Object3D;
  offset: THREE.Vector3;
}

export interface BuiltProductModel {
  group: THREE.Group;
  explodeParts: ExplodePart[];
  modelLabel: string;
  accent: string;
  dispose: () => void;
}

/**
 * Classifies any catalog item into a multi-part procedural 3D hardware model.
 */
export function detectModelKind(category = '', name = ''): ProductModelKind {
  const combined = `${category} ${name}`.toLowerCase();

  if (combined.includes('hdpe') || combined.includes('coil pipe') || combined.includes('d/layer')) {
    return 'hdpe_coil';
  }
  if (
    combined.includes('upvc') ||
    combined.includes('pvc') ||
    combined.includes('filter') ||
    combined.includes('plumbing') ||
    combined.includes('sanitary') ||
    combined.includes('valve') ||
    combined.includes('pipe') ||
    combined.includes('elbow') ||
    combined.includes('tap')
  ) {
    return 'upvc_pipe';
  }
  if (
    combined.includes('power tool') ||
    combined.includes('drill') ||
    combined.includes('grinder') ||
    combined.includes('saw') ||
    combined.includes('cutter') ||
    combined.includes('blower') ||
    combined.includes('welding')
  ) {
    return 'power_drill';
  }
  if (
    combined.includes('paint') ||
    combined.includes('chemical') ||
    combined.includes('emulsion') ||
    combined.includes('enamel') ||
    combined.includes('primer') ||
    combined.includes('thinner') ||
    combined.includes('putty') ||
    combined.includes('brush') ||
    combined.includes('roller') ||
    combined.includes('sealant') ||
    combined.includes('glue')
  ) {
    return 'paint_tin';
  }
  if (
    combined.includes('electrical') ||
    combined.includes('cable') ||
    combined.includes('wire') ||
    combined.includes('mcb') ||
    combined.includes('switch') ||
    combined.includes('socket') ||
    combined.includes('led') ||
    combined.includes('floodlight') ||
    combined.includes('bulb') ||
    combined.includes('breaker')
  ) {
    return 'electrical_spool';
  }
  return 'brass_padlock';
}

function disposeObjectTree(
  root: THREE.Object3D,
  extraTextures: THREE.Texture[] = [],
) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>(extraTextures);

  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    if (mesh.material) {
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of matList) {
        materials.add(mat);
        const anyMat = mat as unknown as Record<string, unknown>;
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap']) {
          const tex = anyMat[key];
          if (tex && tex instanceof THREE.Texture) {
            textures.add(tex);
          }
        }
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  textures.forEach((t) => t.dispose());
}

/** Shifts a group so its bounding box rests flush on y = 0 centered on X/Z. */
function seatOnFloor(group: THREE.Group, targetHeight?: number) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return;

  if (targetHeight) {
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = targetHeight / maxDim;
    group.scale.setScalar(scale);
    group.updateMatrixWorld(true);
    box.setFromObject(group);
  }

  const center = new THREE.Vector3();
  box.getCenter(center);
  group.position.x -= center.x;
  group.position.z -= center.z;
  group.position.y -= box.min.y;
}

function makeCanvasTexture(
  width: number,
  height: number,
  maxAnisotropy: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  srgb = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Circular studio turntable pedestal with 360-degree compass ticks and soft contact shadow.
 */
export function createTurntablePedestal(maxAnisotropy: number): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'TurntablePedestal';

  const dialTex = makeCanvasTexture(1024, 1024, maxAnisotropy, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;

    ctx.fillStyle = '#e7edf3';
    ctx.fillRect(0, 0, w, h);

    // Subtle concentric brushed rings
    const grad = ctx.createRadialGradient(cx, cy, w * 0.04, cx, cy, w * 0.49);
    grad.addColorStop(0, '#f8fafc');
    grad.addColorStop(0.6, '#e2e8f0');
    grad.addColorStop(0.92, '#d1dbe6');
    grad.addColorStop(1, '#bcc9d8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.49, 0, Math.PI * 2);
    ctx.fill();

    // Inner alignment rings
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 2;
    for (const ratio of [0.22, 0.36, 0.435]) {
      ctx.beginPath();
      ctx.arc(cx, cy, w * ratio, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 72 compass ticks (every 5°)
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const major = deg % 90 === 0;
      const med = deg % 30 === 0;
      const innerR = major ? w * 0.39 : med ? w * 0.41 : w * 0.422;
      const outerR = w * 0.435;
      ctx.strokeStyle = major
        ? 'rgba(15, 23, 42, 0.6)'
        : med
          ? 'rgba(15, 23, 42, 0.32)'
          : 'rgba(15, 23, 42, 0.16)';
      ctx.lineWidth = major ? 4 : med ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * innerR, cy + Math.sin(rad) * innerR);
      ctx.lineTo(cx + Math.cos(rad) * outerR, cy + Math.sin(rad) * outerR);
      ctx.stroke();
    }

    // Degree numerals
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.font = '600 32px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labels: Array<[number, string]> = [
      [90, '0°'],
      [180, '90°'],
      [270, '180°'],
      [0, '270°'],
    ];
    for (const [deg, text] of labels) {
      const rad = (deg * Math.PI) / 180;
      const rx = cx + Math.cos(rad) * (w * 0.464);
      const ry = cy + Math.sin(rad) * (w * 0.464);
      ctx.fillText(text, rx, ry);
    }
  });

  // Main brushed platform disk
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.45,
    roughness: 0.36,
  });
  const baseGeo = new THREE.CylinderGeometry(1.78, 1.9, 0.11, 64);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = -0.055;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Machined metallic trim ring
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    metalness: 0.85,
    roughness: 0.22,
  });
  const rimGeo = new THREE.TorusGeometry(1.78, 0.025, 16, 72);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.rotation.x = Math.PI / 2;
  rimMesh.position.y = -0.002;
  group.add(rimMesh);

  // Top compass dial disc (polygonOffset avoids z-fighting)
  const dialGeo = new THREE.CircleGeometry(1.76, 64);
  const dialMat = new THREE.MeshStandardMaterial({
    map: dialTex,
    roughness: 0.58,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const dialMesh = new THREE.Mesh(dialGeo, dialMat);
  dialMesh.rotation.x = -Math.PI / 2;
  dialMesh.position.y = 0.002;
  dialMesh.receiveShadow = true;
  group.add(dialMesh);

  // Soft radial contact shadow plane directly beneath the product
  const shadowTex = makeCanvasTexture(
    256,
    256,
    maxAnisotropy,
    (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.48);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
      grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
    true,
  );
  const shadowGeo = new THREE.PlaneGeometry(2.85, 2.85);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.006;
  group.add(shadowMesh);

  return {
    group,
    dispose: () => disposeObjectTree(group, [dialTex, shadowTex]),
  };
}

function buildHdpeCoil(name: string): BuiltProductModel {
  const isGreen = name.toLowerCase().includes('green');
  const outerColor = isGreen ? '#059669' : '#0284c7';
  const darkStripe = isGreen ? '#064e3b' : '#0c4a6e';

  const group = new THREE.Group();
  const explodeParts: ExplodePart[] = [];

  const outerMat = new THREE.MeshStandardMaterial({
    color: outerColor,
    roughness: 0.28,
    metalness: 0.08,
  });
  const innerLayerMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.78,
    metalness: 0.05,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: darkStripe,
    roughness: 0.42,
    metalness: 0.06,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.68,
    metalness: 0.1,
  });

  // 5 stacked double-layer pipe coils
  const coilCount = 5;
  const ringSpacing = 0.255;
  for (let i = 0; i < coilCount; i++) {
    const ringGroup = new THREE.Group();
    const y = i * ringSpacing;
    const radius = 0.96 + (i % 2 === 0 ? 0.02 : -0.015);

    const outerTorus = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.145, 22, 64), outerMat);
    outerTorus.rotation.x = Math.PI / 2;
    outerTorus.castShadow = true;
    outerTorus.receiveShadow = true;
    ringGroup.add(outerTorus);

    // Inner dark double-layer line peeking on top/bottom
    const innerTorus = new THREE.Mesh(
      new THREE.TorusGeometry(radius - 0.12, 0.072, 16, 48),
      innerLayerMat,
    );
    innerTorus.rotation.x = Math.PI / 2;
    ringGroup.add(innerTorus);

    // Dual colored identification stripe
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.14, 0.014, 10, 64), stripeMat);
    stripe.rotation.x = Math.PI / 2;
    ringGroup.add(stripe);

    ringGroup.position.y = y;
    group.add(ringGroup);

    explodeParts.push({
      object: ringGroup,
      offset: new THREE.Vector3(0, (i - (coilCount - 1) / 2) * 0.26, 0),
    });
  }

  // Inner protective hollow core ring (demonstrates D/Layer thickness)
  const coreRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.76, ringSpacing * coilCount * 0.9, 48, 1, true),
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.72,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );
  coreRing.position.y = ((coilCount - 1) * ringSpacing) / 2;
  group.add(coreRing);
  explodeParts.push({
    object: coreRing,
    offset: new THREE.Vector3(0, 0.95, 0),
  });

  // 4 radial black strapping bands holding the coil tight
  const midY = ((coilCount - 1) * ringSpacing) / 2;
  const strapH = coilCount * ringSpacing + 0.04;
  for (let s = 0; s < 4; s++) {
    const angle = (s * Math.PI) / 2 + Math.PI / 4;
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.11, strapH, 0.44), strapMat);
    strap.position.set(Math.cos(angle) * 0.96, midY, Math.sin(angle) * 0.96);
    strap.rotation.y = -angle + Math.PI / 2;
    strap.castShadow = true;
    group.add(strap);

    explodeParts.push({
      object: strap,
      offset: new THREE.Vector3(Math.cos(angle) * 0.52, 0, Math.sin(angle) * 0.52),
    });
  }

  // Flared pipe tail exiting the top coil so the hollow double-layer cross-section is visible
  const tailGroup = new THREE.Group();
  const tailOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.72, 28), outerMat);
  tailOuter.rotation.z = Math.PI / 2;
  tailOuter.castShadow = true;
  tailGroup.add(tailOuter);

  const tailInner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.105, 0.735, 24),
    innerLayerMat,
  );
  tailInner.rotation.z = Math.PI / 2;
  tailGroup.add(tailInner);

  const tailBore = new THREE.Mesh(
    new THREE.CircleGeometry(0.088, 24),
    new THREE.MeshBasicMaterial({ color: '#020617', side: THREE.DoubleSide }),
  );
  tailBore.position.x = 0.37;
  tailBore.rotation.y = Math.PI / 2;
  tailGroup.add(tailBore);

  tailGroup.position.set(0.55, (coilCount - 1) * ringSpacing + 0.04, 0.96);
  group.add(tailGroup);
  explodeParts.push({
    object: tailGroup,
    offset: new THREE.Vector3(0.45, 0.32, 0.35),
  });

  seatOnFloor(group, 2.05);

  return {
    group,
    explodeParts,
    modelLabel: isGreen ? 'HDPE Double-Layer Coil (Green)' : 'HDPE Double-Layer Coil (Blue)',
    accent: outerColor,
    dispose: () => disposeObjectTree(group),
  };
}

function buildUpvcPipe(name: string, maxAnisotropy: number): BuiltProductModel {
  const lower = name.toLowerCase();
  const isFilter = lower.includes('filter');
  const isWhite = lower.includes('(w)') || lower.includes('samrat');

  // Scale radius authentically from catalog millimeter sizes
  let diameterLabel = '110mm';
  let outerR = 0.42;
  if (lower.includes('82mm') || lower.includes('82 ')) {
    diameterLabel = '82mm';
    outerR = 0.34;
  } else if (lower.includes('160mm') || lower.includes('160 ')) {
    diameterLabel = '160mm';
    outerR = 0.52;
  } else if (lower.includes('200mm') || lower.includes('200 ')) {
    diameterLabel = '200mm';
    outerR = 0.6;
  }

  const group = new THREE.Group();
  const explodeParts: ExplodePart[] = [];

  const wall = 0.045;
  const innerR = outerR - wall;
  const bodyColor = isWhite ? '#f1f5f9' : isFilter ? '#38bdf8' : '#cbd5e1';

  const pipeMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.26,
    metalness: 0.05,
  });
  const boreMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.72,
    metalness: 0.04,
  });
  const gasketMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.85,
    metalness: 0.02,
  });

  // Main hollow pipe cylinder via LatheGeometry (true wall thickness)
  const pipeHeight = 1.65;
  const mainProfile = [
    new THREE.Vector2(innerR, 0),
    new THREE.Vector2(outerR, 0),
    new THREE.Vector2(outerR, pipeHeight),
    new THREE.Vector2(innerR, pipeHeight),
    new THREE.Vector2(innerR, 0),
  ];
  const mainBody = new THREE.Mesh(new THREE.LatheGeometry(mainProfile, 56), pipeMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  // Dark inner bore lining for realistic hollow depth
  const innerSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(innerR - 0.002, innerR - 0.002, pipeHeight - 0.02, 48, 1, true),
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.8,
      side: THREE.BackSide,
    }),
  );
  innerSleeve.position.y = pipeHeight / 2;
  group.add(innerSleeve);
  explodeParts.push({
    object: innerSleeve,
    offset: new THREE.Vector3(0.45, 0.25, 0),
  });

  // Flared bell-socket hub at the top
  const bellGroup = new THREE.Group();
  const socketR = outerR + 0.075;
  const bellProfile = [
    new THREE.Vector2(outerR, 0),
    new THREE.Vector2(outerR + 0.015, 0),
    new THREE.Vector2(socketR, 0.14),
    new THREE.Vector2(socketR, 0.44),
    new THREE.Vector2(socketR - wall * 0.8, 0.44),
    new THREE.Vector2(outerR - 0.005, 0.12),
    new THREE.Vector2(outerR, 0),
  ];
  const bellMesh = new THREE.Mesh(new THREE.LatheGeometry(bellProfile, 56), pipeMat);
  bellMesh.castShadow = true;
  bellGroup.add(bellMesh);
  bellGroup.position.y = pipeHeight - 0.04;
  group.add(bellGroup);
  explodeParts.push({
    object: bellGroup,
    offset: new THREE.Vector3(0, 0.65, 0),
  });

  // Black rubber sealing gasket ring inside the socket
  const gasket = new THREE.Mesh(new THREE.TorusGeometry(outerR + 0.032, 0.032, 16, 56), gasketMat);
  gasket.rotation.x = Math.PI / 2;
  gasket.position.y = pipeHeight + 0.26;
  group.add(gasket);
  explodeParts.push({
    object: gasket,
    offset: new THREE.Vector3(0, 1.05, 0),
  });

  // Bottom chamfered collar / bevel ring
  const bottomCollar = new THREE.Mesh(
    new THREE.TorusGeometry(outerR, 0.016, 12, 56),
    boreMat,
  );
  bottomCollar.rotation.x = Math.PI / 2;
  bottomCollar.position.y = 0.04;
  group.add(bottomCollar);
  explodeParts.push({
    object: bottomCollar,
    offset: new THREE.Vector3(0, -0.35, 0),
  });

  // Optional radial slotted screen rings for uPVC Filter pipes
  if (isFilter) {
    const slotGroup = new THREE.Group();
    const slotMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.78,
      metalness: 0.05,
    });
    for (let i = 0; i < 12; i++) {
      const y = 0.28 + i * 0.09;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(outerR + 0.004, 0.012, 8, 48), slotMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      slotGroup.add(ring);
    }
    group.add(slotGroup);
    explodeParts.push({
      object: slotGroup,
      offset: new THREE.Vector3(-0.52, 0.15, 0.2),
    });
  }

  // Printed specification label band
  const labelTex = makeCanvasTexture(1024, 160, maxAnisotropy, (ctx, w, h) => {
    ctx.fillStyle = isFilter ? '#0284c7' : '#0d9488';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 12, w, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 44px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = isFilter
      ? `uPVC FILTER ${diameterLabel} · SLOTTED SCREEN`
      : `uPVC ${diameterLabel} · HEAVY DUTY SANITARY`;
    ctx.fillText(text, w / 2, h / 2);
  });

  const labelBand = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR + 0.008, outerR + 0.008, 0.24, 56, 1, true),
    new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.42,
      metalness: 0.05,
    }),
  );
  labelBand.position.y = pipeHeight * 0.56;
  group.add(labelBand);
  explodeParts.push({
    object: labelBand,
    offset: new THREE.Vector3(0, 0.0, 0.55),
  });

  // Slight presentation tilt for dramatic 360° silhouette
  const pivot = new THREE.Group();
  pivot.add(group);
  pivot.rotation.z = -0.14;
  seatOnFloor(pivot, 2.25);

  return {
    group: pivot,
    explodeParts,
    modelLabel: isFilter ? `uPVC Filter Pipe (${diameterLabel})` : `uPVC Pipe (${diameterLabel})`,
    accent: '#0d9488',
    dispose: () => disposeObjectTree(pivot, [labelTex]),
  };
}

function buildPowerDrill(): BuiltProductModel {
  const group = new THREE.Group();
  const explodeParts: ExplodePart[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#1d4ed8',
    roughness: 0.28,
    metalness: 0.14,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.86,
    metalness: 0.04,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.22,
    metalness: 0.92,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.36,
    metalness: 0.84,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    roughness: 0.35,
    metalness: 0.2,
  });

  // Battery pack base
  const batteryGroup = new THREE.Group();
  const batBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.96), rubberMat);
  batBase.castShadow = true;
  batBase.receiveShadow = true;
  batteryGroup.add(batBase);

  const batAccent = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.09, 0.72), bodyMat);
  batAccent.position.y = 0.09;
  batteryGroup.add(batAccent);

  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.08), accentMat);
  latch.position.set(0, 0.12, 0.49);
  batteryGroup.add(latch);

  batteryGroup.position.set(0, 0.17, 0.0);
  group.add(batteryGroup);
  explodeParts.push({
    object: batteryGroup,
    offset: new THREE.Vector3(0, -0.42, 0),
  });

  // Contoured ergonomic grip handle
  const handleGroup = new THREE.Group();
  const gripShape = new THREE.Shape();
  gripShape.moveTo(-0.18, 0);
  gripShape.lineTo(0.2, 0);
  gripShape.lineTo(0.08, 1.02);
  gripShape.lineTo(-0.24, 1.02);
  gripShape.closePath();
  const gripGeo = new THREE.ExtrudeGeometry(gripShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 4,
  });
  gripGeo.center();
  const gripMesh = new THREE.Mesh(gripGeo, bodyMat);
  gripMesh.rotation.y = Math.PI / 2;
  gripMesh.castShadow = true;
  handleGroup.add(gripMesh);

  const rubberOverlay = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.86, 0.16), rubberMat);
  rubberOverlay.position.set(0, 0.0, -0.14);
  rubberOverlay.rotation.x = 0.08;
  handleGroup.add(rubberOverlay);

  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.16), accentMat);
  trigger.position.set(0, 0.34, 0.24);
  handleGroup.add(trigger);

  handleGroup.position.set(0, 0.84, -0.05);
  group.add(handleGroup);

  // Upper motor housing barrel
  const motorGroup = new THREE.Group();
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 1.15, 36), bodyMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.castShadow = true;
  motorGroup.add(barrel);

  // Rear cooling vent ribs
  for (let i = 0; i < 4; i++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.59, 0.045, 0.06), rubberMat);
    vent.position.set(0, 0.04 + (i - 1.5) * 0.08, -0.34);
    motorGroup.add(vent);
  }
  const backCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.12, 32), rubberMat);
  backCap.rotation.x = Math.PI / 2;
  backCap.position.z = -0.62;
  motorGroup.add(backCap);

  motorGroup.position.set(0, 1.48, -0.1);
  group.add(motorGroup);
  explodeParts.push({
    object: motorGroup,
    offset: new THREE.Vector3(0, 0.3, -0.15),
  });

  // Gearbox collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.27, 0.26, 36), metalMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.48, 0.58);
  collar.castShadow = true;
  group.add(collar);
  explodeParts.push({
    object: collar,
    offset: new THREE.Vector3(0, 0.3, 0.28),
  });

  // Keyless ribbed chuck
  const chuckGroup = new THREE.Group();
  const chuckMain = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.38, 28), darkMetalMat);
  chuckMain.rotation.x = Math.PI / 2;
  chuckMain.castShadow = true;
  chuckGroup.add(chuckMain);

  const chuckNose = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.18, 0.16, 28), metalMat);
  chuckNose.rotation.x = Math.PI / 2;
  chuckNose.position.z = 0.26;
  chuckGroup.add(chuckNose);

  chuckGroup.position.set(0, 1.48, 0.9);
  group.add(chuckGroup);
  explodeParts.push({
    object: chuckGroup,
    offset: new THREE.Vector3(0, 0.3, 0.65),
  });

  // Chrome drill bit
  const bit = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 0.66, 20), metalMat);
  bit.rotation.x = Math.PI / 2;
  bit.position.set(0, 1.48, 1.46);
  bit.castShadow = true;
  group.add(bit);
  explodeParts.push({
    object: bit,
    offset: new THREE.Vector3(0, 0.3, 1.05),
  });

  // Small LED worklight above trigger
  const workLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 16, 16),
    new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#bae6fd',
      emissiveIntensity: 1.6,
      roughness: 0.12,
    }),
  );
  workLed.position.set(0, 1.24, 0.34);
  group.add(workLed);

  seatOnFloor(group, 2.2);

  return {
    group,
    explodeParts,
    modelLabel: 'Cordless Brushless Power Drill',
    accent: '#1d4ed8',
    dispose: () => disposeObjectTree(group),
  };
}

function buildPaintTin(maxAnisotropy: number): BuiltProductModel {
  const group = new THREE.Group();
  const explodeParts: ExplodePart[] = [];

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#d4dce6',
    metalness: 0.9,
    roughness: 0.22,
  });
  const lidMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.85,
    roughness: 0.24,
  });
  const handleGripMat = new THREE.MeshStandardMaterial({
    color: '#065f46',
    roughness: 0.62,
    metalness: 0.04,
  });

  // Main cylindrical drum body
  const drumHeight = 1.6;
  const drumR = 0.72;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(drumR, drumR, drumHeight, 64), steelMat);
  drum.position.y = drumHeight / 2;
  drum.castShadow = true;
  drum.receiveShadow = true;
  group.add(drum);

  // Crisp emerald/white wraparound paint label
  const labelTex = makeCanvasTexture(1024, 512, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#047857');
    grad.addColorStop(0.65, '#059669');
    grad.addColorStop(1, '#064e3b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Crisp white editorial stripe
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, h * 0.14, w, h * 0.36);

    ctx.fillStyle = '#064e3b';
    ctx.font = '800 58px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PRO FINISH', w / 2, h * 0.33);

    ctx.fillStyle = '#6ee7b7';
    ctx.font = '600 28px ui-monospace, monospace';
    ctx.fillText('EXTERIOR EMULSION · 4 LITRE', w / 2, h * 0.43);

    // Stylized glossy paint swatch dots
    const colors = ['#fef08a', '#38bdf8', '#f472b6', '#34d399', '#fb923c'];
    colors.forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(w * 0.3 + idx * (w * 0.1), h * 0.72, 30, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  const labelMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(drumR + 0.008, drumR + 0.008, drumHeight * 0.78, 64, 1, true),
    new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.34,
      metalness: 0.06,
    }),
  );
  labelMesh.position.y = drumHeight * 0.5;
  group.add(labelMesh);
  explodeParts.push({
    object: labelMesh,
    offset: new THREE.Vector3(0, 0, 0.38),
  });

  // Rolled bottom chime rim
  const botRim = new THREE.Mesh(new THREE.TorusGeometry(drumR + 0.015, 0.036, 16, 64), steelMat);
  botRim.rotation.x = Math.PI / 2;
  botRim.position.y = 0.036;
  group.add(botRim);

  // Recessed lid assembly
  const lidGroup = new THREE.Group();
  const topRim = new THREE.Mesh(new THREE.TorusGeometry(drumR + 0.015, 0.04, 16, 64), steelMat);
  topRim.rotation.x = Math.PI / 2;
  lidGroup.add(topRim);

  const lidPlate = new THREE.Mesh(new THREE.CylinderGeometry(drumR, drumR, 0.05, 64), lidMat);
  lidPlate.position.y = -0.01;
  lidPlate.castShadow = true;
  lidGroup.add(lidPlate);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(drumR * 0.78, 0.018, 12, 56),
    steelMat,
  );
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 0.02;
  lidGroup.add(innerRing);

  lidGroup.position.y = drumHeight;
  group.add(lidGroup);
  explodeParts.push({
    object: lidGroup,
    offset: new THREE.Vector3(0, 0.72, 0),
  });

  // Glossy liquid paint surface inside drum (revealed nicely when exploded!)
  const liquidSurface = new THREE.Mesh(
    new THREE.CylinderGeometry(drumR - 0.03, drumR - 0.03, 0.04, 48),
    new THREE.MeshPhysicalMaterial({
      color: '#10b981',
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }),
  );
  liquidSurface.position.y = drumHeight - 0.08;
  group.add(liquidSurface);
  explodeParts.push({
    object: liquidSurface,
    offset: new THREE.Vector3(0, 0.28, 0),
  });

  // Arched bail wire handle + ergonomic grip roller
  const handleGroup = new THREE.Group();
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(drumR + 0.04), drumHeight - 0.16, 0),
    new THREE.Vector3(-(drumR + 0.06), drumHeight + 0.35, 0.56),
    new THREE.Vector3(0, drumHeight + 0.58, 0.76),
    new THREE.Vector3(drumR + 0.06, drumHeight + 0.35, 0.56),
    new THREE.Vector3(drumR + 0.04, drumHeight - 0.16, 0),
  ]);
  const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 44, 0.02, 12, false), steelMat);
  wireMesh.castShadow = true;
  handleGroup.add(wireMesh);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.42, 20), handleGripMat);
  grip.rotation.z = Math.PI / 2;
  grip.position.set(0, drumHeight + 0.58, 0.76);
  handleGroup.add(grip);

  group.add(handleGroup);
  explodeParts.push({
    object: handleGroup,
    offset: new THREE.Vector3(0, 1.08, 0.22),
  });

  seatOnFloor(group, 2.05);

  return {
    group,
    explodeParts,
    modelLabel: 'Industrial Paint & Coating Drum',
    accent: '#059669',
    dispose: () => disposeObjectTree(group, [labelTex]),
  };
}

function buildElectricalSpool(): BuiltProductModel {
  const group = new THREE.Group();
  const explodeParts: ExplodePart[] = [];

  const flangeMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.58,
    metalness: 0.22,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: '#d97706',
    metalness: 0.92,
    roughness: 0.22,
  });
  const pvcMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.34,
    metalness: 0.06,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.4,
    metalness: 0.65,
  });

  // Bottom flange
  const botFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 0.12, 64), flangeMat);
  botFlange.position.y = 0.06;
  botFlange.castShadow = true;
  botFlange.receiveShadow = true;
  group.add(botFlange);
  explodeParts.push({
    object: botFlange,
    offset: new THREE.Vector3(0, -0.35, 0),
  });

  // Central metal core hub
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.24, 36), hubMat);
  hub.position.y = 0.68;
  hub.castShadow = true;
  group.add(hub);
  explodeParts.push({
    object: hub,
    offset: new THREE.Vector3(0, 0.05, 0),
  });

  // Dense copper cable windings
  const windingGroup = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const wire = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.056, 16, 64), copperMat);
    wire.rotation.x = Math.PI / 2;
    wire.position.y = 0.19 + i * 0.088;
    wire.castShadow = true;
    windingGroup.add(wire);
  }
  group.add(windingGroup);
  explodeParts.push({
    object: windingGroup,
    offset: new THREE.Vector3(0.36, 0.2, 0),
  });

  // Top flange
  const topFlangeGroup = new THREE.Group();
  const topFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.95, 0.12, 64), flangeMat);
  topFlange.castShadow = true;
  topFlangeGroup.add(topFlange);

  const labelCap = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.024, 12, 48), pvcMat);
  labelCap.rotation.x = Math.PI / 2;
  labelCap.position.y = 0.064;
  topFlangeGroup.add(labelCap);

  topFlangeGroup.position.y = 1.3;
  group.add(topFlangeGroup);
  explodeParts.push({
    object: topFlangeGroup,
    offset: new THREE.Vector3(0, 0.72, 0),
  });

  // Loose insulated copper cable lead curving out from the spool
  const leadGroup = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.68, 0.56, 0.18),
    new THREE.Vector3(1.1, 0.42, 0.35),
    new THREE.Vector3(1.25, 0.16, 0.65),
  ]);
  const sheath = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.052, 14, false), pvcMat);
  sheath.castShadow = true;
  leadGroup.add(sheath);

  const tipCopper = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.2, 14), copperMat);
  tipCopper.position.set(1.29, 0.12, 0.76);
  tipCopper.rotation.x = 1.25;
  leadGroup.add(tipCopper);

  group.add(leadGroup);
  explodeParts.push({
    object: leadGroup,
    offset: new THREE.Vector3(0.45, 0, 0.3),
  });

  seatOnFloor(group, 1.9);

  return {
    group,
    explodeParts,
    modelLabel: 'Copper Electrical Cable Spool',
    accent: '#d97706',
    dispose: () => disposeObjectTree(group),
  };
}

function buildBrassPadlock(): BuiltProductModel {
  const group = new THREE.Group();
  const explodeParts: ExplodePart[] = [];

  const brassMat = new THREE.MeshStandardMaterial({
    color: '#d4a13d',
    metalness: 0.9,
    roughness: 0.24,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.96,
    roughness: 0.14,
  });
  const matteBlack = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.78,
    metalness: 0.08,
  });

  // Solid beveled brass padlock body
  const bodyShape = new THREE.Shape();
  const w = 0.66;
  const h = 1.1;
  const r = 0.16;
  bodyShape.moveTo(-w + r, 0);
  bodyShape.lineTo(w - r, 0);
  bodyShape.quadraticCurveTo(w, 0, w, r);
  bodyShape.lineTo(w, h - r);
  bodyShape.quadraticCurveTo(w, h, w - r, h);
  bodyShape.lineTo(-w + r, h);
  bodyShape.quadraticCurveTo(-w, h, -w, h - r);
  bodyShape.lineTo(-w, r);
  bodyShape.quadraticCurveTo(-w, 0, -w + r, 0);

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 5,
  });
  bodyGeo.center();
  const bodyMesh = new THREE.Mesh(bodyGeo, brassMat);
  bodyMesh.position.y = 0.62;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Protective matte bumper collar around base
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.18, 0.62), matteBlack);
  bumper.position.y = 0.09;
  bumper.castShadow = true;
  group.add(bumper);
  explodeParts.push({
    object: bumper,
    offset: new THREE.Vector3(0, -0.35, 0),
  });

  // Keyhole recessed cylinder plate on front face
  const plateGroup = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 32), chromeMat);
  plate.rotation.x = Math.PI / 2;
  plateGroup.add(plate);

  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.19, 0.07), matteBlack);
  plateGroup.add(slot);

  plateGroup.position.set(0, 0.56, 0.28);
  group.add(plateGroup);
  explodeParts.push({
    object: plateGroup,
    offset: new THREE.Vector3(0, 0, 0.5),
  });

  // Hardened chrome U-shackle
  const shackleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.36, 1.1, 0),
    new THREE.Vector3(-0.36, 1.62, 0),
    new THREE.Vector3(-0.24, 1.9, 0),
    new THREE.Vector3(0, 2.0, 0),
    new THREE.Vector3(0.24, 1.9, 0),
    new THREE.Vector3(0.36, 1.62, 0),
    new THREE.Vector3(0.36, 1.1, 0),
  ]);
  const shackle = new THREE.Mesh(
    new THREE.TubeGeometry(shackleCurve, 44, 0.105, 18, false),
    chromeMat,
  );
  shackle.castShadow = true;
  group.add(shackle);
  explodeParts.push({
    object: shackle,
    offset: new THREE.Vector3(0, 0.68, 0),
  });

  // Cut brass key resting beside the padlock (slides out cleanly on explode)
  const keyGroup = new THREE.Group();
  const keyBow = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 12, 24), brassMat);
  keyBow.position.y = 0.18;
  keyGroup.add(keyBow);

  const keyBlade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.04), chromeMat);
  keyBlade.position.y = -0.18;
  keyGroup.add(keyBlade);

  keyGroup.position.set(1.02, 0.36, 0.26);
  keyGroup.rotation.set(0.18, -0.35, -0.25);
  group.add(keyGroup);
  explodeParts.push({
    object: keyGroup,
    offset: new THREE.Vector3(0.55, 0.28, 0.35),
  });

  seatOnFloor(group, 2.15);

  return {
    group,
    explodeParts,
    modelLabel: 'Heavy-Duty Brass Padlock & Hardware',
    accent: '#0f5132',
    dispose: () => disposeObjectTree(group),
  };
}

/** Builds a rich multi-part procedural 3D hardware model matching the product's category & name. */
export function buildProceduralProductModel(
  category: string,
  name: string,
  maxAnisotropy: number,
): BuiltProductModel {
  const kind = detectModelKind(category, name);
  switch (kind) {
    case 'hdpe_coil':
      return buildHdpeCoil(name);
    case 'upvc_pipe':
      return buildUpvcPipe(name, maxAnisotropy);
    case 'power_drill':
      return buildPowerDrill();
    case 'paint_tin':
      return buildPaintTin(maxAnisotropy);
    case 'electrical_spool':
      return buildElectricalSpool();
    case 'brass_padlock':
    default:
      return buildBrassPadlock();
  }
}

/**
 * 360° / 5D Studio Photo Prism mode:
 * Maps the generated studio render photo onto both faces of a beveled acrylic/titanium slab
 * with layered depth plates that pull apart as the user adjusts the 5D Depth slider.
 */
export function buildPhotoPrismModel(
  imageSrc: string,
  label: string,
  accent: string,
  maxAnisotropy: number,
  onTextureReady?: () => void,
): BuiltProductModel {
  const group = new THREE.Group();
  const explodeParts: ExplodePart[] = [];

  const loader = new THREE.TextureLoader();
  const tex = loader.load(imageSrc, () => {
    tex.needsUpdate = true;
    onTextureReady?.();
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));

  // Brushed dark aluminum center core chassis
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.78,
    roughness: 0.28,
  });
  const core = new THREE.Mesh(new THREE.BoxGeometry(1.76, 1.76, 0.16), coreMat);
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Subtle accent rim strip
  const accentMat = new THREE.MeshStandardMaterial({
    color: accent,
    metalness: 0.45,
    roughness: 0.3,
  });
  const accentRim = new THREE.Mesh(new THREE.BoxGeometry(1.81, 1.81, 0.045), accentMat);
  group.add(accentRim);

  // Front studio photo plate
  const faceMat = new THREE.MeshPhysicalMaterial({
    map: tex,
    roughness: 0.18,
    metalness: 0.04,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 1.66), faceMat);
  frontFace.position.z = 0.088;
  group.add(frontFace);
  explodeParts.push({
    object: frontFace,
    offset: new THREE.Vector3(0, 0, 0.42),
  });

  // Back studio photo plate (rotated 180° around Y so full 360° spin looks complete)
  const backFace = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 1.66), faceMat);
  backFace.rotation.y = Math.PI;
  backFace.position.z = -0.088;
  group.add(backFace);
  explodeParts.push({
    object: backFace,
    offset: new THREE.Vector3(0, 0, -0.42),
  });

  // Frosted acrylic corner stand foot
  const standMat = new THREE.MeshPhysicalMaterial({
    color: '#e2e8f0',
    roughness: 0.22,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const stand = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 0.42), standMat);
  stand.position.y = -0.95;
  stand.castShadow = true;
  group.add(stand);
  explodeParts.push({
    object: stand,
    offset: new THREE.Vector3(0, -0.22, 0),
  });

  // Front glossy glass shield pane (reveals 5D parallax layers when depth slider is dragged!)
  const glassPaneMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.12,
    roughness: 0.06,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    depthWrite: false,
  });
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.86, 0.025), glassPaneMat);
  frontGlass.position.z = 0.135;
  group.add(frontGlass);
  explodeParts.push({
    object: frontGlass,
    offset: new THREE.Vector3(0, 0, 0.78),
  });

  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.86, 0.025), glassPaneMat);
  backGlass.position.z = -0.135;
  group.add(backGlass);
  explodeParts.push({
    object: backGlass,
    offset: new THREE.Vector3(0, 0, -0.78),
  });

  seatOnFloor(group, 2.05);

  return {
    group,
    explodeParts,
    modelLabel: `${label} · 360° Studio Prism`,
    accent,
    dispose: () => disposeObjectTree(group, [tex]),
  };
}
