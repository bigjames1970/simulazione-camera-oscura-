import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import type { SafelightMode } from '../engine/webglPipeline';
import {
  EXPOSURE_TO_BATH_DURATION_MS,
  evaluateExposeToBathPose,
} from './choreographyTimeline';

export interface ExposeToBathOptions {
  canvas: HTMLCanvasElement;
  snapshotCanvas: HTMLCanvasElement | null;
  aspectRatio: number;
  safelightMode: SafelightMode;
  onSplash?: () => void;
  onComplete: () => void;
}

export interface TransitionHandle {
  cancel: () => void;
}

function getSafelightColors(mode: SafelightMode): { lamp: number; ambient: number; liquid: number } {
  if (mode === 'amber') {
    return { lamp: 0xff9f2e, ambient: 0x3b2410, liquid: 0x1a1209 };
  }
  if (mode === 'white') {
    return { lamp: 0xf0f4f8, ambient: 0x4b5563, liquid: 0x14181f };
  }
  return { lamp: 0xff3b2b, ambient: 0x381210, liquid: 0x170b0b };
}

function buildPaperGeometry(width: number, height: number): {
  geometry: PlaneGeometry;
  basePositions: Float32Array;
} {
  const segX = 20;
  const segY = 14;
  const geometry = new PlaneGeometry(width, height, segX, segY);
  const posAttr = geometry.attributes.position;
  const basePositions = new Float32Array(posAttr.array as Float32Array);
  return { geometry, basePositions };
}

function applyPaperCurl(
  geometry: PlaneGeometry,
  basePositions: Float32Array,
  width: number,
  curl: number,
): void {
  const posAttr = geometry.attributes.position;
  const arr = posAttr.array as Float32Array;
  const halfW = Math.max(0.001, width * 0.5);
  for (let i = 0; i < arr.length; i += 3) {
    const bx = basePositions[i];
    const by = basePositions[i + 1];
    const bz = basePositions[i + 2];
    const nx = bx / halfW;
    // Leggera curvatura parabolica morbida che richiama un foglio bagnato sospeso
    const bend = curl * 0.14 * (1 - nx * nx) - curl * 0.04 * (by * by);
    arr[i] = bx;
    arr[i + 1] = by;
    arr[i + 2] = bz + bend;
  }
  posAttr.needsUpdate = true;
  geometry.computeVertexNormals();
}

/**
 * Avvia la transizione 3D procedurale "Esponi e immergi in bacinella"
 * con Three.js caricato in lazy-load. Al termine rilascia tutte le risorse GPU.
 */
