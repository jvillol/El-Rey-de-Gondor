import * as THREE from "three";
// Texturas procedurales 3D para dar volumen y detalle real a piedra, madera y lava
    export function makeProceduralTexture(baseHex, lineHex, accentHex, style = "stone", repX = 4, repY = 4) {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const g = c.getContext("2d");
      g.fillStyle = baseHex;
      g.fillRect(0, 0, 128, 128);

      if (style === "stone") {
        // Bloques de sillería y textura rugosa
        g.strokeStyle = lineHex;
        g.lineWidth = 3;
        for (let row = 0; row < 4; row++) {
          const y = row * 32;
          const off = (row % 2) * 32;
          g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke();
          for (let col = 0; col < 3; col++) {
            const x = (col * 64 + off) % 128;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke();
          }
        }
        g.fillStyle = accentHex;
        for (let i = 0; i < 45; i++) {
          g.fillRect((i * 37) % 124, (i * 53) % 124, 3 + (i % 4), 2 + (i % 3));
        }
      } else if (style === "wood") {
        g.strokeStyle = lineHex;
        g.lineWidth = 2;
        for (let y = 8; y < 128; y += 16) {
          g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke();
        }
        g.strokeStyle = accentHex;
        g.lineWidth = 6;
        g.strokeRect(4, 4, 120, 120);
        g.beginPath(); g.moveTo(6, 6); g.lineTo(122, 122); g.stroke();
      } else if (style === "lava") {
        // Suelo volcánico oscuro con grietas incandescentes
        g.strokeStyle = accentHex;
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(10, 0); g.lineTo(42, 46); g.lineTo(28, 92); g.lineTo(64, 128);
        g.moveTo(90, 0); g.lineTo(74, 58); g.lineTo(114, 102); g.lineTo(102, 128);
        g.stroke();
      }

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repX, repY);
      return tex;
    }

    // =========================================================================
    // GENERADORES DE TEXTURAS PROCEDURALES PBR (MAP + BUMPMAP + ROUGHNESSMAP)
    // Y GEOMETRÍAS LOW-POLY DE ICOSAEDROS DEFORMADOS (SIN ARCHIVOS EXTERNOS)
    // =========================================================================
    function makeCanvasTexPair(colorCanvas, bumpCanvas, roughCanvas, repX, repY) {
      const map = new THREE.CanvasTexture(colorCanvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const bumpMap = new THREE.CanvasTexture(bumpCanvas);
      const roughnessMap = new THREE.CanvasTexture(roughCanvas);
      for (const t of [map, bumpMap, roughnessMap]) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repX, repY);
      }
      return { map, bumpMap, roughnessMap };
    }

    export function makeGrassTextureSet(repX = 30, repY = 30) {
      const S2 = 256;
      const cCol = document.createElement("canvas"), cBump = document.createElement("canvas"), cRough = document.createElement("canvas");
      cCol.width = cBump.width = cRough.width = S2;
      cCol.height = cBump.height = cRough.height = S2;
      const gCol = cCol.getContext("2d"), gBump = cBump.getContext("2d"), gRough = cRough.getContext("2d");

      // Base neutra clara en color (se multiplica con vertexColors del terreno), gris medio en bump y rugosidad alta
      gCol.fillStyle = "#d8dec8"; gCol.fillRect(0, 0, S2, S2);
      gBump.fillStyle = "#7a7a7a"; gBump.fillRect(0, 0, S2, S2);
      gRough.fillStyle = "#d8d8d8"; gRough.fillRect(0, 0, S2, S2);

      let seed = 1337;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Manchas orgánicas de musgo húmedo y tierra seca
      for (let i = 0; i < 95; i++) {
        const x = rnd() * S2, y = rnd() * S2, r = 10 + rnd() * 24;
        const dark = i % 2 === 0;
        gCol.fillStyle = dark ? "rgba(155, 168, 132, 0.26)" : "rgba(232, 226, 188, 0.24)";
        gCol.beginPath(); gCol.arc(x, y, r, 0, Math.PI * 2); gCol.fill();
        gBump.fillStyle = dark ? "rgba(50, 50, 50, 0.25)" : "rgba(175, 175, 175, 0.22)";
        gBump.beginPath(); gBump.arc(x, y, r * 0.85, 0, Math.PI * 2); gBump.fill();
        gRough.fillStyle = dark ? "rgba(165, 165, 165, 0.35)" : "rgba(245, 245, 245, 0.35)";
        gRough.beginPath(); gRough.arc(x, y, r, 0, Math.PI * 2); gRough.fill();
      }

      // Briznas de hierba y pequeños terrones con relieve nítido
      for (let i = 0; i < 900; i++) {
        const x = rnd() * S2, y = rnd() * S2;
        const dx = (rnd() - 0.5) * 5, dy = -4 - rnd() * 7;
        gCol.strokeStyle = i % 3 === 0 ? "rgba(245, 242, 198, 0.45)" : "rgba(115, 136, 94, 0.42)";
        gCol.lineWidth = 1.3;
        gCol.beginPath(); gCol.moveTo(x, y); gCol.lineTo(x + dx, y + dy); gCol.stroke();

        gBump.strokeStyle = i % 2 === 0 ? "rgba(235, 235, 235, 0.65)" : "rgba(45, 45, 45, 0.5)";
        gBump.lineWidth = 1.5;
        gBump.beginPath(); gBump.moveTo(x, y); gBump.lineTo(x + dx, y + dy); gBump.stroke();
      }

      // Guijarros dispersos en el césped
      for (let i = 0; i < 45; i++) {
        const x = rnd() * S2, y = rnd() * S2, r = 1.6 + rnd() * 2.6;
        gCol.fillStyle = "rgba(175, 170, 158, 0.55)";
        gCol.beginPath(); gCol.arc(x, y, r, 0, Math.PI * 2); gCol.fill();
        gBump.fillStyle = "#efefef";
        gBump.beginPath(); gBump.arc(x, y, r, 0, Math.PI * 2); gBump.fill();
        gRough.fillStyle = "#9c9c9c";
        gRough.beginPath(); gRough.arc(x, y, r, 0, Math.PI * 2); gRough.fill();
      }
      return makeCanvasTexPair(cCol, cBump, cRough, repX, repY);
    }

    export function makeDirtRoadTextureSet(repX = 3, repY = 34) {
      const S2 = 256;
      const cCol = document.createElement("canvas"), cBump = document.createElement("canvas"), cRough = document.createElement("canvas");
      cCol.width = cBump.width = cRough.width = S2;
      cCol.height = cBump.height = cRough.height = S2;
      const gCol = cCol.getContext("2d"), gBump = cBump.getContext("2d"), gRough = cRough.getContext("2d");

      gCol.fillStyle = "#755a3e"; gCol.fillRect(0, 0, S2, S2);
      gBump.fillStyle = "#808080"; gBump.fillRect(0, 0, S2, S2);
      gRough.fillStyle = "#e2e2e2"; gRough.fillRect(0, 0, S2, S2);

      let seed = 4242;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Rodadas longitudinales de carros y herraduras en el camino de tierra
      for (const rx of [78, 178]) {
        const grdC = gCol.createLinearGradient(rx - 26, 0, rx + 26, 0);
        grdC.addColorStop(0, "rgba(62, 44, 28, 0)");
        grdC.addColorStop(0.5, "rgba(52, 36, 22, 0.42)");
        grdC.addColorStop(1, "rgba(62, 44, 28, 0)");
        gCol.fillStyle = grdC; gCol.fillRect(rx - 26, 0, 52, S2);

        const grdB = gBump.createLinearGradient(rx - 24, 0, rx + 24, 0);
        grdB.addColorStop(0, "rgba(128,128,128,0)");
        grdB.addColorStop(0.5, "rgba(32,32,32,0.75)");
        grdB.addColorStop(1, "rgba(128,128,128,0)");
        gBump.fillStyle = grdB; gBump.fillRect(rx - 24, 0, 48, S2);

        // Tierra compactada ligeramente más pulida en el surco
        gRough.fillStyle = "rgba(150, 150, 150, 0.45)";
        gRough.fillRect(rx - 14, 0, 28, S2);
      }

      // Grano de tierra, gravilla y piedrecitas incrustadas
      for (let i = 0; i < 620; i++) {
        const x = rnd() * S2, y = rnd() * S2;
        const w = 2 + rnd() * 5, h = 2 + rnd() * 4;
        const light = i % 3 === 0;
        gCol.fillStyle = light ? "rgba(164, 134, 98, 0.36)" : "rgba(68, 49, 32, 0.36)";
        gCol.fillRect(x, y, w, h);
        gBump.fillStyle = light ? "rgba(215, 215, 215, 0.55)" : "rgba(48, 48, 48, 0.5)";
        gBump.fillRect(x, y, w, h);
      }
      for (let i = 0; i < 95; i++) {
        const x = 18 + rnd() * (S2 - 36), y = rnd() * S2, r = 2 + rnd() * 4.2;
        gCol.fillStyle = i % 2 === 0 ? "#8f8373" : "#61564a";
        gCol.beginPath(); gCol.ellipse(x, y, r, r * 0.75, rnd() * 3, 0, Math.PI * 2); gCol.fill();
        gBump.fillStyle = "#f2f2f2";
        gBump.beginPath(); gBump.ellipse(x, y, r, r * 0.75, 0, 0, Math.PI * 2); gBump.fill();
        gRough.fillStyle = "#989898";
        gRough.beginPath(); gRough.ellipse(x, y, r, r * 0.75, 0, 0, Math.PI * 2); gRough.fill();
      }

      // Mapa alfa con bordes difuminados para integrar el sendero suavemente sobre la hierba
      const cAlpha = document.createElement("canvas");
      cAlpha.width = 128; cAlpha.height = 32;
      const gA = cAlpha.getContext("2d");
      const aGrd = gA.createLinearGradient(0, 0, 128, 0);
      aGrd.addColorStop(0.0, "#000000");
      aGrd.addColorStop(0.18, "#d8d8d8");
      aGrd.addColorStop(0.5, "#ffffff");
      aGrd.addColorStop(0.82, "#d8d8d8");
      aGrd.addColorStop(1.0, "#000000");
      gA.fillStyle = aGrd;
      gA.fillRect(0, 0, 128, 32);
      const alphaMap = new THREE.CanvasTexture(cAlpha);

      const set = makeCanvasTexPair(cCol, cBump, cRough, repX, repY);
      set.alphaMap = alphaMap;
      return set;
    }

    export function makeRuinStoneTextureSet(baseHex = "#78756e", mortarHex = "#2b2926", mossHex = "#4c5e32", repX = 4, repY = 2, addMoss = true) {
      const S2 = 256;
      const cCol = document.createElement("canvas"), cBump = document.createElement("canvas"), cRough = document.createElement("canvas");
      cCol.width = cBump.width = cRough.width = S2;
      cCol.height = cBump.height = cRough.height = S2;
      const gCol = cCol.getContext("2d"), gBump = cBump.getContext("2d"), gRough = cRough.getContext("2d");

      gCol.fillStyle = baseHex; gCol.fillRect(0, 0, S2, S2);
      gBump.fillStyle = "#b8b8b8"; gBump.fillRect(0, 0, S2, S2);
      gRough.fillStyle = "#b2b2b2"; gRough.fillRect(0, 0, S2, S2);

      let seed = 8191;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Hiladas de sillares antiguos de Gondor con variación de tono por bloque y biselado en bumpMap
      const rows = 4, rowH = S2 / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const off = (r % 2) * 44;
        const cols = 3;
        const colW = S2 / cols;
        for (let c = -1; c <= cols; c++) {
          const bx = c * colW + off;
          const shade = (rnd() - 0.5) * 34;
          gCol.fillStyle = shade > 0 ? `rgba(255,248,232,${(shade / 160).toFixed(2)})` : `rgba(25,22,20,${(-shade / 135).toFixed(2)})`;
          gCol.fillRect(bx + 3, y + 3, colW - 6, rowH - 6);
          // Relieve elevado en el interior del sillar
          gBump.fillStyle = "#d4d4d4";
          gBump.fillRect(bx + 5, y + 5, colW - 10, rowH - 10);
          gRough.fillStyle = shade > 0 ? "#9e9e9e" : "#c4c4c4";
          gRough.fillRect(bx + 4, y + 4, colW - 8, rowH - 8);
        }
      }

      // Porosidad, picaduras y grietas en la piedra
      for (let i = 0; i < 480; i++) {
        const x = rnd() * S2, y = rnd() * S2, w = 2 + rnd() * 6, h = 1.5 + rnd() * 4;
        const dark = i % 2 === 0;
        gCol.fillStyle = dark ? "rgba(28, 26, 24, 0.24)" : "rgba(235, 228, 212, 0.18)";
        gCol.fillRect(x, y, w, h);
        gBump.fillStyle = dark ? "rgba(55, 55, 55, 0.55)" : "rgba(242, 242, 242, 0.45)";
        gBump.fillRect(x, y, w, h);
      }

      // Juntas profundas de mortero y grietas talladas
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const off = (r % 2) * 44;
        const colW = S2 / 3;
        for (const [ctx2, col, lw] of [[gCol, mortarHex, 5], [gBump, "#181818", 6], [gRough, "#f5f5f5", 6]]) {
          ctx2.strokeStyle = col;
          ctx2.lineWidth = lw;
          ctx2.beginPath(); ctx2.moveTo(0, y); ctx2.lineTo(S2, y); ctx2.stroke();
          for (let c = 0; c < 4; c++) {
            const jx = (c * colW + off) % S2;
            ctx2.beginPath(); ctx2.moveTo(jx, y); ctx2.lineTo(jx, y + rowH); ctx2.stroke();
          }
        }
      }
      // Grietas irregulares de ruina antigua
      for (let k = 0; k < 10; k++) {
        let cx = rnd() * S2, cy = rnd() * S2;
        for (const [ctx2, col, lw] of [[gCol, mortarHex, 2], [gBump, "#202020", 2.5]]) {
          ctx2.strokeStyle = col; ctx2.lineWidth = lw;
          ctx2.beginPath(); ctx2.moveTo(cx, cy);
          ctx2.lineTo(cx + 10, cy + 16); ctx2.lineTo(cx + 4, cy + 32);
          ctx2.stroke();
        }
      }

      // Musgo en las juntas de las ruinas de superficie
      if (addMoss) {
        for (let i = 0; i < 42; i++) {
          const mx = rnd() * S2, my = Math.floor(rnd() * rows) * rowH + (rnd() - 0.5) * 8;
          const mr = 5 + rnd() * 12;
          gCol.fillStyle = mossHex;
          gCol.globalAlpha = 0.45;
          gCol.beginPath(); gCol.arc(mx, my, mr, 0, Math.PI * 2); gCol.fill();
          gCol.globalAlpha = 1.0;
          gRough.fillStyle = "#f0f0f0";
          gRough.beginPath(); gRough.arc(mx, my, mr, 0, Math.PI * 2); gRough.fill();
        }
      }
      return makeCanvasTexPair(cCol, cBump, cRough, repX, repY);
    }

    // Geometría low-poly artística basada en Icosaedro deformado con vértices soldados (sin grietas)
    export function createDeformedIcosahedronGeo(radius = 1, detail = 1, deform = 0.25, seed = 1, flattenBottom = false) {
      const geo = new THREE.IcosahedronGeometry(radius, detail);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        // Cuantizamos coordenadas para que todos los triángulos que comparten vértice reciban idéntica deformación
        const qx = Math.round(vx * 1000), qy = Math.round(vy * 1000), qz = Math.round(vz * 1000);
        const h1 = Math.sin(qx * 0.0129898 + qy * 0.078233 + qz * 0.037719 + seed * 19.19) * 43758.5453;
        const n1 = h1 - Math.floor(h1);
        const h2 = Math.sin(qx * 0.0531 + qz * 0.0293 - qy * 0.0417 + seed * 7.73) * 19341.123;
        const n2 = h2 - Math.floor(h2);
        const factor = 1 + (n1 - 0.5) * 2 * deform;
        let nx = vx * factor + (n2 - 0.5) * radius * deform * 0.35;
        let ny = vy * (1 + (n2 - 0.5) * 1.5 * deform);
        let nz = vz * factor - (n1 - 0.5) * radius * deform * 0.35;
        if (flattenBottom && ny < -radius * 0.42) {
          ny = -radius * 0.42 + (ny + radius * 0.42) * 0.25;
        }
        pos.setXYZ(i, nx, ny, nz);
      }
      geo.computeVertexNormals();
      return geo;
    }

    export function addLowPolyIco(parent, radius, x, y, z, mat, seed = 1, detail = 1, deform = 0.25, sx = 1, sy = 1, sz = 1, flattenBottom = false) {
      const mesh = new THREE.Mesh(createDeformedIcosahedronGeo(radius, detail, deform, seed, flattenBottom), mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    export const woodCrateTex = makeProceduralTexture("#6e4926", "#3d2612", "#8f6237", "wood", 1, 1);

    // Texturas procedurales exclusivas para Bioma 2 (Ruinas: piedra grisácea + tierra oscura) y Bioma 3 (Moria: grandes losas oscuras enanas)
    export function makeRuinsGroundTextureSet(repX = 28, repY = 28) {
      const S2 = 256;
      const cCol = document.createElement("canvas"), cBump = document.createElement("canvas"), cRough = document.createElement("canvas");
      cCol.width = cBump.width = cRough.width = S2;
      cCol.height = cBump.height = cRough.height = S2;
      const gCol = cCol.getContext("2d"), gBump = cBump.getContext("2d"), gRough = cRough.getContext("2d");

      gCol.fillStyle = "#c4cad2"; gCol.fillRect(0, 0, S2, S2);
      gBump.fillStyle = "#848484"; gBump.fillRect(0, 0, S2, S2);
      gRough.fillStyle = "#d4d4d4"; gRough.fillRect(0, 0, S2, S2);

      let seed = 6151;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Adoquines antiguos quebrados mezclados con parches de tierra oscura cenicienta
      for (let y = 0; y < S2; y += 32) {
        const off = ((y / 32) % 2) * 24;
        for (let x = -32; x < S2; x += 48) {
          if (rnd() < 0.25) continue; // Huecos donde asoma tierra oscura
          const bx = x + off, bw = 42, bh = 26;
          gCol.fillStyle = rnd() > 0.5 ? "rgba(235, 240, 248, 0.35)" : "rgba(110, 118, 130, 0.35)";
          gCol.fillRect(bx, y + 3, bw, bh);
          gBump.fillStyle = "#c8c8c8";
          gBump.fillRect(bx + 2, y + 5, bw - 4, bh - 4);
          gRough.fillStyle = "#a8a8a8";
          gRough.fillRect(bx + 2, y + 5, bw - 4, bh - 4);
        }
      }
      for (let i = 0; i < 140; i++) {
        const x = rnd() * S2, y = rnd() * S2, r = 6 + rnd() * 18;
        gCol.fillStyle = "rgba(62, 66, 74, 0.36)";
        gCol.beginPath(); gCol.arc(x, y, r, 0, Math.PI * 2); gCol.fill();
        gBump.fillStyle = "rgba(42, 42, 42, 0.45)";
        gBump.beginPath(); gBump.arc(x, y, r * 0.8, 0, Math.PI * 2); gBump.fill();
        gRough.fillStyle = "#eeeeee";
        gRough.beginPath(); gRough.arc(x, y, r, 0, Math.PI * 2); gRough.fill();
      }
      for (let i = 0; i < 380; i++) {
        const x = rnd() * S2, y = rnd() * S2;
        gCol.fillStyle = i % 2 === 0 ? "rgba(40,44,52,0.4)" : "rgba(210,218,228,0.3)";
        gCol.fillRect(x, y, 2 + rnd() * 4, 2 + rnd() * 3);
        gBump.fillStyle = i % 2 === 0 ? "#2e2e2e" : "#e8e8e8";
        gBump.fillRect(x, y, 2.5, 2.5);
      }
      return makeCanvasTexPair(cCol, cBump, cRough, repX, repY);
    }

    export function makeMoriaSlabTextureSet(repX = 28, repY = 28) {
      const S2 = 256;
      const cCol = document.createElement("canvas"), cBump = document.createElement("canvas"), cRough = document.createElement("canvas");
      cCol.width = cBump.width = cRough.width = S2;
      cCol.height = cBump.height = cRough.height = S2;
      const gCol = cCol.getContext("2d"), gBump = cBump.getContext("2d"), gRough = cRough.getContext("2d");

      gCol.fillStyle = "#b8bec9"; gCol.fillRect(0, 0, S2, S2);
      gBump.fillStyle = "#c2c2c2"; gBump.fillRect(0, 0, S2, S2);
      gRough.fillStyle = "#969696"; gRough.fillRect(0, 0, S2, S2);

      let seed = 9091;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Grandes losas geométricas enanas de Khazad-dûm con biseles angulares tallados
      const step = 64;
      for (let gy = 0; gy < S2; gy += step) {
        for (let gx = 0; gx < S2; gx += step) {
          const v = (rnd() - 0.5) * 28;
          gCol.fillStyle = v >= 0 ? `rgba(235,240,255,${(v / 130).toFixed(2)})` : `rgba(18,20,28,${(-v / 110).toFixed(2)})`;
          gCol.fillRect(gx + 3, gy + 3, step - 6, step - 6);

          // Junta profunda entre losas
          gCol.strokeStyle = "rgba(18, 20, 26, 0.85)"; gCol.lineWidth = 4;
          gCol.strokeRect(gx + 1, gy + 1, step - 2, step - 2);
          gBump.strokeStyle = "#141414"; gBump.lineWidth = 5;
          gBump.strokeRect(gx + 1, gy + 1, step - 2, step - 2);
          gRough.strokeStyle = "#f0f0f0"; gRough.lineWidth = 5;
          gRough.strokeRect(gx + 1, gy + 1, step - 2, step - 2);

          // Grabado geométrico enano interior
          gCol.strokeStyle = "rgba(45, 50, 62, 0.5)"; gCol.lineWidth = 1.5;
          gCol.strokeRect(gx + 10, gy + 10, step - 20, step - 20);
          gBump.strokeStyle = "#525252"; gBump.lineWidth = 2;
          gBump.strokeRect(gx + 10, gy + 10, step - 20, step - 20);
        }
      }
      for (let i = 0; i < 320; i++) {
        const x = rnd() * S2, y = rnd() * S2;
        gBump.fillStyle = i % 2 === 0 ? "rgba(250,250,250,0.35)" : "rgba(45,45,45,0.35)";
        gBump.fillRect(x, y, 2 + rnd() * 4, 2);
      }
      return makeCanvasTexPair(cCol, cBump, cRough, repX, repY);
    }

    export function makeWhiteMarbleTextureSet(repX = 28, repY = 28) {
      const S2 = 256;
      const cCol = document.createElement("canvas"), cBump = document.createElement("canvas"), cRough = document.createElement("canvas");
      cCol.width = cBump.width = cRough.width = S2;
      cCol.height = cBump.height = cRough.height = S2;
      const gCol = cCol.getContext("2d"), gBump = cBump.getContext("2d"), gRough = cRough.getContext("2d");

      gCol.fillStyle = "#ece8df"; gCol.fillRect(0, 0, S2, S2);
      gBump.fillStyle = "#cfcfcf"; gBump.fillRect(0, 0, S2, S2);
      gRough.fillStyle = "#8a8a8a"; gRough.fillRect(0, 0, S2, S2);

      let seed = 3347;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Vetas suaves de mármol blanco de Minas Tirith y losas nobles de Gondor
      for (let v = 0; v < 24; v++) {
        let vx = rnd() * S2, vy = rnd() * S2;
        gCol.strokeStyle = v % 2 === 0 ? "rgba(165, 160, 152, 0.25)" : "rgba(255, 255, 255, 0.45)";
        gCol.lineWidth = 1.4 + rnd() * 1.6;
        gCol.beginPath(); gCol.moveTo(vx, vy);
        for (let s = 0; s < 4; s++) {
          vx += 16 + rnd() * 22;
          vy += (rnd() - 0.5) * 26;
          gCol.lineTo(vx, vy);
        }
        gCol.stroke();
      }
      const step = 64;
      for (let gy = 0; gy < S2; gy += step) {
        const off = ((gy / step) % 2) * 32;
        gCol.strokeStyle = "rgba(110, 106, 98, 0.65)"; gCol.lineWidth = 2.5;
        gBump.strokeStyle = "#323232"; gBump.lineWidth = 3.5;
        gRough.strokeStyle = "#dcdcdc"; gRough.lineWidth = 3.5;
        for (const ctx2 of [gCol, gBump, gRough]) {
          ctx2.beginPath(); ctx2.moveTo(0, gy); ctx2.lineTo(S2, gy); ctx2.stroke();
          for (let gx = 0; gx < S2; gx += step) {
            const jx = (gx + off) % S2;
            ctx2.beginPath(); ctx2.moveTo(jx, gy); ctx2.lineTo(jx, gy + step); ctx2.stroke();
          }
        }
      }
      return makeCanvasTexPair(cCol, cBump, cRough, repX, repY);
    }

    export function makeDarkMudTextureSet(repX = 30, repY = 30) {
      const S2 = 256;
      const cCol = document.createElement("canvas"), cBump = document.createElement("canvas"), cRough = document.createElement("canvas");
      cCol.width = cBump.width = cRough.width = S2;
      cCol.height = cBump.height = cRough.height = S2;
      const gCol = cCol.getContext("2d"), gBump = cBump.getContext("2d"), gRough = cRough.getContext("2d");

      gCol.fillStyle = "#5c4a3c"; gCol.fillRect(0, 0, S2, S2);
      gBump.fillStyle = "#787878"; gBump.fillRect(0, 0, S2, S2);
      gRough.fillStyle = "#a8a8a8"; gRough.fillRect(0, 0, S2, S2);

      let seed = 7723;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Barro oscuro industrial de Isengard con charcos húmedos y surcos de maquinaria
      for (let i = 0; i < 120; i++) {
        const x = rnd() * S2, y = rnd() * S2, r = 8 + rnd() * 22;
        const puddle = i % 3 === 0;
        gCol.fillStyle = puddle ? "rgba(28, 22, 18, 0.48)" : "rgba(112, 88, 68, 0.30)";
        gCol.beginPath(); gCol.ellipse(x, y, r, r * 0.65, rnd() * 3, 0, Math.PI * 2); gCol.fill();
        gBump.fillStyle = puddle ? "rgba(35, 35, 35, 0.55)" : "rgba(195, 195, 195, 0.35)";
        gBump.beginPath(); gBump.ellipse(x, y, r * 0.9, r * 0.6, 0, 0, Math.PI * 2); gBump.fill();
        gRough.fillStyle = puddle ? "#484848" : "#dcdcdc";
        gRough.beginPath(); gRough.ellipse(x, y, r * 0.85, r * 0.55, 0, 0, Math.PI * 2); gRough.fill();
      }
      return makeCanvasTexPair(cCol, cBump, cRough, repX, repY);
    }
    export function makeMat(hex, roughness = 0.72, metalness = 0.12, emissive = 0x000000, emissiveIntensity = 0) {
      return new THREE.MeshStandardMaterial({
        color: hex,
        roughness,
        metalness,
        emissive,
        emissiveIntensity
      });
    }

    export function addBox(parent, w, h, d, x, y, z, mat) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    export function addCyl(parent, rt, rb, h, x, y, z, mat, segs = 10) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    export function addSphere(parent, r, x, y, z, mat, segs = 10) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, segs, segs), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    }

    // =========================================================================
    // FÁBRICA DE MATERIALES PBR DE ALTA DEFINICIÓN CON RELIEVE (BUMP MAPS)
    // =========================================================================
    export function makeChainmailMaterial() {
      // Cota de malla real con cientos de anillas de acero entrelazadas (como las mangas de Aragorn en la foto)
      const c = document.createElement("canvas");
      c.width = 256; c.height = 256;
      const g = c.getContext("2d");
      g.fillStyle = "#171a1f";
      g.fillRect(0, 0, 256, 256);
      const stepX = 16, stepY = 12;
      for (let row = -1; row <= 22; row++) {
        const offX = (row % 2) * (stepX / 2);
        for (let col = -1; col <= 17; col++) {
          const cx = col * stepX + offX;
          const cy = row * stepY;
          g.strokeStyle = "#48515c";
          g.lineWidth = 3.8;
          g.beginPath(); g.arc(cx, cy, 6.2, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = "#bcc7d4";
          g.lineWidth = 1.6;
          g.beginPath(); g.arc(cx - 0.8, cy - 0.8, 6.0, -0.8, 2.2); g.stroke();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const bumpTex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3.5, 3.5);
      bumpTex.repeat.set(3.5, 3.5);
      return new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bumpTex,
        bumpScale: 0.055,
        roughness: 0.3,
        metalness: 0.84
      });
    }

    export function makeLeatherMaterial(baseHex, seamHex, grainHex, repX = 2, repY = 2, stitched = true) {
      // Cuero desgastado con grano orgánico, costuras verticales y relieve 3D
      const c = document.createElement("canvas");
      c.width = 256; c.height = 256;
      const g = c.getContext("2d");
      g.fillStyle = baseHex;
      g.fillRect(0, 0, 256, 256);
      // Grano y desgaste del cuero
      for (let i = 0; i < 420; i++) {
        g.fillStyle = i % 2 === 0 ? grainHex : seamHex;
        g.globalAlpha = 0.16;
        g.fillRect((i * 73) % 254, (i * 137) % 254, 2 + (i % 6), 2 + (i % 4));
      }
      g.globalAlpha = 1.0;
      if (stitched) {
        g.strokeStyle = seamHex;
        g.lineWidth = 3;
        for (const sx of [64, 128, 192]) {
          g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, 256); g.stroke();
          g.fillStyle = grainHex;
          for (let sy = 6; sy < 256; sy += 14) {
            g.fillRect(sx - 5, sy, 3, 6);
            g.fillRect(sx + 2, sy, 3, 6);
          }
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const bumpTex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repX, repY);
      bumpTex.repeat.set(repX, repY);
      return new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bumpTex,
        bumpScale: 0.038,
        roughness: 0.72,
        metalness: 0.12
      });
    }

    export function makeFabricMaterial(baseHex, darkHex, lightHex, repX = 3, repY = 3) {
      // Tejido de lana / capa de montaraz con trama textil y pliegues suaves
      const c = document.createElement("canvas");
      c.width = 256; c.height = 256;
      const g = c.getContext("2d");
      g.fillStyle = baseHex;
      g.fillRect(0, 0, 256, 256);
      g.globalAlpha = 0.2;
      for (let y = 0; y < 256; y += 4) {
        g.fillStyle = (y / 4) % 2 === 0 ? darkHex : lightHex;
        g.fillRect(0, y, 256, 2);
      }
      for (let x = 0; x < 256; x += 6) {
        g.fillStyle = (x / 6) % 2 === 0 ? darkHex : lightHex;
        g.fillRect(x, 0, 2, 256);
      }
      // Sombreado de pliegues verticales
      for (let k = 0; k < 4; k++) {
        const grd = g.createLinearGradient(k * 64, 0, (k + 1) * 64, 0);
        grd.addColorStop(0, "rgba(0,0,0,0.22)");
        grd.addColorStop(0.5, "rgba(255,255,255,0.08)");
        grd.addColorStop(1, "rgba(0,0,0,0.22)");
        g.globalAlpha = 1;
        g.fillStyle = grd;
        g.fillRect(k * 64, 0, 64, 256);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const bumpTex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repX, repY);
      bumpTex.repeat.set(repX, repY);
      return new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bumpTex,
        bumpScale: 0.03,
        roughness: 0.9,
        metalness: 0.03,
        side: THREE.DoubleSide
      });
    }

    export function makeHairMaterial(baseHex, darkHex, highlightHex) {
      // Textura de mechones de cabello / barba con hebras finas y relieve
      const c = document.createElement("canvas");
      c.width = 128; c.height = 256;
      const g = c.getContext("2d");
      g.fillStyle = baseHex;
      g.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 180; i++) {
        const x = (i * 19) % 128;
        g.strokeStyle = i % 3 === 0 ? highlightHex : darkHex;
        g.globalAlpha = i % 3 === 0 ? 0.32 : 0.45;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + 6, 85, x - 6, 170, x + 2, 256);
        g.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const bumpTex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bumpTex,
        bumpScale: 0.035,
        roughness: 0.82,
        metalness: 0.06
      });
    }

    export function makeForgedBladeMaterial() {
      // Acero forjado de Andúril con acanaladura central, marcas de batalla y runas élficas sutiles
      const c = document.createElement("canvas");
      c.width = 128; c.height = 512;
      const g = c.getContext("2d");
      const grd = g.createLinearGradient(0, 0, 128, 0);
      grd.addColorStop(0, "#eef5fc");
      grd.addColorStop(0.28, "#b8c7d6");
      grd.addColorStop(0.45, "#4a5664"); // Acanaladura central (fuller)
      grd.addColorStop(0.55, "#4a5664");
      grd.addColorStop(0.72, "#b8c7d6");
      grd.addColorStop(1, "#eef5fc");
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 512);
      // Marcas de forja y desgaste de batalla (como en la foto de Aragorn)
      g.strokeStyle = "rgba(30, 38, 46, 0.45)";
      g.lineWidth = 1.5;
      for (let i = 0; i < 55; i++) {
        const y = (i * 47) % 490;
        const x = 18 + ((i * 29) % 90);
        g.beginPath(); g.moveTo(x - 10, y); g.lineTo(x + 12, y + 6); g.stroke();
      }
      // Runas élficas grabadas en la acanaladura
      g.strokeStyle = "rgba(215, 238, 255, 0.85)";
      g.lineWidth = 1.8;
      for (let ry = 70; ry < 410; ry += 26) {
        g.beginPath();
        g.moveTo(59, ry); g.lineTo(69, ry + 8); g.lineTo(61, ry + 16);
        g.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const bumpTex = new THREE.CanvasTexture(c);
      return new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: bumpTex,
        bumpScale: 0.025,
        roughness: 0.16,
        metalness: 0.96,
        emissive: 0x3b6a9c,
        emissiveIntensity: 0.14
      });
    }

    export const chainmailMat = makeChainmailMaterial();
    export const andurilBladeMat = makeForgedBladeMaterial();
    export const aragornVestMat = makeLeatherMaterial("#1a1c20", "#0b0c0f", "#2e3238", 2, 2, true);
    export const aragornBracerMat = makeLeatherMaterial("#25211f", "#12100f", "#3d3632", 1, 2, true);
    export const aragornCloakMat = makeFabricMaterial("#182b20", "#0d1812", "#264030", 3, 3);
    export const aragornCoatMat = makeFabricMaterial("#232120", "#141312", "#33302e", 2, 2);
    export const aragornHairMat = makeHairMaterial("#1d1511", "#0d0907", "#382a22");
    export const horseCoatMat = makeHairMaterial("#543522", "#362013", "#6e4830");

    export const balrogLavaTex = makeProceduralTexture("#1a110e", "#ff4d00", "#ff9e2c", "lava", 2, 2);
    export const balrogBodyMat = new THREE.MeshStandardMaterial({
     map: balrogLavaTex,
     bumpMap: balrogLavaTex,
     bumpScale: 0.06,
     roughness: 0.72,
     metalness: 0.15,
     emissive: 0xff4500,
     emissiveMap: balrogLavaTex,
     emissiveIntensity: 0.65
});