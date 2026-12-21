import * as THREE from "three";
import { CONFIG, UPGRADE_POOL } from "./datos.js";
import { makeMat } from "./materiales.js";
import { marcarActivoCompartido, disposeObjeto3D, liberarInstanciaAnimada } from "./modelosLoader.js";
import {
  S, state, aragorn, arrows, enemyArrows, allyProjectiles,
  bossHazards, bossShockwaves, particles, effects, corpses, triggerShake
} from "./estado.js";
import {
  to3DX, to3DZ, WATER_Y, getTerrainHeight2D,
  stage, roomGroup, entityGroup, fxGroup, aragornMesh, waterRipples
} from "./escena.js";

    const SHARED_PICKUP_COIN_GEO = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14);
    const SHARED_PICKUP_COIN_MAT = makeMat(0xffd700, 0.25, 0.85, 0xaa7700, 0.5);
    const SHARED_PICKUP_ARROW_GEO = new THREE.BoxGeometry(0.45, 0.75, 0.32);
    const SHARED_PICKUP_ARROW_MAT = makeMat(0xa67338, 0.6, 0.2, 0x6b4b1a, 0.35);
    const SHARED_PICKUP_HEAL_GEO = new THREE.OctahedronGeometry(0.38);
    const SHARED_PICKUP_HEAL_MAT = makeMat(0x51cf66, 0.25, 0.1, 0x40c097, 0.9);

    const SHARED_PARTICLE_GEO = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const SHARED_RIPPLE_GEO = new THREE.RingGeometry(0.42, 0.62, 20);
    const SHARED_PROJ_GEO = new THREE.BoxGeometry(0.14, 0.14, 1.0);

    const SHARED_ARROW_SHAFT_GEO = new THREE.CylinderGeometry(0.022, 0.022, 1.32, 6);
    const SHARED_ARROW_TIP_GEO = new THREE.ConeGeometry(0.058, 0.24, 6);
    const SHARED_ARROW_F1_GEO = new THREE.BoxGeometry(0.014, 0.13, 0.24);
    const SHARED_ARROW_F2_GEO = new THREE.BoxGeometry(0.13, 0.014, 0.24);
    const SHARED_ARROW_MATS_NORMAL = {
      shaft: makeMat(0x7c5836, 0.6, 0.1, 0x000000, 0),
      tip: makeMat(0xf0f6fc, 0.18, 0.92, 0x9ec5fe, 0.25),
      feather: makeMat(0xe9f2fa, 0.6, 0.05, 0xffffff, 0.15)
    };
    const SHARED_ARROW_MATS_CRIT = {
      shaft: makeMat(0xffe89e, 0.6, 0.1, 0xffb703, 0.55),
      tip: makeMat(0xf0f6fc, 0.18, 0.92, 0xffe066, 0.8),
      feather: makeMat(0xfff3bf, 0.6, 0.05, 0xffd166, 0.45)
    };

    const SHARED_SW_OUTER_GEO = new THREE.RingGeometry(0.80, 1.0, 40);
    const SHARED_SW_INNER_GEO = new THREE.RingGeometry(0.64, 0.80, 40);
    const SHARED_SW_CREST_GEO = new THREE.CylinderGeometry(1.0, 1.0, 0.42, 32, 1, true);
    const SHARED_AOE_RING_GEO = new THREE.RingGeometry(0.92, 1.0, 32);
    const SHARED_AOE_FILL_GEO = new THREE.CircleGeometry(1.0, 32);

    for (const sharedG of [
      SHARED_PICKUP_COIN_GEO, SHARED_PICKUP_ARROW_GEO, SHARED_PICKUP_HEAL_GEO,
      SHARED_PARTICLE_GEO, SHARED_RIPPLE_GEO, SHARED_PROJ_GEO,
      SHARED_ARROW_SHAFT_GEO, SHARED_ARROW_TIP_GEO, SHARED_ARROW_F1_GEO, SHARED_ARROW_F2_GEO,
      SHARED_SW_OUTER_GEO, SHARED_SW_INNER_GEO, SHARED_SW_CREST_GEO,
      SHARED_AOE_RING_GEO, SHARED_AOE_FILL_GEO
    ]) {
      sharedG.userData = { sharedAsset: true };
    }
    for (const sharedM of [
      SHARED_PICKUP_COIN_MAT, SHARED_PICKUP_ARROW_MAT, SHARED_PICKUP_HEAL_MAT,
      SHARED_ARROW_MATS_NORMAL.shaft, SHARED_ARROW_MATS_NORMAL.tip, SHARED_ARROW_MATS_NORMAL.feather,
      SHARED_ARROW_MATS_CRIT.shaft, SHARED_ARROW_MATS_CRIT.tip, SHARED_ARROW_MATS_CRIT.feather
    ]) {
      marcarActivoCompartido(sharedM);
    }

    const particleMeshPool = [];
    const waterRipplePool = [];
    const projectileMeshPool = [];
    const arrowMeshPool = [];
    const bossShockwavePool = [];
    const bossAoEPool = [];

    export function acquireParticleMesh(colorVal, opacityVal = 1.0, scaleVal = 1.0) {
      let m = particleMeshPool.pop();
      if (!m) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1.0 });
        mat.userData = { sharedAsset: true };
        m = new THREE.Mesh(SHARED_PARTICLE_GEO, mat);
        m.castShadow = false;
        m.receiveShadow = false;
        m.userData.pooledKind = "particle";
      }
      m.material.color.set(colorVal);
      m.material.opacity = opacityVal;
      m.scale.setScalar(scaleVal);
      return m;
    }
    export function releaseParticleMesh(m) {
      if (!m) return;
      if (m.parent) m.parent.remove(m);
      if (particleMeshPool.length < 180) particleMeshPool.push(m);
    }

    export function acquireRippleMesh(colorHex) {
      let m = waterRipplePool.pop();
      if (!m) {
        const mat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false });
        mat.userData = { sharedAsset: true };
        m = new THREE.Mesh(SHARED_RIPPLE_GEO, mat);
        m.rotation.x = -Math.PI / 2;
        m.renderOrder = 3;
        m.castShadow = false;
        m.receiveShadow = false;
        m.userData.pooledKind = "ripple";
      }
      m.material.color.setHex(colorHex);
      m.material.opacity = 0.72;
      m.scale.set(0.6, 0.6, 1);
      return m;
    }
    export function releaseRippleMesh(m) {
      if (!m) return;
      if (m.parent) m.parent.remove(m);
      if (waterRipplePool.length < 32) waterRipplePool.push(m);
    }

    export function acquireProjectileMesh(colorHex, scaleZ = 1.2) {
      let m = projectileMeshPool.pop();
      if (!m) {
        const mat = makeMat(colorHex, 0.2, 0.2, colorHex, 1.1);
        mat.userData = { sharedAsset: true };
        m = new THREE.Mesh(SHARED_PROJ_GEO, mat);
        m.castShadow = false;
        m.receiveShadow = false;
        m.userData.pooledKind = "projectile";
      }
      m.material.color.setHex(colorHex);
      m.material.emissive.setHex(colorHex);
      m.scale.set(1, 1, scaleZ);
      return m;
    }
    export function releaseProjectileMesh(m) {
      if (!m) return;
      if (m.parent) m.parent.remove(m);
      if (projectileMeshPool.length < 48) projectileMeshPool.push(m);
    }

    export function acquireArrow3DMesh(isCrit) {
      let grp = arrowMeshPool.pop();
      const mats = isCrit ? SHARED_ARROW_MATS_CRIT : SHARED_ARROW_MATS_NORMAL;
      if (!grp) {
        grp = new THREE.Group();
        const shaft = new THREE.Mesh(SHARED_ARROW_SHAFT_GEO, mats.shaft);
        shaft.rotation.x = Math.PI / 2;
        shaft.castShadow = false;
        grp.add(shaft);
        const tip = new THREE.Mesh(SHARED_ARROW_TIP_GEO, mats.tip);
        tip.rotation.x = Math.PI / 2;
        tip.position.z = 0.74;
        tip.castShadow = false;
        grp.add(tip);
        const f1 = new THREE.Mesh(SHARED_ARROW_F1_GEO, mats.feather);
        f1.position.z = -0.54;
        f1.castShadow = false;
        grp.add(f1);
        const f2 = new THREE.Mesh(SHARED_ARROW_F2_GEO, mats.feather);
        f2.position.z = -0.54;
        f2.castShadow = false;
        grp.add(f2);
        grp.userData = { pooledKind: "arrow", shaft, tip, f1, f2 };
      } else {
        grp.userData.shaft.material = mats.shaft;
        grp.userData.tip.material = mats.tip;
        grp.userData.f1.material = mats.feather;
        grp.userData.f2.material = mats.feather;
      }
      return grp;
    }
    export function releaseArrow3DMesh(grp) {
      if (!grp) return;
      if (grp.parent) grp.parent.remove(grp);
      if (arrowMeshPool.length < 36) arrowMeshPool.push(grp);
    }

    export function acquireShockwaveEntry(colorHex, harmlessPush) {
      let sw = bossShockwavePool.pop();
      if (!sw) {
        const group = new THREE.Group();
        const outerMat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false });
        const innerMat = new THREE.MeshBasicMaterial({ color: 0xffaa33, side: THREE.DoubleSide, transparent: true, opacity: 0.62, depthWrite: false });
        const crestMat = new THREE.MeshBasicMaterial({ color: 0xff3b1f, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false });
        outerMat.userData = innerMat.userData = crestMat.userData = { sharedAsset: true };
        const outerRing = new THREE.Mesh(SHARED_SW_OUTER_GEO, outerMat);
        outerRing.rotation.x = -Math.PI / 2;
        group.add(outerRing);
        const innerRing = new THREE.Mesh(SHARED_SW_INNER_GEO, innerMat);
        innerRing.rotation.x = -Math.PI / 2;
        group.add(innerRing);
        const crest = new THREE.Mesh(SHARED_SW_CREST_GEO, crestMat);
        crest.position.y = 0.21;
        group.add(crest);
        group.userData = { pooledKind: "shockwave" };
        sw = { group, outerMat, innerMat, crestMat };
      }
      sw.outerMat.color.setHex(colorHex);
      sw.outerMat.opacity = 0.95;
      sw.innerMat.color.setHex(harmlessPush ? 0xffd166 : 0xffaa33);
      sw.innerMat.opacity = 0.62;
      sw.crestMat.color.setHex(harmlessPush ? 0xffae33 : 0xff3b1f);
      sw.crestMat.opacity = 0.55;
      return sw;
    }
    export function releaseShockwaveEntry(sw) {
      if (!sw || !sw.group) return;
      if (sw.group.parent) sw.group.parent.remove(sw.group);
      if (bossShockwavePool.length < 10) bossShockwavePool.push({ group: sw.group, outerMat: sw.outerMat, innerMat: sw.innerMat, crestMat: sw.crestMat });
    }

    export function acquireBossAoEEntry(colorHex, r3) {
      let entry = bossAoEPool.pop();
      if (!entry) {
        const group = new THREE.Group();
        const ringMat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
        const fillMat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.28, depthWrite: false });
        ringMat.userData = fillMat.userData = { sharedAsset: true };
        const ring = new THREE.Mesh(SHARED_AOE_RING_GEO, ringMat);
        ring.rotation.x = -Math.PI / 2;
        group.add(ring);
        const fill = new THREE.Mesh(SHARED_AOE_FILL_GEO, fillMat);
        fill.rotation.x = -Math.PI / 2;
        group.add(fill);
        group.userData = { pooledKind: "aoe" };
        entry = { group, ring, fill, ringMat, fillMat };
      }
      entry.ringMat.color.setHex(colorHex);
      entry.fillMat.color.setHex(colorHex);
      entry.ring.scale.set(r3, r3, 1);
      entry.fill.scale.set(r3 * 0.05, r3 * 0.05, 1);
      entry.r3 = r3;
      return entry;
    }
    export function releaseBossAoEEntry(entry) {
      if (!entry || !entry.group) return;
      if (entry.group.parent) entry.group.parent.remove(entry.group);
      if (bossAoEPool.length < 12) bossAoEPool.push({ group: entry.group, ring: entry.ring, fill: entry.fill, ringMat: entry.ringMat, fillMat: entry.fillMat });
    }

    export function limpiarEntidadesYEfectosConDispose() {
      for (const c of corpses) liberarInstanciaAnimada(c.gi);
      corpses.length = 0;
      for (let i = entityGroup.children.length - 1; i >= 0; i--) {
        const child = entityGroup.children[i];
        if (child !== aragornMesh && child !== state.companionMesh) {
          entityGroup.remove(child);
          disposeObjeto3D(child);
        }
      }
      for (const wr of waterRipples) releaseRippleMesh(wr.mesh);
      for (const sw of bossShockwaves) releaseShockwaveEntry(sw);
      for (const hz of bossHazards) releaseBossAoEEntry(hz.poolEntry || hz);
      for (const a of arrows) releaseArrow3DMesh(a.mesh);
      for (const ea of enemyArrows) releaseProjectileMesh(ea.mesh);
      for (const ap of allyProjectiles) releaseProjectileMesh(ap.mesh);
      for (const pt of particles) releaseParticleMesh(pt.mesh);

      for (let i = fxGroup.children.length - 1; i >= 0; i--) {
        const fxChild = fxGroup.children[i];
        fxGroup.remove(fxChild);
        if (!fxChild.userData?.pooledKind) disposeObjeto3D(fxChild);
      }
      waterRipples.length = 0;
      bossShockwaves.length = 0;
      bossHazards.length = 0;
      arrows.length = 0;
      enemyArrows.length = 0;
      allyProjectiles.length = 0;
      particles.length = 0;
    }


    export function createPickup3D(item) {
      let m;
      if (item.type === "coin") {
        m = new THREE.Mesh(SHARED_PICKUP_COIN_GEO, SHARED_PICKUP_COIN_MAT);
        m.rotation.z = Math.PI / 2;
      } else if (item.type === "arrows") {
        m = new THREE.Mesh(SHARED_PICKUP_ARROW_GEO, SHARED_PICKUP_ARROW_MAT);
      } else {
        m = new THREE.Mesh(SHARED_PICKUP_HEAL_GEO, SHARED_PICKUP_HEAL_MAT);
      }
      m.castShadow = false;
      m.receiveShadow = false;
      return m;
    }


    export function spawnWaterOrAirRing(x, y, worldY, colorHex = 0xdbeeff, maxScale = 2.4) {
      const m = acquireRippleMesh(colorHex);
      m.position.set(to3DX(x), worldY, to3DZ(y));
      fxGroup.add(m);
      waterRipples.push({ mesh: m, timer: 0.55, maxTimer: 0.55, maxScale });
    }


    export function createProjectileMesh(color, scaleZ = 1.2) {
      const m = acquireProjectileMesh(color, scaleZ);
      fxGroup.add(m);
      return m;
    }

    // Reutiliza flechas 3D del pool (geometrías y materiales compartidos, 0 asignaciones al disparar con el arco)
    export function createArrow3DMesh(isCrit) {
      const grp = acquireArrow3DMesh(isCrit);
      fxGroup.add(grp);
      return grp;
    }


    export function spawnParticles(x, y, count, colors) {
      const baseH = Math.hypot(x - aragorn.x, y - aragorn.y) < 40 ? aragorn.z : Math.max(WATER_Y, getTerrainHeight2D(x, y));
      const capped = Math.min(count, 10);
      for (let i = 0; i < capped; i++) {
        if (particles.length >= 110) {
          const oldest = particles.shift();
          releaseParticleMesh(oldest.mesh);
        }
        const a = Math.random() * Math.PI * 2;
        const sp = 2 + Math.random() * 6;
        const col = colors[Math.floor(Math.random() * colors.length)];
        const m = acquireParticleMesh(col, 1.0, 1.0);
        m.position.set(to3DX(x), baseH + 0.9 + Math.random() * 0.9, to3DZ(y));
        fxGroup.add(m);
        particles.push({ mesh: m, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 4, vz: Math.sin(a) * sp, baseH, fade: false, timer: 0.35 + Math.random() * 0.2 });
      }
    }

    export function addFloatingText(x, y, text, color = "#ffe89e", size = 14) {
      const baseH = Math.hypot(x - aragorn.x, y - aragorn.y) < 40 ? aragorn.z : Math.max(WATER_Y, getTerrainHeight2D(x, y));
      effects.push({ x, y, offsetY: 2.8 + baseH, text, color, size, timer: 0.85, maxTimer: 0.85 });
    }

    export function applyUpgrade(id) {
      const up = UPGRADE_POOL.find((u) => u.id === id);
      if (!up) return;
      aragorn.upgrades[id] = (aragorn.upgrades[id] || 0) + 1;
      if (id === "defense") { aragorn.maxHp += 15; aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + 15); }
      else if (id === "vitality") { aragorn.maxHp += 30; aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + 35); }
      spawnParticles(aragorn.x, aragorn.y, 16, [up.accent, "#ffffff", "#ffe066"]);
      addFloatingText(aragorn.x, aragorn.y, `¡Mejora: ${up.stat}!`, up.accent, 16);
    }

    export function openLevelUpMenu() {
      state.levelUpChoices = [...UPGRADE_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
      state.gameState = "levelup";
      aragorn.isBlocking = false;
      aragorn.isChargingBow = false;
      aragorn.isAimingBow = false;
      aragorn.bowCharge = 0;
      if (document.pointerLockElement === stage) document.exitPointerLock();
    }

    export function chooseLevelUp(idx) {
      const c = state.levelUpChoices[idx];
      if (!c) return;
      applyUpgrade(c.id);
      state.pendingLevelUps = Math.max(0, state.pendingLevelUps - 1);
      if (state.pendingLevelUps > 0) openLevelUpMenu();
      else state.gameState = "playing";
    }

    export function addPickupToRoom(room, type, x, y, amount) {
      const item = { type, x, y, amount, bobTime: Math.random() * 6, mesh: null };
      item.mesh = createPickup3D(item);
      const iy = Math.max(WATER_Y, getTerrainHeight2D(x, y));
      item.mesh.position.set(to3DX(x), iy + 0.45, to3DZ(y));
      entityGroup.add(item.mesh);
      room.pickups.push(item);
    }

    export function breakCrate(room, idx) {
      const c = room.crates[idx];
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      if (c.mesh) roomGroup.remove(c.mesh);
      spawnParticles(cx, cy, 10, ["#9c6b30", "#6e471e", "#d4a96a"]);
      room.crates.splice(idx, 1);
      const roll = Math.random();
      if (roll < 0.30) addPickupToRoom(room, "coin", cx, cy, 2 + Math.floor(Math.random() * 2));
      else if (roll < 0.50) addPickupToRoom(room, "arrows", cx, cy, 2);
      else if (roll < 0.66) addPickupToRoom(room, "heal", cx, cy, 18);
    }


    let soulsAudioCtx = null;
    export function playSoulsVictoryChord() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!soulsAudioCtx) soulsAudioCtx = new AudioCtx();
        if (soulsAudioCtx.state === "suspended") soulsAudioCtx.resume();
        const now = soulsAudioCtx.currentTime;

        // Acorde solemne y profundo estilo Dark Souls / Elden Ring al abatir a un Gran Enemigo
        const freqs = [146.83, 220.0, 293.66, 369.99, 440.0, 587.33];
        freqs.forEach((f, idx) => {
          const osc = soulsAudioCtx.createOscillator();
          const gain = soulsAudioCtx.createGain();
          osc.type = idx < 2 ? "sawtooth" : "triangle";
          osc.frequency.setValueAtTime(f, now);

          const filter = soulsAudioCtx.createBiquadFilter();
          filter.type = "lowpass";
          filter.frequency.setValueAtTime(idx < 2 ? 420 : 1450, now);
          filter.frequency.exponentialRampToValueAtTime(240, now + 3.4);

          const peak = idx < 2 ? 0.055 : 0.042;
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(peak, now + 0.08 + idx * 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.6);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(soulsAudioCtx.destination);
          osc.start(now + idx * 0.015);
          osc.stop(now + 3.7);
        });
      } catch (_) {}
    }

    export function spawnBossDeathAshAndLight(x, y) {
      const baseH = Math.max(WATER_Y, getTerrainHeight2D(x, y));
      const ashAndLightColors = [0xfff2b2, 0xffd166, 0xffffff, 0x3b3835, 0x6b645c, 0xffb347];
      // Reutiliza el pool de partículas compartidas sin crear nuevas geometrías ni materiales
      for (let i = 0; i < 36; i++) {
        if (particles.length >= 120) {
          const oldest = particles.shift();
          releaseParticleMesh(oldest.mesh);
        }
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * 1.35;
        const isLight = i % 2 === 0;
        const szScale = (isLight ? 0.14 + Math.random() * 0.10 : 0.18 + Math.random() * 0.12) / 0.18;
        const col = ashAndLightColors[i % ashAndLightColors.length];
        const m = acquireParticleMesh(col, isLight ? 0.95 : 0.82, szScale);
        m.position.set(
          to3DX(x) + Math.cos(ang) * rad,
          baseH + 0.25 + Math.random() * 2.6,
          to3DZ(y) + Math.sin(ang) * rad
        );
        fxGroup.add(m);
        const dur = 1.6 + Math.random() * 1.4;
        particles.push({
          mesh: m,
          vx: Math.cos(ang) * (0.4 + Math.random() * 1.8),
          vy: 1.1 + Math.random() * 2.3,
          vz: Math.sin(ang) * (0.4 + Math.random() * 1.8),
          baseH,
          grav: -0.55,
          fade: true,
          timer: dur,
          maxTimer: dur
        });
      }
      // Halo dorado de disipación en el suelo de la Arena
      spawnWaterOrAirRing(x, y, baseH + 0.12, 0xffe07d, 5.2);
      spawnWaterOrAirRing(x, y, baseH + 0.22, 0xffffff, 3.6);
    }

    export function spawnBossExpandingShockwave(x, y, maxRadiusPx, speedPx, damage, harmlessPush = false, colorHex = 0xff4d1a) {
      const gy = Math.max(WATER_Y + 0.04, getTerrainHeight2D(x, y));
      const sw = acquireShockwaveEntry(colorHex, harmlessPush);
      sw.group.position.set(to3DX(x), gy + 0.14, to3DZ(y));
      const startR3 = 18 * S;
      sw.group.scale.set(startR3, 1, startR3);
      fxGroup.add(sw.group);

      bossShockwaves.push({
        x,
        y,
        curRadius: 18,
        maxRadius: maxRadiusPx,
        speed: speedPx,
        damage,
        harmlessPush,
        hitPlayer: false,
        hitCompanion: false,
        group: sw.group,
        outerMat: sw.outerMat,
        innerMat: sw.innerMat,
        crestMat: sw.crestMat
      });
    }


    export function spawnBossAoE(x, y, radiusPx, delaySec, damage, colorHex = 0xff3b2f) {
      const r3 = radiusPx * S;
      const entry = acquireBossAoEEntry(colorHex, r3);
      const gy = Math.max(WATER_Y + 0.04, getTerrainHeight2D(x, y));
      entry.group.position.set(to3DX(x), gy + 0.1, to3DZ(y));
      fxGroup.add(entry.group);
      bossHazards.push({ x, y, radius: radiusPx, r3, timer: delaySec, maxTimer: delaySec, damage, colorHex, group: entry.group, fill: entry.fill, poolEntry: entry });
    }