export function runExposeToBathTransition(options: ExposeToBathOptions): TransitionHandle {
  const { canvas, snapshotCanvas, safelightMode, onSplash, onComplete } = options;
  const safeAspect = Number.isFinite(options.aspectRatio)
    ? Math.max(0.6, Math.min(2.2, options.aspectRatio))
    : 1.5;

  const width = canvas.clientWidth || window.innerWidth || 800;
  const height = canvas.clientHeight || window.innerHeight || 500;

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'default',
    });
  } catch {
    onComplete();
    return { cancel: () => {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = SRGBColorSpace;

  const colors = getSafelightColors(safelightMode);
  const scene = new Scene();
  scene.background = new Color(0x090707);

  const camera = new PerspectiveCamera(42, width / Math.max(1, height), 0.1, 25);

  // Illuminazione safelight + luce ingranditore (flash)
  const hemi = new HemisphereLight(colors.ambient, 0x050404, 0.9);
  scene.add(hemi);

  const safelight = new PointLight(colors.lamp, 9.5, 14, 1.4);
  safelight.position.set(0.3, 2.7, 0.8);
  scene.add(safelight);

  const keyLight = new DirectionalLight(colors.lamp, 1.3);
  keyLight.position.set(-1.6, 3.2, 1.8);
  scene.add(keyLight);

  const enlargerFlashLight = new PointLight(0xfff4e0, 0, 8, 1.5);
  enlargerFlashLight.position.set(-0.95, 1.9, 0.28);
  scene.add(enlargerFlashLight);

  // Piano banco di lavoro
  const benchGeo = new PlaneGeometry(10, 6);
  const benchMat = new MeshStandardMaterial({
    color: 0x120f0f,
    roughness: 0.85,
    metalness: 0.08,
  });
  const bench = new Mesh(benchGeo, benchMat);
  bench.rotation.x = -Math.PI / 2;
  bench.position.y = -0.14;
  scene.add(bench);

  // Dimensioni foglio fotografico
  const paperH = 1.05;
  const paperW = paperH * safeAspect;

  // Cornice ingranditore (sinistra)
  const easelGroup = new Group();
  easelGroup.position.set(-0.95, -0.11, 0.28);
  const easelGeo = new BoxGeometry(paperW + 0.18, 0.05, paperH + 0.18);
  const easelMat = new MeshStandardMaterial({
    color: 0x201c1c,
    roughness: 0.65,
    metalness: 0.35,
  });
  const easel = new Mesh(easelGeo, easelMat);
  easelGroup.add(easel);
  scene.add(easelGroup);

  // Bacinella chimica di sviluppo (centro)
  const trayGroup = new Group();
  const trayW = paperW + 0.34;
  const trayD = paperH + 0.34;
  const wallT = 0.06;
  const wallH = 0.18;

  const trayMat = new MeshStandardMaterial({
    color: 0x272222,
    roughness: 0.4,
    metalness: 0.25,
  });
  const trayBaseGeo = new BoxGeometry(trayW, 0.04, trayD);
  const trayBase = new Mesh(trayBaseGeo, trayMat);
  trayBase.position.y = -0.11;
  trayGroup.add(trayBase);

  const wallFrontGeo = new BoxGeometry(trayW, wallH, wallT);
  const wallSideGeo = new BoxGeometry(wallT, wallH, trayD - wallT * 2);

  const wallFront = new Mesh(wallFrontGeo, trayMat);
  wallFront.position.set(0, -0.02, trayD * 0.5 - wallT * 0.5);
  const wallBack = new Mesh(wallFrontGeo, trayMat);
  wallBack.position.set(0, -0.02, -trayD * 0.5 + wallT * 0.5);
  const wallLeft = new Mesh(wallSideGeo, trayMat);
  wallLeft.position.set(-trayW * 0.5 + wallT * 0.5, -0.02, 0);
  const wallRight = new Mesh(wallSideGeo, trayMat);
  wallRight.position.set(trayW * 0.5 - wallT * 0.5, -0.02, 0);

  trayGroup.add(wallFront, wallBack, wallLeft, wallRight);

  // Liquido chimico lucido
  const liquidGeo = new PlaneGeometry(trayW - wallT * 2, trayD - wallT * 2);
  const liquidMat = new MeshStandardMaterial({
    color: colors.liquid,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.52,
  });
  const liquid = new Mesh(liquidGeo, liquidMat);
  liquid.rotation.x = -Math.PI / 2;
  liquid.position.y = 0.015;
  trayGroup.add(liquid);

  // Onda circolare d'impatto (splash)
  const rippleGeo = new RingGeometry(0.16, 0.23, 48);
  const rippleMat = new MeshStandardMaterial({
    color: colors.lamp,
    emissive: colors.lamp,
    emissiveIntensity: 0.55,
    roughness: 0.15,
    metalness: 0.2,
    transparent: true,
    opacity: 0,
    side: DoubleSide,
  });
  const ripple = new Mesh(rippleGeo, rippleMat);
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.y = 0.022;
  trayGroup.add(ripple);

  scene.add(trayGroup);

  // Foglio fotografico flessibile con snapshot della stampa corrente
  const { geometry: paperGeo, basePositions } = buildPaperGeometry(paperW, paperH);
  let paperTexture: CanvasTexture | null = null;
  if (snapshotCanvas) {
    paperTexture = new CanvasTexture(snapshotCanvas);
    paperTexture.colorSpace = SRGBColorSpace;
  }

  const paperMat = new MeshStandardMaterial({
    color: paperTexture ? 0xffffff : 0xebe6de,
    map: paperTexture,
    emissive: new Color(0xfff4e6),
    emissiveIntensity: 0.15,
    roughness: 0.45,
    metalness: 0.04,
    side: DoubleSide,
  });
  const paper = new Mesh(paperGeo, paperMat);
  scene.add(paper);

  let rafId = 0;
  let finished = false;
  let splashFired = false;
  const startTime = performance.now();

  const cleanup = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    paperTexture?.dispose();
    paperGeo.dispose();
    paperMat.dispose();
    benchGeo.dispose();
    benchMat.dispose();
    easelGeo.dispose();
    easelMat.dispose();
    trayBaseGeo.dispose();
    wallFrontGeo.dispose();
    wallSideGeo.dispose();
    trayMat.dispose();
    liquidGeo.dispose();
    liquidMat.dispose();
    rippleGeo.dispose();
    rippleMat.dispose();
    renderer.dispose();
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    cleanup();
    onComplete();
  };

  const tick = (now: number) => {
    if (finished) return;
    const rawT = Math.min(1, Math.max(0, (now - startTime) / EXPOSURE_TO_BATH_DURATION_MS));
    const pose = evaluateExposeToBathPose(rawT);

    if (pose.splashTriggered && !splashFired) {
      splashFired = true;
      onSplash?.();
    }

    // Aggiorna flash ingranditore e carta
    enlargerFlashLight.intensity = pose.flash * 14.0;
    paperMat.emissiveIntensity = pose.flash * 0.72 + (1 - pose.revealFactor) * 0.12;

    paper.position.set(pose.paperX, pose.paperY, pose.paperZ);
    paper.rotation.set(pose.paperRotX, pose.paperRotY, pose.paperRotZ);
    applyPaperCurl(paperGeo, basePositions, paperW, pose.paperCurl);

    // Aggiorna onda nella bacinella
    const scale = 0.65 + pose.rippleProgress * 3.1;
    ripple.scale.set(scale, scale, 1);
    rippleMat.opacity = pose.rippleStrength * 0.65;

    // Aggiorna camera e opacita overlay
    camera.position.set(pose.cameraPos[0], pose.cameraPos[1], pose.cameraPos[2]);
    camera.lookAt(pose.cameraLookAt[0], pose.cameraLookAt[1], pose.cameraLookAt[2]);
    canvas.style.opacity = pose.overlayOpacity.toFixed(3);

    renderer.render(scene, camera);

    if (rawT >= 1) {
      finish();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  // Primo frame sincrono per evitare flash vuoti
  tick(startTime);

  return { cancel: finish };
}
