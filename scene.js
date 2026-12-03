// scene.js：負責建立 Three.js 3D 場景、光照陰影、三座黃黑條紋平台、黃色欄杆橋、綠/紫多面體樹、路燈、長椅與移動的路人/腳踏車

class IslandScene {
  constructor(container) {
    this.container = container;

    // 1. 建立 Three.js 場景與淡藍色背景/霧效
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ad9ea);
    this.scene.fog = new THREE.FogExp2(0x9ad9ea, 0.0085);

    // 2. 建立透視攝影機（從右上方斜俯視）
    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 300);
    this.viewSize = 26; // 滾輪縮放距離基準
    this.camYaw = Math.PI * 0.25; // 右上方斜視方位角
    this.camPitch = THREE.MathUtils.degToRad(35); // 俯視角（限制在 15 度到 50 度之間）
    this.camTarget = new THREE.Vector3(0, 0, 0);

    // 3. 建立渲染器並開啟柔和陰影
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // 儲存可走區域、障礙物碰撞半徑、集章光圈與NPC陣列
    this.walkableBoxes = [];   // 平台與橋梁的可行走矩形範圍
    this.obstacles = [];       // 樹木、路燈、長椅等碰撞圓柱 { x, z, r }
    this.groundMeshes = [];    // 供滑鼠 Raycaster 點擊的地面網格
    this.npcs = [];            // 走路與騎腳踏車的路人
    this.stampRings = [];      // 5 個數學答題光圈網格

    this.initLights();
    this.initWater();
    this.initPlatformsAndBridges();
    this.initPropsAndTrees();
    this.initNPCs();
  }

  // 設定環境光與太陽平行光（產生柔和陰影）
  initLights() {
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x6ba8c4, 0.72);
    hemiLight.position.set(0, 40, 0);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff8e7, 0.95);
    dirLight.position.set(24, 38, 22);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 5;
    dirLight.shadow.camera.far = 110;
    const d = 36;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0005;
    this.scene.add(dirLight);
  }

  // 建立淡藍色水面
  initWater() {
    const waterGeo = new THREE.PlaneGeometry(320, 320);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x5bc0eb,
      roughness: 0.25,
      metalness: 0.1
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.6;
    water.receiveShadow = true;
    this.scene.add(water);
  }

  // 動態產生黃黑斜條紋貼圖（貼在平台側面）
  createHazardTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#facc15'; // 亮黃色
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#1e293b'; // 深黑色斜條紋
    for (let i = -64; i < 192; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i - 16, 64);
      ctx.lineTo(i - 32, 64);
      ctx.closePath();
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  // 建立 3 塊浮動方形平台與 2 座黃色欄杆連接橋
  initPlatformsAndBridges() {
    const hazardTex = this.createHazardTexture();

    // 平台定義：{ cx, cz, w, d, color }
    const platforms = [
      { cx: -13, cz: -4, w: 14, d: 14, color: 0x86efac }, // 左側草地平台
      { cx: 3,   cz: -4, w: 12, d: 12, color: 0xfde68a }, // 中央廣場平台
      { cx: 3,   cz: 12, w: 14, d: 12, color: 0xa7f3d0 }  // 南側公園平台
    ];

    platforms.forEach(p => {
      const h = 1.0;
      const sideTex = hazardTex.clone();
      sideTex.repeat.set(Math.round(p.w / 2), 1);
      sideTex.needsUpdate = true;

      const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.6 });
      const topMat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.85 });
      const bottomMat = new THREE.MeshStandardMaterial({ color: 0x334155 });

      // BoxGeometry 材質順序：右、左、上、下、前、後
      const materials = [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat];
      const geo = new THREE.BoxGeometry(p.w, h, p.d);
      const mesh = new THREE.Mesh(geo, materials);
      mesh.position.set(p.cx, -h / 2, p.cz);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.groundMeshes.push(mesh);

      // 登錄可行走範圍（內縮 0.45 避免角色腳踩出邊緣）
      this.walkableBoxes.push({
        minX: p.cx - p.w / 2 + 0.45,
        maxX: p.cx + p.w / 2 - 0.45,
        minZ: p.cz - p.d / 2 + 0.45,
        maxZ: p.cz + p.d / 2 - 0.45
      });
    });

    // 建立兩座連接橋（橋 1：左平台 ↔ 中央平台；橋 2：中央平台 ↔ 南側平台）
    this.buildBridge(-4.5, -4, 3.2, 3.2, true);  // 東西向橋
    this.buildBridge(3, 4, 3.2, 4.2, false);    // 南北向橋
  }

  // 建立單座木橋與兩側黃色欄杆
  buildBridge(cx, cz, width, length, isHorizontal) {
    const deckW = isHorizontal ? length : width;
    const deckD = isHorizontal ? width : length;
    const deckGeo = new THREE.BoxGeometry(deckW, 0.35, deckD);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.8 });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(cx, -0.15, cz);
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.scene.add(deck);
    this.groundMeshes.push(deck);

    // 橋面可行走範圍（略微重疊平台邊緣確保過橋順暢）
    this.walkableBoxes.push({
      minX: cx - deckW / 2 - (isHorizontal ? 0.6 : -0.35),
      maxX: cx + deckW / 2 + (isHorizontal ? 0.6 : -0.35),
      minZ: cz - deckD / 2 - (isHorizontal ? -0.35 : 0.6),
      maxZ: cz + deckD / 2 + (isHorizontal ? -0.35 : 0.6)
    });

    // 黃色欄杆扶手與立柱
    const railMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    const offset = width / 2 - 0.18;

    [-1, 1].forEach(side => {
      // 橫向扶手
      const barGeo = new THREE.BoxGeometry(
        isHorizontal ? length : 0.14,
        0.14,
        isHorizontal ? 0.14 : length
      );
      const bar = new THREE.Mesh(barGeo, railMat);
      bar.position.set(
        cx + (isHorizontal ? 0 : side * offset),
        0.75,
        cz + (isHorizontal ? side * offset : 0)
      );
      bar.castShadow = true;
      this.scene.add(bar);

      // 兩端與中間立柱
      [-length / 2 + 0.25, 0, length / 2 - 0.25].forEach(pos => {
        const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.8, 8);
        const post = new THREE.Mesh(postGeo, railMat);
        post.position.set(
          cx + (isHorizontal ? pos : side * offset),
          0.4,
          cz + (isHorizontal ? side * offset : pos)
        );
        post.castShadow = true;
        this.scene.add(post);
      });
    });
  }

  // 建立低多邊形的樹（圓柱樹幹＋三顆大小不同的綠色或紫色多面體球）、長椅與路燈
  initPropsAndTrees() {
    // 樹木清單：{ x, z, isPurple }
    const trees = [
      { x: -17.5, z: -8.5, isPurple: false },
      { x: -17.8, z: 0.8,  isPurple: true },
      { x: -8.5,  z: -8.8, isPurple: true },
      { x: 7.2,   z: -8.2, isPurple: false },
      { x: -1.5,  z: -8.5, isPurple: true },
      { x: -2.2,  z: 15.8, isPurple: false },
      { x: 8.2,   z: 8.0,  isPurple: true },
      { x: 8.0,   z: 16.2, isPurple: false }
    ];

    trees.forEach(t => {
      const group = new THREE.Group();
      group.position.set(t.x, 0, t.z);

      // 圓柱樹幹
      const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 1.8, 8);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.9;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      group.add(trunk);

      // 三顆大小不同的綠色或紫色低多面體球（IcosahedronGeometry detail=0）
      const palette = t.isPurple
        ? [0xa855f7, 0xc084fc, 0x9333ea]
        : [0x22c55e, 0x4ade80, 0x16a34a];

      const spheres = [
        { r: 1.05, x: 0,     y: 2.25, z: 0,     c: palette[0] },
        { r: 0.78, x: 0.55,  y: 1.95, z: 0.35,  c: palette[1] },
        { r: 0.65, x: -0.48, y: 2.55, z: -0.25, c: palette[2] }
      ];

      spheres.forEach(s => {
        const geo = new THREE.IcosahedronGeometry(s.r, 0);
        const mat = new THREE.MeshStandardMaterial({
          color: s.c,
          flatShading: true,
          roughness: 0.75
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(s.x, s.y, s.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      });

      this.scene.add(group);
      this.obstacles.push({ x: t.x, z: t.z, r: 0.65 });
    });

    // 建立長椅
    const benches = [
      { x: -13, z: -9.2, rotY: 0 },
      { x: 3,   z: 16.5, rotY: Math.PI }
    ];
    benches.forEach(b => {
      const bench = new THREE.Group();
      bench.position.set(b.x, 0, b.z);
      bench.rotation.y = b.rotY;

      const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 });
      const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });

      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.6), woodMat);
      seat.position.y = 0.45;
      seat.castShadow = true;
      bench.add(seat);

      const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 0.12), woodMat);
      back.position.set(0, 0.78, -0.24);
      back.castShadow = true;
      bench.add(back);

      [-0.7, 0.7].forEach(lx => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.52), legMat);
        leg.position.set(lx, 0.225, 0);
        leg.castShadow = true;
        bench.add(leg);
      });

      this.scene.add(bench);
      this.obstacles.push({ x: b.x, z: b.z, r: 0.85 });
    });

    // 建立路燈
    const lamps = [
      { x: -7.2, z: -1.8 },
      { x: -1.8, z: -1.8 },
      { x: 5.2,  z: 1.5 },
      { x: 0.8,  z: 7.2 }
    ];
    lamps.forEach(l => {
      const lamp = new THREE.Group();
      lamp.position.set(l.x, 0, l.z);

      const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.4, roughness: 0.5 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 3.0, 8), poleMat);
      pole.position.y = 1.5;
      pole.castShadow = true;
      lamp.add(pole);

      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.65
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), bulbMat);
      bulb.position.y = 3.1;
      lamp.add(bulb);

      this.scene.add(lamp);
      this.obstacles.push({ x: l.x, z: l.z, r: 0.42 });
    });
  }

  // 建立在平台上往返移動的路人與騎腳踏車的人
  initNPCs() {
    // 路人 1：在左側平台散步
    this.npcs.push(this.createNPC({
      type: 'walker',
      color: 0x3b82f6,
      p1: new THREE.Vector3(-16.5, 0, -6.5),
      p2: new THREE.Vector3(-9.5, 0, 1.5),
      speed: 1.6
    }));

    // 路人 2：在中央平台騎腳踏車
    this.npcs.push(this.createNPC({
      type: 'cyclist',
      color: 0xef4444,
      p1: new THREE.Vector3(-1.2, 0, -6.8),
      p2: new THREE.Vector3(6.8, 0, -1.2),
      speed: 2.8
    }));

    // 路人 3：在南側平台騎腳踏車
    this.npcs.push(this.createNPC({
      type: 'cyclist',
      color: 0x10b981,
      p1: new THREE.Vector3(-2.5, 0, 9.2),
      p2: new THREE.Vector3(7.2, 0, 14.5),
      speed: 2.6
    }));
  }

  createNPC({ type, color, p1, p2, speed }) {
    const group = new THREE.Group();
    group.position.copy(p1);

    // 簡易人形
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.9, 10),
      new THREE.MeshStandardMaterial({ color })
    );
    body.position.y = type === 'cyclist' ? 0.95 : 0.7;
    body.castShadow = true;
    group.add(body);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xfde68a })
    );
    head.position.y = type === 'cyclist' ? 1.6 : 1.38;
    head.castShadow = true;
    group.add(head);

    let wheels = [];
    if (type === 'cyclist') {
      // 腳踏車車架與前後輪
      const frameMat = new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.3 });
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
      [-0.48, 0.48].forEach(wz => {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 8, 16), wheelMat);
        wheel.rotation.y = Math.PI / 2;
        wheel.position.set(0, 0.34, wz);
        wheel.castShadow = true;
        group.add(wheel);
        wheels.push(wheel);
      });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.0), frameMat);
      bar.position.set(0, 0.55, 0);
      group.add(bar);
    }

    this.scene.add(group);
    return { group, p1, p2, target: p2.clone(), speed, type, wheels, phase: 0 };
  }

  // 建立 5 個數學答題光圈（初始為空心橘色圓圈，答對後改為實心橘色圓圈）
  createStampCircles(spots) {
    spots.forEach(spot => {
      const group = new THREE.Group();
      group.position.set(spot.x, 0.02, spot.z);

      // 空心橘色外圈
      const ringGeo = new THREE.RingGeometry(0.85, 1.15, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        side: THREE.DoubleSide
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      // 實心橘色內圓（答對後顯示）
      const fillGeo = new THREE.CircleGeometry(1.12, 32);
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        side: THREE.DoubleSide
      });
      const fill = new THREE.Mesh(fillGeo, fillMat);
      fill.rotation.x = -Math.PI / 2;
      fill.visible = false;
      group.add(fill);

      this.scene.add(group);
      this.stampRings.push({ group, ring, fill });
    });
  }

  // 設定光圈狀態（solved = true 時變為實心橘色圓圈）
  setStampSolved(index, solved) {
    const item = this.stampRings[index];
    if (!item) return;
    item.ring.visible = !solved;
    item.fill.visible = solved;
  }

  // 更新 NPC 移動與攝影機位置
  update(dt, playerPos) {
    // 1. 更新路人與腳踏車往返移動
    this.npcs.forEach(npc => {
      const dir = new THREE.Vector3().subVectors(npc.target, npc.group.position);
      const dist = dir.length();
      if (dist < 0.15) {
        npc.target = npc.target.distanceTo(npc.p1) < 0.2 ? npc.p2.clone() : npc.p1.clone();
      } else {
        dir.normalize();
        npc.group.position.addScaledVector(dir, npc.speed * dt);
        npc.group.rotation.y = Math.atan2(dir.x, dir.z);
        npc.phase += dt * npc.speed * 4;
        if (npc.type === 'walker') {
          npc.group.position.y = Math.abs(Math.sin(npc.phase)) * 0.08;
        } else {
          npc.wheels.forEach(w => (w.rotation.x += dt * npc.speed * 3));
        }
      }
    });

    // 2. 攝影機平滑跟隨玩家
    if (playerPos) {
      this.camTarget.lerp(playerPos, 0.1);
    }
    const horizDist = this.viewSize * Math.cos(this.camPitch);
    const vertDist = this.viewSize * Math.sin(this.camPitch);
    const cx = this.camTarget.x + Math.sin(this.camYaw) * horizDist;
    const cz = this.camTarget.z + Math.cos(this.camYaw) * horizDist;
    const cy = this.camTarget.y + vertDist;

    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.camTarget.x, this.camTarget.y + 0.8, this.camTarget.z);
  }

  // 將 3D 世界座標投影成 2D 螢幕座標（供 p5.js 畫膠囊標籤與頭頂暱稱）
  worldToScreen(vec3) {
    const v = vec3.clone().project(this.camera);
    if (v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight
    };
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}