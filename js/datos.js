// =========================================================================
    // AJUSTES RÁPIDOS DE TODOS LOS MODELOS 3D (.FBX DE MIXAMO Y .GLB) EN modelos/
    // Edita estos valores si algún personaje o arma sale grande, pequeño o girado:
    //   - escala:    Base 0.01 para personajes .fbx de Mixamo (1.0 para .glb estáticos)
    //   - alturaY:   0.0 = apoyado en el suelo (sube a 0.2 si se hunde, o -0.2 si flota)
    //   - rotacion:  en GRADOS { x, y, z } (ej: y: 180 si mira al revés)
    // =========================================================================
    export const AJUSTES_MODELOS = {
      // --- 1. JUGADOR (ARAGORN + 3 ANIMACIONES MIXAMO) ---
      aragorn: {
        ruta: "modelos/Aragorn_correr.fbx",
        rutaAnimEspada: "modelos/Aragorn_Espada.fbx",
        rutaAnimArco: "modelos/Aragorn_arco.fbx",
        tipo: "fbx",
        escala: 0.01,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espada_aragorn",
        armaIzquierda: "arco"
      },

      // --- 2. ENEMIGOS Y BOSSES POR NIVEL ---
      // Nivel 1 (Minas de Moria): Orco_Moria.fbx + Boss Ballrog.fbx
      orco_moria: {
        ruta: "modelos/Orco_Moria.fbx",
        rutaMallaRespaldo: "modelos/Orco.fbx", // Por si el clip FBX fue exportado de Mixamo sin malla ("Without Skin")
        tipo: "fbx",
        escala: 0.01,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espada_orco"
      },
      ballrog: {
        ruta: "modelos/Ballrog.fbx",
        tipo: "fbx",
        escala: 0.0275,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 }
      },

      // Nivel 2 (Isengard): Uruk.fbx, Uruk_Hai.fbx + Boss Lurtz.fbx
      uruk: {
        ruta: "modelos/Uruk.fbx",
        tipo: "fbx",
        escala: 0.0106,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espada_uruk"
      },
      uruk_hai: {
        ruta: "modelos/Uruk_Hai.fbx",
        tipo: "fbx",
        escala: 0.0112,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espada_uruk"
      },
      lurtz: {
        ruta: "modelos/Lurtz_Capitan.fbx",     // Carga Lurtz_Capitan.fbx (o modelos/Lurtz.fbx como ruta alternativa automática)
        rutaAlternativa: "modelos/Lurtz.fbx",
        tipo: "fbx",
        escala: 0.0128,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espada_uruk",
        armaIzquierda: "arco"
      },

      // Nivel 3 (Minas Tirith): Troll.fbx + Boss Espectro.fbx
      troll: {
        ruta: "modelos/Troll.fbx",
        tipo: "fbx",
        escala: 0.0165,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 }
      },
      espectro: {
        ruta: "modelos/Espectro.fbx",
        tipo: "fbx",
        escala: 0.0122,
        alturaY: 0.16,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espectro_espada"
      },

      // Nivel 4 (Abismo de Helm): Olifante.glb (estático) — escala moderada para no amontonarse en pasillos
      olifante: {
        ruta: "modelos/Olifante.glb",
        tipo: "glb",
        alturaBase: 4.5,
        escala: 1.0,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 }
      },
      rey_brujo: {
        ruta: "modelos/Rey_Brujo.fbx",
        tipo: "fbx",
        escala: 0.0132,
        alturaY: 0.14,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espectro_espada"
      },

      // Nivel 5 (Mordor): Orco.fbx, Capitan_Orco.fbx + Boss Sauron.fbx
      orco: {
        ruta: "modelos/Orco.fbx",
        tipo: "fbx",
        escala: 0.0102,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espada_orco"
      },
      capitan_orco: {
        ruta: "modelos/Capitan_Orco.fbx",
        tipo: "fbx",
        escala: 0.0115,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espada_orco"
      },
      sauron: {
        ruta: "modelos/Sauron.fbx",
        tipo: "fbx",
        escala: 0.0158,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "sauron_maza"
      },

      // --- 3. COMPAÑEROS COMPRABLES EN TIENDA (1 POR NIVEL) ---
      gandalf: {
        ruta: "modelos/Gandalf.fbx",
        rutaMallaRespaldo: "modelos/Aragorn_Espada.fbx",
        tipo: "fbx",
        escala: 0.0104,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "gandalf_vara"
      },
      gimli: {
        ruta: "modelos/Gimli.fbx",
        rutaMallaRespaldo: "modelos/Aragorn_Espada.fbx",
        tipo: "fbx",
        escala: 0.0084,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "gimli_hacha"
      },
      legolas: {
        ruta: "modelos/Legolas.fbx",
        rutaMallaRespaldo: "modelos/Aragorn_Espada.fbx",
        tipo: "fbx",
        escala: 0.0102,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaIzquierda: "arco"
      },
      faramir: {
        ruta: "modelos/Faramir.fbx",
        rutaMallaRespaldo: "modelos/Aragorn_Espada.fbx",
        tipo: "fbx",
        escala: 0.0102,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 },
        armaDerecha: "espada_faramir"
      },

      // --- 4. ARMAS ACOPLADAS A LOS HUESOS DE LAS MANOS (RightHand / LeftHand) ---
      espada_aragorn: {
        ruta: "modelos/Espada_Aragorn.glb",
        tipo: "glb",
        esArma: true,
        largoBase: 1.42,
        fracAgarre: 0.16,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0, y: 0.04, z: 0.02 },
        rotacion: { x: 0, y: 0, z: 0 }
      },
      arco: {
        ruta: "modelos/Arco.glb",
        tipo: "glb",
        esArma: true,
        esArco: true,
        largoBase: 1.36,
        fracAgarre: 0.50,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0.0, y: 0.05, z: 0.03 },
        rotacion: { x: 0, y: 0, z: 90 }
      },
      espada_orco: {
        ruta: "modelos/Espada_Orco.glb",
        tipo: "glb",
        esArma: true,
        largoBase: 1.24,
        fracAgarre: 0.17,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0.02, y: 0.06, z: 0.03 },
        rotacion: { x: 85, y: 0, z: -12 }
      },
      espada_uruk: {
        ruta: "modelos/Espada_Uruk.glb",
        tipo: "glb",
        esArma: true,
        largoBase: 1.32,
        fracAgarre: 0.17,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0.02, y: 0.06, z: 0.03 },
        rotacion: { x: 85, y: 0, z: -12 }
      },
      // Escudo paralelo al antebrazo izquierdo cubriendo el frente (eje fino normalizado a +Z y cara trasera en z=0)
      escudo_orco: {
        ruta: "modelos/Escudo_Orco.glb",
        tipo: "glb",
        esArma: true,
        esEscudo: true,
        huesoPreferido: "antebrazo_izq",
        largoBase: 0.92,
        fracAgarre: 0.50,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0.04, y: 0.14, z: 0.06 },
        rotacion: { x: 0, y: 0, z: 0 }
      },
      lanza_orco: {
        ruta: "modelos/Lanza_Orco.glb",
        tipo: "glb",
        esArma: true,
        largoBase: 2.35,
        fracAgarre: 0.18,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0.02, y: 0.06, z: 0.04 },
        rotacion: { x: 82, y: 0, z: -8 }
      },
      espectro_espada: {
        ruta: "modelos/Espectro_Espada.glb",
        tipo: "glb",
        esArma: true,
        largoBase: 1.54,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0, y: 0.04, z: 0.02 },
        rotacion: { x: 0, y: 0, z: 0 }
      },
      sauron_maza: {
        ruta: "modelos/Sauron_Maza.glb",
        tipo: "glb",
        esArma: true,
        largoBase: 1.92,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0, y: 0.05, z: 0.02 },
        rotacion: { x: 0, y: 0, z: 0 }
      },
      gandalf_vara: {
        ruta: "modelos/Gandalf_Vara.glb",
        tipo: "glb",
        esArma: true,
        esVara: true,
        largoBase: 2.12,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0, y: 0.0, z: 0.03 },
        rotacion: { x: 0, y: 0, z: 0 }
      },
      gimli_hacha: {
        ruta: "modelos/Gimli_Hacha.glb",
        tipo: "glb",
        esArma: true,
        largoBase: 1.28,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0, y: 0.03, z: 0.02 },
        rotacion: { x: 0, y: 0, z: 0 }
      },
      espada_faramir: {
        ruta: "modelos/Espada_Aragorn.glb",
        tipo: "glb",
        esArma: true,
        largoBase: 1.35,
        fracAgarre: 0.16,
        escala: 1.0,
        alturaY: 0.0,
        posicion: { x: 0, y: 0.04, z: 0.02 },
        rotacion: { x: 0, y: 0, z: 0 }
      },

      // Decoración opcional (usa respaldo geométrico si no hay archivo externo)
      arbol: {
        ruta: "modelos/arbol.glb",
        escala: 1.0,
        alturaY: 0.0,
        rotacion: { x: 0, y: 0, z: 0 }
      },

      // Diorama / entorno visual de fondo del Nivel 3 (Minas Tirith, 132k triángulos — solo visual, sin colisión directa)
      minas_tirith_diorama: {
        ruta: "modelos/Minas_Tirith.glb",
        tipo: "glb",
        esDiorama: true,
        anchoObjetivo: 130, // Auto-escala proporcional (X/Y/Z iguales) para encuadrar la ciudad en el horizonte
        escala: 1.0,        // Multiplicador rápido si quieres agrandarla o reducirla
        alturaY: -1.5,      // Ajuste de altura respecto al suelo (y = 0)
        posicion: { x: 0, y: 0, z: -135 },
        rotacion: { x: 0, y: 0, z: 0 } // En grados (ej. y: 180 si la proa mira al revés)
      }
    };

    export const CONFIG = {
      width: 1280,                 // Resolución de pantalla / HUD 2D
      height: 720,
      worldWidth: 4000,            // Mundo abierto continuo (160m x 176m en 3D)
      worldHeight: 4400,
      wallThickness: 95,
      doorSize: 120,
      worldScale: 0.04,            // 25 unidades = 1 metro 3D

      walkSpeed: 280,
      blockSpeedMultiplier: 0.45,
      dashSpeed: 620,
      dashDuration: 0.16,
      dashCooldown: 0.8,

      baseMaxHp: 100,
      invulnDuration: 0.55,
      swordDuration: 0.16,
      swordCooldown: 0.28,
      swordReach: 74,
      baseSwordDamage: 26,
      swordKnockback: 310,

      startingArrows: 12,
      bowMaxCharge: 0.85,
      arrowMinSpeed: 440,
      arrowMaxSpeed: 960,

      orcWindupTime: 0.35,
      orcAttackDuration: 0.18,
      orcAttackCooldown: 0.48,
      arrowDropChance: 0.36,
      arrowPickupAmount: 2
    };

    // Lista oficial de los 5 niveles del juego (NIVELES)
    export const NIVELES = [
      {
        id: 1,
        bioma: "moria",
        name: "Minas de Moria",
        faction: "moria",
        floorHex: 0x22242c,
        wallHex: 0x2f323d,
        rockHex: 0x3c404d,
        fogHex: 0x07060a,
        ambientHex: 0x565061,
        dirLightHex: 0x8896b8,
        orcHp: 84,
        orcDamage: 16,
        orcSpeed: 134,
        bossName: "Balrog de Moria",
        bossType: "balrog",
        bossHp: 430
      },
      {
        id: 2,
        bioma: "isengard",
        name: "Isengard",
        faction: "isengard",
        floorHex: 0x26201b,
        wallHex: 0x292d33,
        rockHex: 0x3a3734,
        fogHex: 0x29221c,
        ambientHex: 0x6e6259,
        dirLightHex: 0xffa65c,
        orcHp: 108,
        orcDamage: 19,
        orcSpeed: 145,
        bossName: "Espectro de Orthanc",
        bossType: "orthanc_specter",
        bossHp: 540
      },
      {
        id: 3,
        bioma: "minas_tirith",
        name: "Minas Tirith",
        faction: "siege",
        floorHex: 0xd8d4ca,
        wallHex: 0xe6e2d8,
        rockHex: 0xc2bdb2,
        fogHex: 0x7a6d64,
        ambientHex: 0x948d88,
        dirLightHex: 0xffd5ad,
        orcHp: 136,
        orcDamage: 22,
        orcSpeed: 152,
        bossName: "El Rey Brujo de Angmar",
        bossType: "witch_king",
        bossHp: 760
      },
      {
        id: 4,
        bioma: "helm",
        name: "Abismo de Helm",
        faction: "helm_uruk",
        floorHex: 0x343c47,
        wallHex: 0x4b5563,
        rockHex: 0x5c6675,
        fogHex: 0x0f1826,
        ambientHex: 0x546880,
        dirLightHex: 0x9ec5f5,
        orcHp: 165,
        orcDamage: 26,
        orcSpeed: 162,
        bossName: "Capitán Uruk-hai (Lurtz)",
        bossType: "lurtz",
        bossHp: 880
      },
      {
        id: 5,
        bioma: "mordor",
        name: "Mordor",
        faction: "barad_dur",
        floorHex: 0x1c1210,
        wallHex: 0x241513,
        rockHex: 0x3d221d,
        fogHex: 0x360f08,
        ambientHex: 0x8f4632,
        dirLightHex: 0xff6e2e,
        orcHp: 196,
        orcDamage: 30,
        orcSpeed: 170,
        bossName: "Sauron, el Señor Oscuro",
        bossType: "sauron",
        bossHp: 1180
      }
    ];
    export const LEVELS = NIVELES;

    export const SHOP_COMPANIONS = [
      { id: "faramir", name: "Faramir", title: "Capitán de Ithilien", cost: 35, maxHp: 140, desc: "Escudo y espada · 140 Vida (1 nivel)", accent: "#6c8ebf" },
      { id: "legolas", name: "Legolas", title: "Arquero Élfico", cost: 40, maxHp: 105, desc: "Flechas élficas · 105 Vida (1 nivel)", accent: "#63e6be" },
      { id: "gimli",   name: "Gimli",   title: "Hijo de Glóin",       cost: 40, maxHp: 155, desc: "Hacha doble · 155 Vida (1 nivel)", accent: "#e88d4f" },
      { id: "gandalf", name: "Gandalf el Gris", title: "Mago Istari", cost: 55, maxHp: 120, desc: "Luz blanca y cura · 120 Vida (1 nivel)", accent: "#d8ecff" }
    ];

    export const SHOP_SUPPLIES = [
      { id: "minimap", name: "Mapa del Nivel (revela salas)", cost: 16 },
      { id: "arrows",  name: "Carcaj (+8 flechas)", cost: 15 },
      { id: "heal",    name: "Hierba Athelas (+45 Vida)", cost: 18 }
    ];

    export const UPGRADE_POOL = [
      { id: "speed",      name: "Pasos de Montaraz",  stat: "Velocidad",     desc: "+14% velocidad y esquiva más rápida", accent: "#63e6be", baseCost: 20 },
      { id: "attack",     name: "Filo de Andúril",    stat: "Ataque",        desc: "+8 daño espada y +6 daño arco", accent: "#ff857a", baseCost: 24 },
      { id: "defense",    name: "Cota de Mithril",    stat: "Defensa",       desc: "-14% daño recibido y +15 vida máx.", accent: "#70cbff", baseCost: 24 },
      { id: "bowCharge",  name: "Tensión Élfica",     stat: "Carga de Arco", desc: "Carga arco 22% más rápido", accent: "#ffd166", baseCost: 22 },
      { id: "swordSpeed", name: "Maestría de Espada", stat: "Espada Rápida", desc: "Espadazos 14% más rápidos y +8 alcance", accent: "#e2cfa2", baseCost: 24 },
      { id: "vitality",   name: "Vigor Dúnedain",     stat: "Vitalidad",     desc: "+30 vida máx. y cura +35 al instante", accent: "#8ce99a", baseCost: 22 }
    ];


    // =========================================================================
    // FASE 2A · ARQUETIPOS DE ENEMIGO (configuración reutilizable)
    // - radioActivacion: distancia (unidades 2D, 25 = 1 m) a Aragorn dentro de la cual la IA y las animaciones están activas
    // - hpMult / danoMult / velMult / poiseMult: multiplicadores aplicados UNA vez sobre las estadísticas base del enemigo
    // - armaDerecha / armaIzquierda: claves de AJUSTES_MODELOS a acoplar (null = se mantiene el arma original del modelo)
    // - clips: claves de clips extra cargados en modelosLoader (RUTAS_CLIPS_EXTRA)
    // =========================================================================
    export const ARQUETIPOS = {
      escudero: {
        radioActivacion: 900,
        hpMult: 1.35, danoMult: 0.95, velMult: 0.82, poiseMult: 1.9,
        armaDerecha: null, armaIzquierda: "escudo_orco",
        clips: { guardia: "escudo", ataque: "escudoAtaque" },
        guardia: { cono: 1.05, factorPostura: 0.85, distancia: 215, retrasoContra: 0.55, giro: 1.3 },
        ataque: { alcance: 96, inicioGolpe: 0.38, finGolpe: 0.70, velAnim: 1.35, enfriamiento: 0.8 }
      },
      lancero: {
        radioActivacion: 1000,
        hpMult: 0.95, danoMult: 1.1, velMult: 1.0, poiseMult: 1.0,
        armaDerecha: "lanza_orco", armaIzquierda: null,
        clips: { ataque: "lanza" },
        embestida: { distanciaInicio: 360, distanciaMin: 70, aviso: 0.5, duracion: 0.34, velMult: 3.4, enfriamiento: 2.4, radioGolpe: 74, velAnim: 1.5 }
      },
      arquero: {
        radioActivacion: 1200,
        hpMult: 1.0, danoMult: 1.0, velMult: 1.0, poiseMult: 1.0,
        armaDerecha: null, armaIzquierda: "arco",
        clips: { idle: "arcoIdle", tension: "arcoTensar", disparo: "arcoDisparo" }
      },
      bruto: {
        radioActivacion: 900,
        hpMult: 1.0, danoMult: 1.0, velMult: 1.0, poiseMult: 1.0,
        armaDerecha: null, armaIzquierda: null,
        clips: {}
      }
    };

    // Fase 9A + 9B + 9C · Constantes tácticas de combate estilo Dark Souls + Modo Perfecto (El Retorno del Rey)
    export const COMBATE_SOULS = {
      maxAttackTokens: 2,
      flankMinDist: 88,      // ~3.5 m
      flankMaxDist: 138,     // ~5.5 m
      archerOptMin: 225,     // ~9 m
      archerOptMax: 350,     // ~14 m
      archerRetreatDist: 125,// ~5 m
      dodgeIFrames: 0.35,
      parryWindow: 0.22,
      parryStagger: 1.6,
      riposteRange: 60,      // ~2.4 m
      riposteMult: 2.5,
      riposteZoomDur: 0.35,
      hitstopHeavy: 0.045,
      hitstopParry: 0.075,
      hitstopRiposte: 0.075,
      slashTrailDur: 0.18,
      perfectoRangos: [
        { min: 0,  nombre: "Normal",    dmgMult: 1.00, xpMult: 1.00, color: "#9fb3c8" },
        { min: 25, nombre: "Bueno",     dmgMult: 1.15, xpMult: 1.00, color: "#63e6be" },
        { min: 55, nombre: "Excelente", dmgMult: 1.35, xpMult: 1.15, color: "#70cbff" },
        { min: 90, nombre: "PERFECTO",  dmgMult: 1.65, xpMult: 1.50, color: "#ffd966" }
      ],
      perfectoPuntos: {
        golpe: 6,
        pesado: 12,
        parry: 22,
        riposte: 30,
        danoRecibido: -35,
        esperaDecaimiento: 4.5,
        tasaDecaimiento: 7.5
      }
    };

    export function obtenerRangoPerfecto(valor = 0) {
      const rangos = COMBATE_SOULS.perfectoRangos;
      let actual = rangos[0];
      for (let i = 0; i < rangos.length; i++) {
        if (valor >= rangos[i].min) actual = rangos[i];
      }
      return actual;
    }

    // Fase 9C · Banco de frases cortas de lore para los compañeros (estilo subtítulo cinematográfico)
    export const DIALOGOS_COMPANEROS = {
      legolas: {
        sala:     ["Avanzad con cautela, el enemigo acecha más adelante.", "Mis ojos élficos ya ven su próxima línea."],
        elite:    ["¡Ese solo cuenta como uno, Gimli!", "Ni siquiera una bestia así detendrá a los hijos de Gondor."],
        perfecto: ["¡Tu acero brilla como las estrellas de Valinor, Aragorn!", "Un estilo digno del heredero de Isildur."],
        jefe:     ["Una sombra antigua nos espera tras la niebla.", "Prepara tu arco y tu espada, amigo mío."]
      },
      gimli: {
        sala:     ["¡Abran paso! ¡Mi hacha tiene sed de orcos!", "Esto empieza a ponerse interesante, muchacho."],
        elite:    ["¡Jajaja! ¡Ese grandullón cayó como un árbol podrido!", "¡Que venga otro Troll si se atreve!"],
        perfecto: ["¡Por la barba de Durin, así se combate!", "¡No dejes ni uno para los demás, Aragorn!"],
        jefe:     ["¡Nadie lanza a un enano… y nadie detendrá nuestro paso!", "¡Hora de ajustar cuentas con su líder!"]
      },
      gandalf: {
        sala:     ["No perdáis la esperanza; la luz aún nos guía.", "Adelante, el destino de la Tierra Media se decide hoy."],
        elite:    ["La oscuridad retrocede ante vuestro valor.", "Un siervo menos de la Sombra."],
        perfecto: ["¡La Llama de Anor resplandece en tu hoja, Rey Elessar!", "Tu espíritu es inquebrantable, Aragorn."],
        jefe:     ["Mantente firme: un poder maligno aguarda en esta cámara.", "Que la luz de Gondor no flaquee ahora."]
      },
      faramir: {
        sala:     ["Por Gondor y por la Ciudad Blanca, sigamos avanzando.", "Cubrid los flancos, se acercan más enemigos."],
        elite:    ["¡Bien abatido, mi señor! La línea resiste.", "El enemigo tiembla ante Andúril."],
        perfecto: ["¡Los hombres de Gondor cantarán esta gesta!", "Nadie puede resistir ese ímpetu, mi rey."],
        jefe:     ["Es la hora de la verdad. Lucharé a vuestro lado.", "No retrocederemos ni un paso ante él."]
      }
    };

    // Fase 9D · Carteles cinematográficos de zona (Dark Souls) y títulos de derrota de Jefes
    export const ZONAS_NIVEL = {
      moria: [
        // Fase 22A · Cruz Subterránea de Moria (5 zonas principales + 2 alas laterales opcionales con detección 3D)
        { id: "abismo_udun",       nombre: "Abismo de la Llama de Udûn",          bounds: { minX: -24, maxX: 24,  minZ: -74, maxZ: -26, minY: 1.5, maxY: 20 } },
        { id: "puente_khazad",     nombre: "Puente de Khazad-dûm",                bounds: { minX: -8,  maxX: 8,   minZ: -26, maxZ: 8,   minY: 1.5, maxY: 20 } },
        { id: "descenso_profundo", nombre: "Descenso a las Profundidades",        bounds: { minX: -11, maxX: 11,  minZ: 8,   maxZ: 22,  minY: -1,  maxY: 20 } },
        { id: "camara_mazarbul",   nombre: "Cámara de Mazarbul (Tumba de Balin)", bounds: { minX: -44, maxX: -18, minZ: 1,   maxZ: 24,  minY: -1,  maxY: 20 } },
        { id: "forja_khazad",      nombre: "Forja Abandonada de Khazad",          bounds: { minX: 18,  maxX: 46,  minZ: 36,  maxZ: 62,  minY: -1,  maxY: 20 } },
        { id: "vestibulo_durin",   nombre: "Vestíbulo de las Puertas de Durin",   bounds: { minX: -64, maxX: -28, minZ: 28,  maxZ: 60,  minY: -1,  maxY: 20 } },
        { id: "gran_sala_dwarrow", nombre: "Gran Sala de Dwarrowdelf",            bounds: { minX: -28, maxX: 18,  minZ: 22,  maxZ: 68,  minY: -1,  maxY: 20 } }
      ],
      isengard: [
        // Fase 22B · Semicírculo Industrial en L de Isengard (6 zonas interconectadas con detección 3D)
        { id: "anillo_orthanc",     nombre: "Anillo de Orthanc",                     bounds: { minX: -25, maxX: 25,  minZ: -75, maxZ: -26, minY: -2,   maxY: 20 } },
        { id: "dique_presa",        nombre: "Dique de la Presa",                     bounds: { minX: 16,  maxX: 38,  minZ: -14, maxZ: 36,  minY: 1.2,  maxY: 20 } },
        { id: "fosas_fundicion",    nombre: "Fosas de Fundición",                    bounds: { minX: 40,  maxX: 76,  minZ: 38,  maxZ: 68,  minY: -5,   maxY: 0.4 } },
        { id: "calzada_barracones", nombre: "Calzada de los Barracones y Maquinaria", bounds: { minX: -26, maxX: 16,  minZ: -26, maxZ: 36,  minY: -2,   maxY: 2.0 } },
        { id: "explanada_forjas",   nombre: "Explanada de las Forjas de Guerra",     bounds: { minX: -8,  maxX: 42,  minZ: 36,  maxZ: 74,  minY: -2,   maxY: 20 } },
        { id: "brecha_muralla",     nombre: "Brecha de la Muralla Anular",           bounds: { minX: -48, maxX: -8,  minZ: 50,  maxZ: 84,  minY: -2,   maxY: 20 } }
      ],
      minas_tirith: [
        // Fase 18B · Gran Distrito Abierto de 7 Zonas Interconectadas (detección 3D por x, z, y)
        { id: "plaza_ciudadela",      nombre: "Plaza de la Ciudadela y el Árbol Blanco", bounds: { minX: -26, maxX: 26,  minZ: -78, maxZ: -26, minY: 3.2,  maxY: 20 } },
        { id: "atalaya_baluarte",     nombre: "Atalaya del Baluarte",                    bounds: { minX: -58, maxX: -27, minZ: 2,   maxZ: 28,  minY: 1.6,  maxY: 20 } },
        { id: "gran_avenida",         nombre: "Gran Avenida Escalonada",                 bounds: { minX: -13, maxX: 13,  minZ: -26, maxZ: 2,   minY: -1,   maxY: 20 } },
        { id: "plaza_fuente",         nombre: "Plaza de la Fuente y los Cuarteles",      bounds: { minX: -27, maxX: 25,  minZ: 2,   maxZ: 28,  minY: -1,   maxY: 2.0 } },
        { id: "callejuela_artesanos", nombre: "Callejuela de los Artesanos",             bounds: { minX: -36, maxX: -7,  minZ: 28,  maxZ: 58,  minY: -1,   maxY: 20 } },
        { id: "adarve_muralla_ext",   nombre: "Adarve de la Muralla Exterior",           bounds: { minX: 7,   maxX: 26,  minZ: 28,  maxZ: 58,  minY: -1,   maxY: 20 } },
        { id: "puerta_primer_circulo", nombre: "Puerta del Primer Círculo",              bounds: { minX: -26, maxX: 26,  minZ: 58,  maxZ: 90,  minY: -1,   maxY: 20 } }
      ],
      helm: [
        // Fase 22C · Frente Horizontal Oeste↔Este + Repliegue Escalonado del Abismo de Helm (8 zonas con detección 3D)
        { id: "plaza_cuernavilla",      nombre: "Plaza del Cuerno de Cuernavilla",          bounds: { minX: -26, maxX: 26,  minZ: -76, maxZ: -26, minY: 2.2, maxY: 20 } },
        { id: "rampa_baluarte",         nombre: "Rampa y Baluarte de Cuernavilla",          bounds: { minX: -14, maxX: 14,  minZ: -26, maxZ: 16,  minY: -1,  maxY: 20 } },
        { id: "cavernas_aglarond",      nombre: "Cavernas Centelleantes de Aglarond",       bounds: { minX: -48, maxX: -14, minZ: 18,  maxZ: 48,  minY: -1,  maxY: 20 } },
        { id: "brecha_alcantarilla",    nombre: "La Brecha y la Alcantarilla",              bounds: { minX: 40,  maxX: 74,  minZ: 24,  maxZ: 54,  minY: -1,  maxY: 2.0 } },
        { id: "adarve_sector_brecha",   nombre: "Adarve del Muro del Bajo: Sector Brecha",  bounds: { minX: 16,  maxX: 58,  minZ: 54,  maxZ: 78,  minY: 1.2, maxY: 20 } },
        { id: "adarve_tramo_oeste",     nombre: "Adarve del Muro del Bajo: Tramo Oeste",    bounds: { minX: -32, maxX: 16,  minZ: 60,  maxZ: 78,  minY: 1.2, maxY: 20 } },
        { id: "calzada_puerta_helm",    nombre: "Calzada de la Puerta de Cuernavilla",      bounds: { minX: -74, maxX: -32, minZ: 54,  maxZ: 84,  minY: -1,  maxY: 20 } },
        { id: "patio_interior_abismo",  nombre: "Patio Interior del Abismo",                bounds: { minX: -14, maxX: 40,  minZ: 16,  maxZ: 56,  minY: -1,  maxY: 2.0 } }
      ],
      mordor: [
        // Fase 22D · Tridente Volcánico sobre Islas de Basalto (9 zonas interconectadas con detección 3D)
        { id: "meseta_sauron",       nombre: "Meseta del Ojo de Sauron",               bounds: { minX: -29, maxX: 29,  minZ: -82, maxZ: -26, minY: 3.2, maxY: 20 } },
        { id: "escalera_barad_dur",  nombre: "Escalera de Barad-dûr",                  bounds: { minX: -15, maxX: 15,  minZ: -26, maxZ: 2,   minY: -1,  maxY: 20 } },
        { id: "puente_lava_baluarte", nombre: "Gran Puente de la Lava y Baluarte",     bounds: { minX: -16, maxX: 16,  minZ: 2,   maxZ: 28,  minY: -1,  maxY: 20 } },
        { id: "bastion_cirith",      nombre: "Bastión de Cirith",                      bounds: { minX: -76, maxX: -46, minZ: 26,  maxZ: 60,  minY: 1.0, maxY: 20 } },
        { id: "puente_cadenas",      nombre: "Puente de las Cadenas",                  bounds: { minX: -48, maxX: -22, minZ: 35,  maxZ: 51,  minY: -1,  maxY: 20 } },
        { id: "fraguas_barad_dur",   nombre: "Fraguas y Armería de Barad-dûr",         bounds: { minX: 46,  maxX: 76,  minZ: 26,  maxZ: 60,  minY: -1,  maxY: 20 } },
        { id: "pasarela_escoria",    nombre: "Pasarela de la Escoria",                 bounds: { minX: 22,  maxX: 46,  minZ: 35,  maxZ: 51,  minY: -1,  maxY: 20 } },
        { id: "isla_gorgoroth",      nombre: "Isla Central de Gorgoroth",              bounds: { minX: -24, maxX: 24,  minZ: 28,  maxZ: 58,  minY: -1,  maxY: 20 } },
        { id: "umbral_puerta_negra", nombre: "Umbral de la Puerta Negra",              bounds: { minX: -24, maxX: 24,  minZ: 58,  maxZ: 84,  minY: -1,  maxY: 20 } }
      ]
    };

    // Fase 18B · Detección dinámica de zona/distrito por coordenadas 3D (x, z, y) en todos los niveles
    export function detectarZonaActual(bioma, wx, wz, wy = 0, room = null) {
      const zonas = ZONAS_NIVEL[bioma];
      if (!zonas || zonas.length === 0) return { id: "zona", nombre: "Tierra Media", esJefe: false };
      if (room && room.fogGateCrossed) {
        const zBoss = zonas.find((z) => z.id === "plaza_ciudadela" || z.id === "abismo_udun" || z.id === "anillo_orthanc" || z.id === "plaza_cuernavilla" || z.id === "meseta_sauron" || z.id === "camara" || z.id === "orthanc" || z.id === "patio_cuernavilla" || z.id === "monte_destino") || zonas[zonas.length - 1];
        return { id: zBoss.id, nombre: zBoss.nombre, esJefe: true };
      }
      for (let i = 0; i < zonas.length; i++) {
        const z = zonas[i];
        const b = z.bounds || z;
        const okZ = wz >= (b.minZ !== undefined ? b.minZ : -9999) && wz <= (b.maxZ !== undefined ? b.maxZ : 9999);
        const okX = wx >= (b.minX !== undefined ? b.minX : -9999) && wx <= (b.maxX !== undefined ? b.maxX : 9999);
        const okY = wy >= (b.minY !== undefined ? b.minY : -9999) && wy <= (b.maxY !== undefined ? b.maxY : 9999);
        if (okZ && okX && okY) {
          const esJefe = wz < -26.0 || z.id === "plaza_ciudadela";
          return { id: z.id, nombre: z.nombre, esJefe };
        }
      }
      const fallback = zonas[zonas.length - 1];
      return { id: fallback.id, nombre: fallback.nombre, esJefe: wz < -26.0 };
    }

    export const CARTEL_JEFE_DERROTADO = {
      balrog:          "BALROG DERROTADO",
      cave_troll:      "TROLL DE LAS CAVERNAS DERROTADO",
      orthanc_specter: "ESPECTRO DE ORTHANC DERROTADO",
      witch_king:      "REY BRUJO DERROTADO",
      lurtz:           "LURTZ DERROTADO",
      sauron:          "SAURON DERROTADO"
    };

    // Fase 15B · Subtítulos cinematográficos de transición a Fase 2 bajo la barra del Jefe
    export const FASE2_SUBTITULOS_JEFES = {
      balrog:          "El Balrog desata la Llama de Udûn",
      cave_troll:      "La bestia de Moria entra en frenesí",
      orthanc_specter: "Las sombras de Orthanc se ciernen sobre ti",
      witch_king:      "El terror de Angmar despierta",
      lurtz:           "Lurtz desata la furia de la Mano Blanca",
      sauron:          "El Poder del Anillo despierta"
    };

    // Reparte arquetipos según facción/nivel: Uruk-hai (Isengard/Helm) y trasgos de Moria conservan su espada por defecto;
    // Minas Tirith y Mordor usan mezcla completa de asedio (escudero, lancero, normal).
    let _contadorGuerreros = 0;
    export function obtenerArquetipo(orc) {
      if (!orc || orc.isBoss) return null;
      if (orc.arquetipo !== undefined) return orc.arquetipo;
      if (orc.role === "archer") return "arquero";
      if (orc.role === "troll" || orc.role === "brute") return "bruto";
      if (orc.role !== "warrior") return null;
      if (orc.faction === "isengard" || orc.faction === "helm_uruk" || orc.faction === "moria") {
        return null; // Espada ancha Uruk / arma corta de Moria por defecto (lanzas/arcos solo en unidades concretas)
      }
      const k = _contadorGuerreros++ % 3;
      return k === 0 ? "escudero" : (k === 1 ? "lancero" : null);
    }
