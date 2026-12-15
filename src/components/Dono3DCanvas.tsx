import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Dono3DMood = 'wave' | 'read' | 'thinking' | 'celebrate';

interface Dono3DCanvasProps {
  mood: Dono3DMood;
  size: number;
  speaking?: boolean;
  jumpTrigger?: number;
  interactive?: boolean;
  onTap?: () => void;
  title?: string;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.58)');
    grad.addColorStop(0.5, 'rgba(30, 27, 75, 0.28)');
    grad.addColorStop(1, 'rgba(30, 27, 75, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export const Dono3DCanvas: React.FC<Dono3DCanvasProps> = ({
  mood,
  size,
  speaking = false,
  jumpTrigger = 0,
  interactive = true,
  onTap,
  title,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const moodRef = useRef<Dono3DMood>(mood);
  const speakingRef = useRef<boolean>(speaking);
  const spinEnergyRef = useRef<number>(0);
  const jumpEnergyRef = useRef<number>(0);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  useEffect(() => {
    if (jumpTrigger > 0) {
      spinEnergyRef.current = Math.PI * 2;
      jumpEnergyRef.current = 1.0;
    }
  }, [jumpTrigger]);

  // Drag-to-rotate 360° + click-to-trigger state
  const dragStateRef = useRef({
    isDown: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    movedDist: 0,
    userRotY: 0,
    userRotX: 0,
    velY: 0,
  });

  // Global cursor tracking so Dono's 3D head & glossy eyes look toward where the student is working
  const lookTargetRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(size, size);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;

    const dom = renderer.domElement;
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(dom);

    const scene = new THREE.Scene();

    // Real HDR Studio RoomEnvironment for Pixar-like glossy reflections on eyes, gold, and velvet feathers
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.12, 5.25);
    camera.lookAt(0, 0.04, 0);

    // 4-point Studio Lighting (Key + Cool Fill + Neon Rim + Magical Book Uplight)
    const hemiLight = new THREE.HemisphereLight(0xeef2ff, 0x1e1b4b, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.35);
    keyLight.position.set(2.8, 4.2, 4.5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    fillLight.position.set(-3.4, 1.4, 2.8);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xc084fc, 2.6);
    rimLight.position.set(-2.2, 3.0, -3.8);
    scene.add(rimLight);

    const cyanRimLight = new THREE.DirectionalLight(0x38bdf8, 1.9);
    cyanRimLight.position.set(2.8, -1.2, -3.2);
    scene.add(cyanRimLight);

    const bookGlowLight = new THREE.PointLight(0xfbbf24, 0, 2.6);
    bookGlowLight.position.set(0, -0.42, 1.15);
    scene.add(bookGlowLight);

    // ==================== PBR MATERIALS ====================
    const indigoPlumageMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#5b54f5'),
      emissive: new THREE.Color('#312e81'),
      emissiveIntensity: 0.14,
      roughness: 0.38,
      metalness: 0.05,
      sheen: 1.0,
      sheenRoughness: 0.28,
      sheenColor: new THREE.Color('#e0e7ff'),
      clearcoat: 0.22,
      clearcoatRoughness: 0.32,
    });

    const deepWingMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#4338ca'),
      emissive: new THREE.Color('#1e1b4b'),
      emissiveIntensity: 0.12,
      roughness: 0.34,
      metalness: 0.08,
      sheen: 1.0,
      sheenRoughness: 0.26,
      sheenColor: new THREE.Color('#a5b4fc'),
      clearcoat: 0.24,
    });

    const lavenderAccentMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#a5b4fc'),
      roughness: 0.44,
      metalness: 0.02,
      sheen: 0.8,
      sheenColor: new THREE.Color('#ffffff'),
    });

    const creamBellyMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#eef2ff'),
      roughness: 0.48,
      metalness: 0.01,
      sheen: 0.9,
      sheenRoughness: 0.4,
      sheenColor: new THREE.Color('#ffffff'),
    });

    const whiteDiscMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.32,
      metalness: 0.01,
      clearcoat: 0.2,
      clearcoatRoughness: 0.3,
    });

    const scleraMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    const irisOuterMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#38bdf8'),
      emissive: new THREE.Color('#0284c7'),
      emissiveIntensity: 0.22,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    const irisInnerMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#312e81'),
      roughness: 0.1,
      clearcoat: 1.0,
    });

    const pupilMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#060813'),
      roughness: 0.08,
    });

    const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const blushMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fb7185'),
      emissive: new THREE.Color('#f43f5e'),
      emissiveIntensity: 0.25,
      roughness: 0.55,
    });

    const beakGoldMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#fbbf24'),
      emissive: new THREE.Color('#d97706'),
      emissiveIntensity: 0.08,
      roughness: 0.22,
      metalness: 0.18,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
    });

    const metallicGoldMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#facc15'),
      emissive: new THREE.Color('#b45309'),
      emissiveIntensity: 0.12,
      roughness: 0.18,
      metalness: 0.88,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    });

    const capVelvetMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#1e1b4b'),
      roughness: 0.5,
      metalness: 0.08,
      sheen: 1.0,
      sheenRoughness: 0.35,
      sheenColor: new THREE.Color('#6366f1'),
    });

    const glassLensMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#bae6fd'),
      transparent: true,
      opacity: 0.26,
      roughness: 0.05,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    });

    const bookCoverMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#059669'),
      roughness: 0.32,
      metalness: 0.15,
      clearcoat: 0.4,
    });

    const bookPageMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fef9c3'),
      emissive: new THREE.Color('#fde047'),
      emissiveIntensity: 0.16,
      roughness: 0.45,
    });

    // ==================== GROUND SHADOW ====================
    const shadowTex = createSoftShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 1.45),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -1.27, 0);
    scene.add(shadowPlane);

    // ==================== HIERARCHICAL 3D OWL RIG ====================
    const owlRoot = new THREE.Group();
    scene.add(owlRoot);

    // 1. Plump Chibi Torso
    const torsoGroup = new THREE.Group();
    owlRoot.add(torsoGroup);

    const torsoMesh = new THREE.Mesh(new THREE.SphereGeometry(0.83, 48, 48), indigoPlumageMat);
    torsoMesh.position.set(0, -0.45, 0);
    torsoMesh.scale.set(1.02, 0.92, 0.92);
    torsoGroup.add(torsoMesh);

    // Plush Snowy-Lavender Belly Patch
    const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.64, 40, 40), creamBellyMat);
    bellyMesh.position.set(0, -0.49, 0.27);
    bellyMesh.scale.set(0.95, 0.88, 0.84);
    torsoGroup.add(bellyMesh);

    // 3D Sculpted Tactile Chest Feather Scales (visible 3D relief when rotated!)
    const featherPositions: Array<[number, number, number, number]> = [
      [-0.22, -0.32, 0.78, -0.18],
      [0, -0.30, 0.81, 0],
      [0.22, -0.32, 0.78, 0.18],
      [-0.14, -0.52, 0.79, -0.1],
      [0.14, -0.52, 0.79, 0.1],
      [0, -0.71, 0.75, 0],
    ];
    const chestFeatherGeo = new THREE.SphereGeometry(0.085, 18, 18);
    for (const [fx, fy, fz, rotZ] of featherPositions) {
      const fMesh = new THREE.Mesh(chestFeatherGeo, lavenderAccentMat);
      fMesh.position.set(fx, fy, fz);
      fMesh.scale.set(1.15, 0.75, 0.36);
      fMesh.rotation.z = rotZ;
      torsoGroup.add(fMesh);
    }

    // Cute Scholarly 3D Golden Bow-Tie under Dono's chin!
    const bowTieGroup = new THREE.Group();
    bowTieGroup.position.set(0, -0.11, 0.76);
    bowTieGroup.rotation.x = -0.12;
    torsoGroup.add(bowTieGroup);

    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 18, 18), metallicGoldMat);
    bowKnot.scale.set(1.0, 0.9, 0.75);
    bowTieGroup.add(bowKnot);

    const bowWingGeo = new THREE.ConeGeometry(0.088, 0.17, 20);
    for (const side of [-1, 1] as const) {
      const bw = new THREE.Mesh(bowWingGeo, metallicGoldMat);
      bw.position.set(side * 0.1, 0, -0.01);
      bw.rotation.z = side * (Math.PI / 2);
      bw.rotation.y = -side * 0.15;
      bw.scale.set(1, 1, 0.55);
      bowTieGroup.add(bw);
    }

    // Cute 3D Tail Feathers in Back (rewarding 360° user spin!)
    const tailGeo = new THREE.CapsuleGeometry(0.11, 0.24, 10, 16);
    for (let i = -1; i <= 1; i++) {
      const tailF = new THREE.Mesh(tailGeo, deepWingMat);
      tailF.position.set(i * 0.15, -0.88, -0.68);
      tailF.rotation.x = 0.75;
      tailF.rotation.z = -i * 0.22;
      torsoGroup.add(tailF);
    }

    // 2. Plump 3D Golden Talons (3 toes per foot)
    const toeGeo = new THREE.CapsuleGeometry(0.068, 0.15, 10, 16);
    const buildFoot = (side: -1 | 1) => {
      const foot = new THREE.Group();
      foot.position.set(side * 0.34, -1.14, 0.18);
      for (let t = -1; t <= 1; t++) {
        const toe = new THREE.Mesh(toeGeo, beakGoldMat);
        toe.position.set(t * 0.085, 0, Math.abs(t) * -0.02);
        toe.rotation.x = Math.PI / 2 - 0.12;
        toe.rotation.z = -t * 0.26;
        foot.add(toe);
      }
      return foot;
    };
    owlRoot.add(buildFoot(-1));
    owlRoot.add(buildFoot(1));

    // 3. Articulated Multi-Feather 3D Wings
    const wingMainGeo = new THREE.SphereGeometry(0.36, 32, 32);
    const wingTipGeo = new THREE.CapsuleGeometry(0.075, 0.22, 10, 16);
    const buildWing = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.77, -0.17, 0.05);

      const wingBody = new THREE.Group();
      pivot.add(wingBody);

      const main = new THREE.Mesh(wingMainGeo, deepWingMat);
      main.position.set(side * 0.08, -0.26, 0);
      main.scale.set(0.42, 1.22, 0.74);
      main.rotation.z = side * 0.16;
      wingBody.add(main);

      // 3 overlapping 3D primary flight feathers
      for (let k = 0; k < 3; k++) {
        const tip = new THREE.Mesh(wingTipGeo, k === 1 ? indigoPlumageMat : lavenderAccentMat);
        tip.position.set(side * (0.11 + k * 0.015), -0.56 - k * 0.05, 0.08 - k * 0.08);
        tip.rotation.z = side * (0.22 + k * 0.1);
        tip.rotation.x = 0.12 - k * 0.1;
        wingBody.add(tip);
      }
      return pivot;
    };
    const leftWingPivot = buildWing(-1);
    const rightWingPivot = buildWing(1);
    torsoGroup.add(leftWingPivot);
    torsoGroup.add(rightWingPivot);

    // 4. Articulated Big Expressive 3D Head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.26, 0);
    owlRoot.add(headGroup);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.81, 48, 48), indigoPlumageMat);
    headMesh.position.set(0, 0.15, 0);
    headMesh.scale.set(1.07, 0.94, 0.96);
    headGroup.add(headMesh);

    // 3D Sculpted Owl Ear Tufts (Plumicorns)
    const outerEarGeo = new THREE.ConeGeometry(0.21, 0.5, 28);
    const innerEarGeo = new THREE.ConeGeometry(0.11, 0.34, 20);
    const buildEarTuft = (side: -1 | 1) => {
      const ear = new THREE.Group();
      ear.position.set(side * 0.63, 0.68, 0.04);
      ear.rotation.z = -side * 0.52;
      ear.rotation.x = 0.08;

      const outer = new THREE.Mesh(outerEarGeo, indigoPlumageMat);
      outer.scale.set(1.0, 1.0, 0.62);
      ear.add(outer);

      const inner = new THREE.Mesh(innerEarGeo, lavenderAccentMat);
      inner.position.set(0, -0.03, 0.065);
      inner.scale.set(1.0, 1.0, 0.5);
      ear.add(inner);
      return ear;
    };
    const leftEar = buildEarTuft(-1);
    const rightEar = buildEarTuft(1);
    headGroup.add(leftEar);
    headGroup.add(rightEar);

    // 3D Snowy-Pearl Binocular Facial Mask Discs
    const discGeo = new THREE.SphereGeometry(0.365, 36, 36);
    for (const side of [-1, 1] as const) {
      const disc = new THREE.Mesh(discGeo, whiteDiscMat);
      disc.position.set(side * 0.295, 0.16, 0.585);
      disc.scale.set(1.05, 1.03, 0.52);
      headGroup.add(disc);
    }

    // 3D Rosy Cheek Blushes
    const blushGeo = new THREE.SphereGeometry(0.105, 20, 20);
    for (const side of [-1, 1] as const) {
      const blush = new THREE.Mesh(blushGeo, blushMat);
      blush.position.set(side * 0.52, -0.01, 0.585);
      blush.scale.set(1.25, 0.72, 0.55);
      headGroup.add(blush);
    }

    // 5. Multi-Layer Glossy 3D Pixar Eyes + Blinking 3D Eyelids + Smile Crescents
    const scleraGeo = new THREE.SphereGeometry(0.212, 36, 36);
    const irisOuterGeo = new THREE.SphereGeometry(0.152, 32, 24);
    const irisInnerGeo = new THREE.SphereGeometry(0.125, 28, 20);
    const pupilGeo = new THREE.SphereGeometry(0.088, 24, 20);
    const mainCatchGeo = new THREE.SphereGeometry(0.036, 16, 16);
    const subCatchGeo = new THREE.SphereGeometry(0.018, 12, 12);
    const eyelidGeo = new THREE.SphereGeometry(0.226, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const happyArcGeo = new THREE.TorusGeometry(0.135, 0.03, 14, 28, Math.PI * 0.85);
    const browGeo = new THREE.CapsuleGeometry(0.036, 0.24, 10, 16);

    const buildEyeAssembly = (side: -1 | 1) => {
      const socket = new THREE.Group();
      socket.position.set(side * 0.305, 0.165, 0.645);

      const eyeball = new THREE.Group();
      socket.add(eyeball);

      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      eyeball.add(sclera);

      const irisOuter = new THREE.Mesh(irisOuterGeo, irisOuterMat);
      irisOuter.position.set(0, 0, 0.158);
      irisOuter.scale.set(1, 1, 0.38);
      eyeball.add(irisOuter);

      const irisInner = new THREE.Mesh(irisInnerGeo, irisInnerMat);
      irisInner.position.set(0, 0, 0.175);
      irisInner.scale.set(1, 1, 0.35);
      eyeball.add(irisInner);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(0, 0, 0.192);
      pupil.scale.set(1, 1, 0.34);
      eyeball.add(pupil);

      const catchMain = new THREE.Mesh(mainCatchGeo, catchlightMat);
      catchMain.position.set(0.052, 0.056, 0.214);
      eyeball.add(catchMain);

      const catchSub = new THREE.Mesh(subCatchGeo, catchlightMat);
      catchSub.position.set(-0.048, -0.048, 0.214);
      eyeball.add(catchSub);

      // 3D Blinking Upper Eyelid
      const eyelid = new THREE.Mesh(eyelidGeo, indigoPlumageMat);
      eyelid.rotation.x = -Math.PI * 0.22;
      socket.add(eyelid);

      // Happy 3D Crescent Smile Eye (sits flush on plush white facial disc in celebrate mood)
      const happyArc = new THREE.Mesh(happyArcGeo, capVelvetMat);
      happyArc.position.set(0, -0.02, 0.138);
      happyArc.rotation.z = Math.PI * 0.075;
      happyArc.visible = false;
      socket.add(happyArc);

      // Expressive 3D Sculpted Brow Plume
      const brow = new THREE.Mesh(browGeo, deepWingMat);
      brow.position.set(side * 0.02, 0.245, 0.12);
      brow.rotation.z = Math.PI / 2 - side * 0.16;
      socket.add(brow);

      return { socket, eyeball, eyelid, happyArc, brow };
    };

    const leftEye = buildEyeAssembly(-1);
    const rightEye = buildEyeAssembly(1);
    headGroup.add(leftEye.socket);
    headGroup.add(rightEye.socket);

    // 6. 3D Sculpted Golden Beak (with animated talking lower mandible!)
    const beakGroup = new THREE.Group();
    beakGroup.position.set(0, 0.015, 0.775);
    headGroup.add(beakGroup);

    const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.24, 28), beakGoldMat);
    upperBeak.rotation.x = Math.PI * 0.66;
    upperBeak.scale.set(1.08, 1.0, 0.82);
    beakGroup.add(upperBeak);

    const lowerBeakPivot = new THREE.Group();
    lowerBeakPivot.position.set(0, -0.035, -0.02);
    beakGroup.add(lowerBeakPivot);

    const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.16, 24), beakGoldMat);
    lowerBeak.position.set(0, -0.015, 0.06);
    lowerBeak.rotation.x = Math.PI * 0.74;
    lowerBeak.scale.set(0.95, 1.0, 0.75);
    lowerBeakPivot.add(lowerBeak);

    // 7. 3D Metallic Gold Smart-Glasses (active in read & thinking moods!)
    const glassesGroup = new THREE.Group();
    glassesGroup.position.set(0, 0.165, 0.855);
    headGroup.add(glassesGroup);

    const rimGeo = new THREE.TorusGeometry(0.245, 0.024, 16, 48);
    const lensGeo = new THREE.CylinderGeometry(0.235, 0.235, 0.014, 32);
    for (const side of [-1, 1] as const) {
      const rim = new THREE.Mesh(rimGeo, metallicGoldMat);
      rim.position.set(side * 0.305, 0, 0);
      glassesGroup.add(rim);

      const lens = new THREE.Mesh(lensGeo, glassLensMat);
      lens.position.set(side * 0.305, 0, 0);
      lens.rotation.x = Math.PI / 2;
      glassesGroup.add(lens);

      const temple = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, 0.48, 12),
        metallicGoldMat
      );
      temple.position.set(side * 0.545, 0.01, -0.24);
      temple.rotation.x = Math.PI / 2;
      glassesGroup.add(temple);
    }
    const noseBridge = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.022, 12, 24, Math.PI),
      metallicGoldMat
    );
    noseBridge.position.set(0, 0.02, 0);
    glassesGroup.add(noseBridge);

    // 8. 3D Academic Mortarboard Graduation Cap + Swinging Golden Tassel
    const capGroup = new THREE.Group();
    capGroup.position.set(0, 0.81, -0.02);
    capGroup.rotation.set(-0.07, 0, -0.05);
    headGroup.add(capGroup);

    const skullCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.53, 0.22, 36),
      capVelvetMat
    );
    capGroup.add(skullCap);

    const capGoldBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.525, 0.024, 14, 48),
      metallicGoldMat
    );
    capGoldBand.position.y = -0.095;
    capGoldBand.rotation.x = Math.PI / 2;
    capGroup.add(capGoldBand);

    const mortarBoard = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.058, 1.18), capVelvetMat);
    mortarBoard.position.y = 0.13;
    mortarBoard.rotation.y = Math.PI / 4;
    capGroup.add(mortarBoard);

    const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 20), metallicGoldMat);
    capButton.position.set(0, 0.17, 0);
    capButton.scale.set(1, 0.65, 1);
    capGroup.add(capButton);

    // Cord across top board to right corner + swinging 3D golden tassel
    const topCord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.62, 12),
      metallicGoldMat
    );
    topCord.position.set(0.3, 0.17, 0.08);
    topCord.rotation.z = Math.PI / 2;
    topCord.rotation.y = -0.25;
    capGroup.add(topCord);

    const tasselPivot = new THREE.Group();
    tasselPivot.position.set(0.61, 0.15, 0.15);
    capGroup.add(tasselPivot);

    const dropCord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.34, 12),
      metallicGoldMat
    );
    dropCord.position.y = -0.17;
    tasselPivot.add(dropCord);

    const tasselBead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 16), metallicGoldMat);
    tasselBead.position.y = -0.34;
    tasselPivot.add(tasselBead);

    const tasselFringe = new THREE.Mesh(
      new THREE.ConeGeometry(0.075, 0.2, 20),
      metallicGoldMat
    );
    tasselFringe.position.y = -0.44;
    tasselPivot.add(tasselFringe);

    // 9. 3D Floating Open Hardcover Book (for 'read' mood)
    const bookGroup = new THREE.Group();
    bookGroup.position.set(0, -0.78, 0.92);
    bookGroup.rotation.x = -0.48;
    owlRoot.add(bookGroup);

    for (const side of [-1, 1] as const) {
      const leaf = new THREE.Group();
      leaf.rotation.z = -side * 0.26;
      bookGroup.add(leaf);

      const cover = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.036, 0.56), bookCoverMat);
      cover.position.set(side * 0.23, -0.02, 0);
      leaf.add(cover);

      const pages = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.052, 0.51), bookPageMat);
      pages.position.set(side * 0.22, 0.018, 0);
      leaf.add(pages);
    }
    const spine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.57, 16),
      metallicGoldMat
    );
    spine.rotation.x = Math.PI / 2;
    spine.position.y = -0.02;
    bookGroup.add(spine);

    // 10. Orbiting 3D Faceted Golden Knowledge Stars
    const starsGroup = new THREE.Group();
    owlRoot.add(starsGroup);
    const starGeo = new THREE.OctahedronGeometry(0.085, 0);
    const starMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const star = new THREE.Mesh(starGeo, metallicGoldMat);
      starsGroup.add(star);
      starMeshes.push(star);
    }

    // ==================== CURSOR & VISIBILITY LISTENERS ====================
    const handleWindowPointerMove = (ev: PointerEvent) => {
      if (dragStateRef.current.isDown) return;
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const nx = Math.max(-1, Math.min(1, (ev.clientX - cx) / 260));
      const ny = Math.max(-1, Math.min(1, (ev.clientY - cy) / 220));
      lookTargetRef.current.x = nx;
      lookTargetRef.current.y = -ny;
    };
    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });

    let isVisible = true;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          isVisible = entries[0].isIntersecting;
        }
      },
      { threshold: 0.01 }
    );
    io.observe(host);

    // ==================== 60-120 FPS REAL-TIME 3D ANIMATION LOOP ====================
    let rafId = 0;
    const clock = new THREE.Clock();
    let curLookX = 0;
    let curLookY = 0;
    let glassesScale = moodRef.current === 'read' || moodRef.current === 'thinking' ? 1 : 0;
    let bookScale = moodRef.current === 'read' ? 1 : 0;
    let nextBlinkAt = 1.8 + Math.random() * 2.4;
    let blinkProgress = 0;
    let isBlinking = false;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!isVisible) return;

      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const activeMood = moodRef.current;
      const isSpeaking = speakingRef.current;
      const drag = dragStateRef.current;

      // Smooth spring-back & rotational inertia after 3D user drag
      if (!drag.isDown) {
        drag.userRotY += drag.velY;
        drag.velY *= 0.91;
        drag.userRotY *= 0.955;
        drag.userRotX *= 0.92;
      }

      // Celebratory 360° spin & jump decay on click
      let spinOffset = 0;
      if (spinEnergyRef.current > 0.01) {
        const step = spinEnergyRef.current * Math.min(1, dt * 8.5);
        spinEnergyRef.current -= step;
        spinOffset = -spinEnergyRef.current;
      } else {
        spinEnergyRef.current = 0;
      }

      if (jumpEnergyRef.current > 0.01) {
        jumpEnergyRef.current = Math.max(0, jumpEnergyRef.current - dt * 2.2);
      } else {
        jumpEnergyRef.current = 0;
      }
      const jumpHeight = Math.sin(jumpEnergyRef.current * Math.PI) * 0.28;

      // Smooth cursor tracking
      curLookX += (lookTargetRef.current.x - curLookX) * Math.min(1, dt * 7);
      curLookY += (lookTargetRef.current.y - curLookY) * Math.min(1, dt * 7);

      // Gentle 3D breathing & floating bob
      const idleBob = Math.sin(t * 2.4) * 0.065;
      const celebrateBounce = activeMood === 'celebrate' ? Math.abs(Math.sin(t * 6.5)) * 0.14 : 0;
      const totalY = idleBob + celebrateBounce + jumpHeight;

      owlRoot.position.y = totalY;
      owlRoot.rotation.y =
        Math.sin(t * 1.1) * 0.12 + curLookX * 0.22 + drag.userRotY + spinOffset;
      owlRoot.rotation.x = curLookY * -0.08 + drag.userRotX;

      // Dynamic ground contact shadow reacts to 3D height
      const shadowScale = Math.max(0.62, 1 - totalY * 0.65);
      shadowPlane.scale.set(shadowScale, shadowScale, 1);

      // Head tilt & 3D eye tracking
      const targetHeadTiltZ =
        activeMood === 'thinking'
          ? 0.16 + Math.sin(t * 2.2) * 0.04
          : activeMood === 'wave'
          ? -0.06 + Math.sin(t * 2.5) * 0.04
          : Math.sin(t * 1.6) * 0.03;
      const targetHeadPitchX =
        activeMood === 'read'
          ? 0.16
          : activeMood === 'thinking'
          ? -0.1
          : -curLookY * 0.18;

      headGroup.rotation.z += (targetHeadTiltZ - headGroup.rotation.z) * Math.min(1, dt * 8);
      headGroup.rotation.x += (targetHeadPitchX - headGroup.rotation.x) * Math.min(1, dt * 8);
      headGroup.rotation.y = curLookX * 0.28;

      // Ear tuft subtle 3D twitch
      const earTwitch = Math.sin(t * 3.8) * 0.04;
      leftEar.rotation.z = 0.52 + earTwitch;
      rightEar.rotation.z = -0.52 - earTwitch;

      // 3D Eyeballs track cursor / look upward in thinking mood
      const eyeYaw = activeMood === 'thinking' ? 0.18 : curLookX * 0.26;
      const eyePitch =
        activeMood === 'thinking' ? -0.22 : activeMood === 'read' ? 0.18 : -curLookY * 0.22;
      leftEye.eyeball.rotation.y = eyeYaw;
      rightEye.eyeball.rotation.y = eyeYaw;
      leftEye.eyeball.rotation.x = eyePitch;
      rightEye.eyeball.rotation.x = eyePitch;

      // Natural 3D eyelid blink + happy crescent eyes in celebrate mood
      const isHappyEyes = activeMood === 'celebrate';
      leftEye.eyeball.visible = !isHappyEyes;
      rightEye.eyeball.visible = !isHappyEyes;
      leftEye.eyelid.visible = !isHappyEyes;
      rightEye.eyelid.visible = !isHappyEyes;
      leftEye.happyArc.visible = isHappyEyes;
      rightEye.happyArc.visible = isHappyEyes;

      if (!isHappyEyes) {
        if (!isBlinking && t >= nextBlinkAt) {
          isBlinking = true;
          blinkProgress = 0;
        }
        let lidAngle = -Math.PI * 0.22;
        if (isBlinking) {
          blinkProgress += dt * 7.8;
          if (blinkProgress >= 1) {
            isBlinking = false;
            nextBlinkAt = t + 2.2 + Math.random() * 3.2;
          } else {
            const closeAmt = Math.sin(blinkProgress * Math.PI);
            // Swings from -0.22*PI (open upper-lid hood) to +0.48*PI (100% closed front cover)
            lidAngle = -Math.PI * 0.22 + closeAmt * (Math.PI * 0.7);
          }
        }
        leftEye.eyelid.rotation.x = lidAngle;
        rightEye.eyelid.rotation.x = lidAngle;
      }

      // Expressive 3D eyebrows
      if (activeMood === 'thinking') {
        leftEye.brow.rotation.z = Math.PI / 2 + 0.05;
        rightEye.brow.rotation.z = Math.PI / 2 + 0.28;
        rightEye.brow.position.y = 0.275;
      } else {
        leftEye.brow.rotation.z = Math.PI / 2 + 0.15;
        rightEye.brow.rotation.z = Math.PI / 2 - 0.15;
        rightEye.brow.position.y = 0.245;
      }

      // Animated 3D talking beak when speaking TTS or celebrating!
      const beakOpen = isSpeaking
        ? Math.abs(Math.sin(t * 16)) * 0.34
        : activeMood === 'celebrate' || jumpEnergyRef.current > 0.1
        ? 0.24
        : 0.02;
      lowerBeakPivot.rotation.x = beakOpen;

      // 3D Wing animations per mood (negative rotation.x swings downward wings FORWARD +Z!)
      if (activeMood === 'celebrate' || jumpEnergyRef.current > 0.15) {
        const flap = Math.sin(t * 15) * 0.65;
        leftWingPivot.rotation.z = -1.35 - flap;
        rightWingPivot.rotation.z = 1.35 + flap;
        leftWingPivot.rotation.x = -0.22;
        rightWingPivot.rotation.x = -0.22;
      } else if (activeMood === 'wave') {
        leftWingPivot.rotation.z = -2.05 + Math.sin(t * 6.8) * 0.42;
        leftWingPivot.rotation.x = -0.25 + Math.cos(t * 6.8) * 0.16;
        rightWingPivot.rotation.z = 0.08 + Math.sin(t * 2.4) * 0.05;
        rightWingPivot.rotation.x = 0;
      } else if (activeMood === 'thinking') {
        // Left wing tucks inward (+X) & forward (+Z) thoughtfully toward chin
        leftWingPivot.rotation.z = 0.62;
        leftWingPivot.rotation.x = -0.78;
        leftWingPivot.rotation.y = -0.25;
        rightWingPivot.rotation.z = 0.08;
        rightWingPivot.rotation.x = 0;
      } else {
        // 'read' mood — both wings angle inward & forward holding the floating open book
        leftWingPivot.rotation.z = 0.36;
        leftWingPivot.rotation.x = -0.58;
        leftWingPivot.rotation.y = -0.18;
        rightWingPivot.rotation.z = -0.36;
        rightWingPivot.rotation.x = -0.58;
        rightWingPivot.rotation.y = 0.18;
      }
      if (activeMood !== 'thinking' && activeMood !== 'read') {
        leftWingPivot.rotation.y = 0;
        rightWingPivot.rotation.y = 0;
      }

      // Physics-like tassel swing on graduation cap
      tasselPivot.rotation.z =
        Math.sin(t * 3.1) * 0.16 - headGroup.rotation.z * 0.7 - drag.velY * 2.2;
      tasselPivot.rotation.x = Math.cos(t * 2.5) * 0.1;

      // Smoothly transition 3D Gold Glasses & 3D Floating Glowing Book
      const wantGlasses = activeMood === 'read' || activeMood === 'thinking' ? 1 : 0;
      glassesScale += (wantGlasses - glassesScale) * Math.min(1, dt * 10);
      glassesGroup.visible = glassesScale > 0.02;
      glassesGroup.scale.setScalar(Math.max(0.001, glassesScale));

      const wantBook = activeMood === 'read' ? 1 : 0;
      bookScale += (wantBook - bookScale) * Math.min(1, dt * 9);
      bookGroup.visible = bookScale > 0.02;
      bookGroup.scale.setScalar(Math.max(0.001, bookScale));
      bookGroup.position.y = -0.78 + Math.sin(t * 3.2) * 0.04;
      bookGlowLight.intensity = bookScale * 1.4;

      // Orbiting 3D Golden Star Crystals
      const starSpeed =
        activeMood === 'celebrate' || activeMood === 'thinking' || jumpEnergyRef.current > 0
          ? 2.4
          : 1.15;
      for (let i = 0; i < starMeshes.length; i++) {
        const angle = t * starSpeed + (i * Math.PI * 2) / 3;
        const radius = 1.24 + Math.sin(t * 2 + i) * 0.08;
        const star = starMeshes[i];
        star.position.set(
          Math.cos(angle) * radius,
          0.35 + Math.sin(angle * 1.5 + i) * 0.42,
          Math.sin(angle) * 0.65
        );
        star.rotation.y = t * 3 + i;
        star.rotation.x = t * 2 + i;
        const pulse =
          activeMood === 'celebrate' || jumpEnergyRef.current > 0
            ? 1.15
            : 0.72 + Math.sin(t * 3.5 + i * 2) * 0.22;
        star.scale.setScalar(pulse);
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener('pointermove', handleWindowPointerMove);
      shadowTex.dispose();
      envRT.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, [size]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    drag.isDown = true;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.movedDist = 0;
    drag.velY = 0;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.isDown) return;
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.movedDist += Math.hypot(dx, dy);

    const rotDeltaY = dx * 0.022;
    drag.userRotY += rotDeltaY;
    drag.velY = rotDeltaY * 0.45;
    drag.userRotX = Math.max(-0.45, Math.min(0.45, drag.userRotX + dy * 0.012));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.isDown) return;
    drag.isDown = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);

    // If it was a clean tap/click (not a 3D spin drag), fire celebratory 3D jump-spin + callback!
    if (drag.movedDist < 7) {
      spinEnergyRef.current = Math.PI * 2;
      jumpEnergyRef.current = 1.0;
      if (interactive && onTap) {
        onTap();
      }
    }
  };

  if (webglFailed) {
    return (
      <div
        onClick={() => interactive && onTap?.()}
        style={{ width: size, height: size }}
        className="rounded-full bg-gradient-to-br from-indigo-500 to-violet-700 flex items-center justify-center text-white shadow-lg select-none cursor-pointer"
      >
        <span style={{ fontSize: Math.round(size * 0.5) }}>🦉</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="button"
      tabIndex={interactive ? 0 : -1}
      aria-label="3D Mascot Dono"
      title={title}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={(e) => {
        if (interactive && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          spinEnergyRef.current = Math.PI * 2;
          jumpEnergyRef.current = 1.0;
          onTap?.();
        }
      }}
      style={{ width: size, height: size, touchAction: 'none' }}
      className={`relative shrink-0 select-none ${
        interactive ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      }`}
    />
  );
};
