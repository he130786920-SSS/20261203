// sketch.js：p5.js 實例模式主迴圈、1:1.5 頭身比關節角色、碰撞滑行移動、5 題數學測驗與全班共用伺服器多人同步

new p5((p) => {
  let island;
  let started = false;

  // 本地玩家狀態
  const myState = {
    id: 'local',
    name: '快樂小旅人',
    shirtColor: '#ff6b6b',
    hairColor: '#3d2c2e',
    hasHat: true,
    hasBag: true,
    hasPet: true,
    x: -13,
    z: -4,
    rotY: 0,
    targetPos: null,     // 滑鼠點擊地面的目標點
    walkPhase: 0,
    solvedCount: 0,
    firstTryCount: 0,
    chatBubble: '',
    chatTimer: 0
  };

  let playerRig = null;
  const remotePlayers = new Map(); // id -> { meshRig, targetX, targetZ, targetRotY, name, solved, chatBubble, chatTimer }

  // 滑鼠視角拖曳控制
  let isDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let dragDistance = 0;
  const raycaster = new THREE.Raycaster();
  const mouseNDC = new THREE.Vector2();

  // 5 個數學答題集章點
  const QUIZ_SPOTS = [
    {
      id: 1, title: '1. 碼頭算術', x: -13, z: 0.5,
      question: '小鎮碼頭有 3 艘船，每艘載了 8 位旅客，請問共有幾位旅客？',
      options: ['11 位', '24 位', '21 位', '28 位'],
      answer: 1, solved: false, tried: false, cooldown: false
    },
    {
      id: 2, title: '2. 公園幾何', x: -13, z: -7.2,
      question: '正方形草地平台的一邊長 14 公尺，請問繞平台走一圈（周長）是多少公尺？',
      options: ['28 公尺', '42 公尺', '56 公尺', '196 公尺'],
      answer: 2, solved: false, tried: false, cooldown: false
    },
    {
      id: 3, title: '3. 廣場分數', x: 3, z: -4,
      question: '計算 3/4 + 1/2 的結果是多少？',
      options: ['4/6', '5/4', '1/2', '3/8'],
      answer: 1, solved: false, tried: false, cooldown: false
    },
    {
      id: 4, title: '4. 南島時間', x: -1.5, z: 12,
      question: '騎腳踏車從北岸到南岸需要 15 分鐘，來回 2 趟總共需要幾小時？',
      options: ['0.5 小時', '1 小時', '1.5 小時', '2 小時'],
      answer: 1, solved: false, tried: false, cooldown: false
    },
    {
      id: 5, title: '5. 燈塔邏輯', x: 7.2, z: 12.2,
      question: '找規律填數字：2, 6, 12, 20, ( ? )',
      options: ['28', '30', '32', '36'],
      answer: 1, solved: false, tried: false, cooldown: false
    }
  ];

  let activeQuizIndex = -1;
  let labelHitboxes = []; // 儲存 p5 畫出的白色膠囊標籤螢幕座標，點擊時可讓角色走過去

  // 建立膠囊形狀的輔助函式（相容 Three.js r128）
  function createCapsuleMesh(radius, length, material) {
    const group = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 12), material);
    cyl.castShadow = true;
    const topSphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), material);
    topSphere.position.y = length / 2;
    topSphere.castShadow = true;
    const botSphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), material);
    botSphere.position.y = -length / 2;
    botSphere.castShadow = true;
    group.add(cyl, topSphere, botSphere);
    return group;
  }

  // 建立角色模型（球當頭、膠囊當身體與手腳、頭身比 1:1.5、可設定上衣/頭髮/帽子/背包/寵物）
  function createCharacterRig(opts) {
    const root = new THREE.Group();

    // 比例設定：頭直徑 0.68，身體＋腿總高約 1.02（1 : 1.5 頭身比）
    const headR = 0.34;
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffdbac, roughness: 0.7 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: opts.shirtColor || '#ff6b6b', roughness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
    const hairMat = new THREE.MeshStandardMaterial({ color: opts.hairColor || '#3d2c2e', roughness: 0.8 });

    // 1. 身體（膠囊）
    const body = createCapsuleMesh(0.22, 0.34, shirtMat);
    body.position.y = 0.66;
    root.add(body);

    // 2. 頭部（球體）＋五官＋頭髮
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.24;
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(headR, 18, 18), skinMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // 眼睛
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    [-0.11, 0.11].forEach(ex => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), eyeMat);
      eye.position.set(ex, 0.02, headR * 0.92);
      headGroup.add(eye);
    });

    // 頭髮（後半顆球蓋住頭頂與後腦）
    const hairMesh = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 1.04, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hairMesh.rotation.x = -0.25;
    hairMesh.castShadow = true;
    headGroup.add(hairMesh);

    // 選配：戴帽子
    if (opts.hasHat) {
      const hatMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 16), hatMat);
      brim.position.y = headR * 0.82;
      brim.castShadow = true;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.24, 16), hatMat);
      crown.position.y = headR * 0.82 + 0.13;
      crown.castShadow = true;
      headGroup.add(brim, crown);
    }
    root.add(headGroup);

    // 3. 左右手臂關節群組（膠囊，可前後擺動）
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.3, 0.84, 0);
    const leftArm = createCapsuleMesh(0.075, 0.26, skinMat);
    leftArm.position.y = -0.14;
    leftArmPivot.add(leftArm);
    root.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.3, 0.84, 0);
    const rightArm = createCapsuleMesh(0.075, 0.26, skinMat);
    rightArm.position.y = -0.14;
    rightArmPivot.add(rightArm);
    root.add(rightArmPivot);

    // 4. 左右腿關節群組（膠囊，可前後擺動）
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.11, 0.42, 0);
    const leftLeg = createCapsuleMesh(0.085, 0.24, pantsMat);
    leftLeg.position.y = -0.16;
    leftLegPivot.add(leftLeg);
    root.add(leftLegPivot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.11, 0.42, 0);
    const rightLeg = createCapsuleMesh(0.085, 0.24, pantsMat);
    rightLeg.position.y = -0.16;
    rightLegPivot.add(rightLeg);
    root.add(rightLegPivot);

    // 5. 選配：背背包
    if (opts.hasBag) {
      const bagMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.6 });
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.18), bagMat);
      bag.position.set(0, 0.68, -0.25);
      bag.castShadow = true;
      root.add(bag);
    }

    // 6. 選配：可愛小寵物跟在身旁
    let petGroup = null;
    if (opts.hasPet) {
      petGroup = new THREE.Group();
      petGroup.position.set(0.58, 0.22, -0.15);
      const petMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 });
      const earMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 });
      const pBody = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), petMat);
      pBody.castShadow = true;
      const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 12), petMat);
      pHead.position.set(0, 0.16, 0.12);
      pHead.castShadow = true;
      [-0.1, 0.1].forEach(ex => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 8), earMat);
        ear.position.set(ex, 0.3, 0.1);
        petGroup.add(ear);
      });
      petGroup.add(pBody, pHead);
      root.add(petGroup);
    }

    return {
      root,
      leftArmPivot,
      rightArmPivot,
      leftLegPivot,
      rightLegPivot,
      petGroup,
      shirtMat,
      hairMat
    };
  }

  // 更新角色走路時的手腳前後擺動與寵物跳動
  function animateRig(rig, isMoving, dt, stateObj) {
    if (isMoving) {
      stateObj.walkPhase += dt * 11;
      const swing = Math.sin(stateObj.walkPhase) * 0.65;
      rig.leftArmPivot.rotation.x = swing;
      rig.rightArmPivot.rotation.x = -swing;
      rig.leftLegPivot.rotation.x = -swing;
      rig.rightLegPivot.rotation.x = swing;
      if (rig.petGroup) {
        rig.petGroup.position.y = 0.22 + Math.abs(Math.sin(stateObj.walkPhase * 1.4)) * 0.12;
      }
    } else {
      rig.leftArmPivot.rotation.x *= 0.82;
      rig.rightArmPivot.rotation.x *= 0.82;
      rig.leftLegPivot.rotation.x *= 0.82;
      rig.rightLegPivot.rotation.x *= 0.82;
      if (rig.petGroup) {
        rig.petGroup.position.y = 0.22;
      }
    }
  }

  // 檢查座標 (nx, nz) 是否在平台或橋上，且沒有撞到樹/長椅/路燈
  function canWalkAt(nx, nz) {
    const onGround = island.walkableBoxes.some(
      b => nx >= b.minX && nx <= b.maxX && nz >= b.minZ && nz <= b.maxZ
    );
    if (!onGround) return false;

    const playerRadius = 0.36;
    for (const obs of island.obstacles) {
      const dx = nx - obs.x;
      const dz = nz - obs.z;
      if (dx * dx + dz * dz < (playerRadius + obs.r) * (playerRadius + obs.r)) {
        return false;
      }
    }
    return true;
  }

  // 帶「沿邊滑行」的移動計算（X 與 Z 分開檢測，撞到樹或平台邊緣會順著滑過去）
  function moveWithSlide(dx, dz) {
    let moved = false;
    if (canWalkAt(myState.x + dx, myState.z)) {
      myState.x += dx;
      moved = true;
    }
    if (canWalkAt(myState.x, myState.z + dz)) {
      myState.z += dz;
      moved = true;
    }
    return moved;
  }

  // 顯示答題結果大橫幅（打勾 / 打叉 / 全部完成）
  let bannerTimer = null;
  function showBanner(text, bgColor, duration = 1800) {
    const el = document.getElementById('feedback-banner');
    el.textContent = text;
    el.style.background = bgColor;
    el.style.display = 'block';
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      el.style.display = 'none';
    }, duration);
  }

  // 開啟指定編號的數學選擇題視窗
  function openQuizModal(idx) {
    const spot = QUIZ_SPOTS[idx];
    if (!spot || spot.solved || spot.cooldown) return;
    activeQuizIndex = idx;
    myState.targetPos = null;

    document.getElementById('quiz-title').textContent = `${spot.title}（四選一數學題）`;
    document.getElementById('quiz-question').textContent = spot.question;
    const optContainer = document.getElementById('quiz-options');
    optContainer.innerHTML = '';

    const labels = ['A', 'B', 'C', 'D'];
    spot.options.forEach((optText, optIdx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'opt-btn';
      btn.textContent = `${labels[optIdx]}. ${optText}`;
      btn.onclick = () => submitQuizAnswer(idx, optIdx);
      optContainer.appendChild(btn);
    });

    document.getElementById('quiz-modal').style.display = 'flex';
  }

  // 提交數學題答案
  function submitQuizAnswer(idx, chosenIdx) {
    const spot = QUIZ_SPOTS[idx];
    document.getElementById('quiz-modal').style.display = 'none';
    activeQuizIndex = -1;

    if (chosenIdx === spot.answer) {
      // 答對：畫上實心橘色圓圈、左上角打勾進度 +1
      spot.solved = true;
      if (!spot.tried) myState.firstTryCount++;
      spot.tried = true;
      island.setStampSolved(idx, true);

      myState.solvedCount = QUIZ_SPOTS.filter(s => s.solved).length;
      syncProgressToServer();

      if (myState.solvedCount === QUIZ_SPOTS.length) {
        showBanner('🎉 ✔ 恭喜全部 5 題數學挑戰完成！', '#16a34a', 3500);
      } else {
        showBanner(`✔ 答對了！進度 ${myState.solvedCount} / ${QUIZ_SPOTS.length}`, '#16a34a', 1800);
      }
    } else {
      // 答錯：顯示打叉符號，設為冷卻直到離開光圈再走回來
      spot.tried = true;
      spot.cooldown = true;
      showBanner('✘ 答錯囉！請先離開光圈再重新挑戰', '#dc2626', 2200);
    }
  }

  // 同步答題進度到全班共用伺服器
  function syncProgressToServer() {
    if (window.MP && typeof MP.progress === 'function') {
      MP.progress(myState.solvedCount, myState.firstTryCount);
    }
  }

  // 渲染右上角排行榜
  function renderLeaderboard(list) {
    const ul = document.getElementById('rank-list');
    const countEl = document.getElementById('online-count');
    if (!Array.isArray(list)) return;
    countEl.textContent = `線上 ${list.length} 人`;
    ul.innerHTML = '';

    list.forEach((item, i) => {
      const li = document.createElement('li');
      if (item.id === myState.id) li.className = 'me';
      const badge = item.done ? `🏅 第${item.rank || i + 1}名` : `${item.n || 0}/5 題`;
      li.innerHTML = `<span>${i + 1}. ${item.name}</span><span>${badge}</span>`;
      ul.appendChild(li);
    });
  }

  // 新增聊天室訊息
  function appendChat(msg) {
    const box = document.getElementById('chat-messages');
    const div = document.createElement('div');
    if (msg.sys) {
      div.className = 'chat-sys';
      div.textContent = msg.text;
    } else {
      div.textContent = `${msg.name}：${msg.text}`;
      if (msg.id === myState.id) {
        myState.chatBubble = msg.text;
        myState.chatTimer = 5;
      } else if (remotePlayers.has(msg.id)) {
        const rp = remotePlayers.get(msg.id);
        rp.chatBubble = msg.text;
        rp.chatTimer = 5;
      }
    }
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  // 初始化多人連線（使用老師伺服器主機 https://cfchen58.synology.me:3443 與 mp.js）
  function setupMultiplayer() {
    const statusEl = document.getElementById('conn-status');
    if (!window.MP) {
      statusEl.textContent = '離線單機練習模式';
      return;
    }

    // 連線到全班共用伺服器
    if (typeof MP.connect === 'function') {
      MP.connect({
        serverUrl: SERVER_URL,
        room: ROOM,
        name: myState.name,
        look: 0,
        meta: {
          shirtColor: myState.shirtColor,
          hairColor: myState.hairColor,
          hasHat: myState.hasHat,
          hasBag: myState.hasBag,
          hasPet: myState.hasPet
        }
      });
    }

    if (typeof MP.on === 'function') {
      MP.on('welcome', (d) => {
        if (d && d.id) myState.id = d.id;
        statusEl.textContent = '已連上全班共用伺服器';
        if (Array.isArray(d.history)) d.history.forEach(appendChat);
      });

      MP.on('players', (list) => {
        if (!Array.isArray(list)) return;
        const activeIds = new Set();
        list.forEach(p => {
          if (!p || p.id === myState.id) return;
          activeIds.add(p.id);
          if (!remotePlayers.has(p.id)) {
            const meta = p.meta || {};
            const rig = createCharacterRig({
              shirtColor: meta.shirtColor || '#38bdf8',
              hairColor: meta.hairColor || '#1e293b',
              hasHat: meta.hasHat !== false,
              hasBag: Boolean(meta.hasBag),
              hasPet: Boolean(meta.hasPet)
            });
            rig.root.position.set(p.x || 0, 0, p.z || 0);
            island.scene.add(rig.root);
            remotePlayers.set(p.id, {
              rig,
              targetX: p.x || 0,
              targetZ: p.z || 0,
              targetRotY: p.r || 0,
              name: p.name || '同學',
              solved: p.n || 0,
              walkPhase: 0,
              chatBubble: '',
              chatTimer: 0
            });
          } else {
            const rp = remotePlayers.get(p.id);
            rp.targetX = p.x ?? rp.targetX;
            rp.targetZ = p.z ?? rp.targetZ;
            rp.targetRotY = p.r ?? rp.targetRotY;
            rp.name = p.name || rp.name;
            rp.solved = p.n ?? rp.solved;
          }
        });

        // 移除已離線的玩家
        for (const [id, rp] of remotePlayers.entries()) {
          if (!activeIds.has(id)) {
            island.scene.remove(rp.rig.root);
            remotePlayers.delete(id);
          }
        }
      });

      MP.on('rank', renderLeaderboard);
      MP.on('chat', appendChat);
      MP.on('newRound', () => {
        QUIZ_SPOTS.forEach((s, i) => {
          s.solved = false;
          s.tried = false;
          s.cooldown = false;
          island.setStampSolved(i, false);
        });
        myState.solvedCount = 0;
        myState.firstTryCount = 0;
        showBanner('🔄 老師開啟了新的一局！', '#2563eb', 2500);
      });
    }
  }

  // p5.js setup
  p.setup = () => {
    const cnv = p.createCanvas(window.innerWidth, window.innerHeight);
    cnv.parent('p5-overlay');
    p.textFont('Microsoft JhengHei');

    // 建立 3D 場景與 5 個數學光圈
    island = new IslandScene(document.getElementById('canvas-container'));
    island.createStampCircles(QUIZ_SPOTS);

    // 綁定角色客製化切換按鈕
    const toggleMap = [
      { id: 'btn-hat', key: 'hasHat' },
      { id: 'btn-bag', key: 'hasBag' },
      { id: 'btn-pet', key: 'hasPet' }
    ];
    toggleMap.forEach(({ id, key }) => {
      const btn = document.getElementById(id);
      btn.onclick = () => {
        myState[key] = !myState[key];
        btn.classList.toggle('active', myState[key]);
      };
    });

    // 按下「進入島嶼小鎮」按鈕
    document.getElementById('start-btn').onclick = () => {
      const rawName = document.getElementById('player-name').value.trim();
      myState.name = rawName.slice(0, 12) || '快樂小旅人';
      myState.shirtColor = document.getElementById('shirt-color').value;
      myState.hairColor = document.getElementById('hair-color').value;

      playerRig = createCharacterRig(myState);
      playerRig.root.position.set(myState.x, 0, myState.z);
      island.scene.add(playerRig.root);

      document.getElementById('login-modal').style.display = 'none';
      started = true;
      setupMultiplayer();
      renderLeaderboard([{ id: myState.id, name: myState.name, n: 0, done: false }]);
    };

    // 關閉數學題目視窗
    document.getElementById('quiz-close').onclick = () => {
      document.getElementById('quiz-modal').style.display = 'none';
      if (activeQuizIndex >= 0) {
        QUIZ_SPOTS[activeQuizIndex].cooldown = true;
        activeQuizIndex = -1;
      }
    };

    // 網址帶有 ?teacher=密碼 時顯示開新一局按鈕
    const params = new URLSearchParams(window.location.search);
    const teacherKey = params.get('teacher');
    if (teacherKey) {
      const resetBtn = document.getElementById('reset-round-btn');
      resetBtn.style.display = 'block';
      resetBtn.onclick = () => {
        if (window.MP && typeof MP.send === 'function') {
          MP.send('reset', teacherKey);
        }
      };
    }

    // 聊天室送出與 Enter 快捷鍵
    const chatInput = document.getElementById('chat-input');
    document.getElementById('chat-form').onsubmit = (e) => {
      e.preventDefault();
      const txt = chatInput.value.trim();
      if (!txt) return;
      if (window.MP && typeof MP.chat === 'function') {
        MP.chat(txt);
      } else {
        appendChat({ id: myState.id, name: myState.name, text: txt });
      }
      chatInput.value = '';
      chatInput.blur();
    };

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && document.activeElement !== chatInput && started) {
        e.preventDefault();
        chatInput.focus();
      } else if (e.key === 'Escape' && document.activeElement === chatInput) {
        chatInput.blur();
      }
    });

    // 滑鼠控制：左鍵拖曳旋轉攝影機與上下調整俯視角（15° ~ 50°）、點擊地面移動
    const domEl = island.renderer.domElement;
    domEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      isDragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      dragDistance = 0;
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      dragDistance += Math.hypot(dx, dy);
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;

      // 左右拖曳旋轉方位角
      island.camYaw -= dx * 0.0065;
      // 上下拖曳調整俯視角，嚴格限制在 15 度到 50 度之間
      const minPitch = THREE.MathUtils.degToRad(15);
      const maxPitch = THREE.MathUtils.degToRad(50);
      island.camPitch = THREE.MathUtils.clamp(island.camPitch + dy * 0.005, minPitch, maxPitch);
    });

    window.addEventListener('mouseup', (e) => {
      if (!isDragging) return;
      isDragging = false;
      // 若滑鼠幾乎沒拖曳（視為點擊），執行 Raycaster 點擊地面或白色標籤移動
      if (started && dragDistance < 6 && activeQuizIndex === -1) {
        handleCanvasClick(e.clientX, e.clientY);
      }
    });

    // 滾輪改變 viewSize 縮放
    domEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      island.viewSize = THREE.MathUtils.clamp(island.viewSize + e.deltaY * 0.015, 11, 44);
    }, { passive: false });
  };

  // 處理點擊事件：先檢查是否點到 p5 白色膠囊標籤，否則用 Raycaster 偵測地面
  function handleCanvasClick(mx, my) {
    for (const hb of labelHitboxes) {
      if (mx >= hb.x - hb.w / 2 && mx <= hb.x + hb.w / 2 && my >= hb.y - hb.h / 2 && my <= hb.y + hb.h / 2) {
        const spot = QUIZ_SPOTS[hb.index];
        myState.targetPos = new THREE.Vector3(spot.x, 0, spot.z);
        return;
      }
    }

    mouseNDC.x = (mx / window.innerWidth) * 2 - 1;
    mouseNDC.y = -(my / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouseNDC, island.camera);
    const hits = raycaster.intersectObjects(island.groundMeshes);
    if (hits.length > 0) {
      const pt = hits[0].point;
      myState.targetPos = new THREE.Vector3(pt.x, 0, pt.z);
    }
  }

  // 每 0.1 秒傳送自己位置給伺服器
  let netTimer = 0;

  // p5.js 主繪圖迴圈
  p.draw = () => {
    p.clear();
    const dt = Math.min(p.deltaTime / 1000, 0.05);

    if (started && playerRig) {
      let moveX = 0;
      let moveZ = 0;

      // 1. 鍵盤方向鍵 / WASD 移動（依斜視攝影機方位角換算方向）
      const chatting = document.activeElement === document.getElementById('chat-input');
      if (!chatting && activeQuizIndex === -1) {
        let forward = 0;
        let right = 0;
        if (p.keyIsDown(p.UP_ARROW) || p.keyIsDown(87)) forward += 1;
        if (p.keyIsDown(p.DOWN_ARROW) || p.keyIsDown(83)) forward -= 1;
        if (p.keyIsDown(p.LEFT_ARROW) || p.keyIsDown(65)) right -= 1;
        if (p.keyIsDown(p.RIGHT_ARROW) || p.keyIsDown(68)) right += 1;

        if (forward !== 0 || right !== 0) {
          myState.targetPos = null; // 按方向鍵時取消滑鼠自動尋路
          const sinY = Math.sin(island.camYaw);
          const cosY = Math.cos(island.camYaw);
          // 攝影機前向量 (-sinY, -cosY) 與右向量 (cosY, -sinY)
          moveX = -sinY * forward + cosY * right;
          moveZ = -cosY * forward - sinY * right;
          const len = Math.hypot(moveX, moveZ);
          moveX /= len;
          moveZ /= len;
        }
      }

      // 2. 若沒有按方向鍵，則朝滑鼠點擊的目標點前進
      if (moveX === 0 && moveZ === 0 && myState.targetPos && activeQuizIndex === -1) {
        const dx = myState.targetPos.x - myState.x;
        const dz = myState.targetPos.z - myState.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.18) {
          moveX = dx / dist;
          moveZ = dz / dist;
        } else {
          myState.targetPos = null;
        }
      }

      // 3. 執行帶碰撞滑行的移動與角色轉向
      const speed = 5.6;
      let isMoving = false;
      if (moveX !== 0 || moveZ !== 0) {
        isMoving = moveWithSlide(moveX * speed * dt, moveZ * speed * dt);
        const targetAngle = Math.atan2(moveX, moveZ);
        let diff = targetAngle - myState.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        myState.rotY += diff * 0.22;
      }

      playerRig.root.position.set(myState.x, 0, myState.z);
      playerRig.root.rotation.y = myState.rotY;
      animateRig(playerRig, isMoving, dt, myState);

      // 4. 檢查是否走進 5 個數學答題光圈
      QUIZ_SPOTS.forEach((spot, idx) => {
        const d = Math.hypot(myState.x - spot.x, myState.z - spot.z);
        if (d < 1.15) {
          if (!spot.solved && !spot.cooldown && activeQuizIndex === -1) {
            openQuizModal(idx);
          }
        } else if (d > 1.55) {
          // 離開圓圈後解除答錯冷卻，走回來可重新出題
          spot.cooldown = false;
        }
      });

      // 5. 平滑更新其他連線同學的位置與動作
      remotePlayers.forEach(rp => {
        const dx = rp.targetX - rp.rig.root.position.x;
        const dz = rp.targetZ - rp.rig.root.position.z;
        const moving = Math.hypot(dx, dz) > 0.03;
        rp.rig.root.position.x += dx * 0.2;
        rp.rig.root.position.z += dz * 0.2;
        rp.rig.root.rotation.y += (rp.targetRotY - rp.rig.root.rotation.y) * 0.2;
        animateRig(rp.rig, moving, dt, rp);
        if (rp.chatTimer > 0) rp.chatTimer -= dt;
      });

      if (myState.chatTimer > 0) myState.chatTimer -= dt;

      // 6. 定時發送位置給伺服器
      netTimer += dt;
      if (netTimer >= 0.1) {
        netTimer = 0;
        if (window.MP && typeof MP.move === 'function') {
          MP.move(myState.x, myState.z, myState.rotY);
        }
      }
    }

    // 更新 3D 場景並渲染
    const focusVec = started ? new THREE.Vector3(myState.x, 0, myState.z) : new THREE.Vector3(-4, 0, 2);
    island.update(dt, focusVec);
    island.renderer.render(island.scene, island.camera);

    // 7. 使用 p5.js 繪製 2D 覆蓋介面（白色膠囊標籤、頭頂暱稱與對話泡泡、左上角打勾進度）
    drawOverlayUI();
  };

  function drawOverlayUI() {
    labelHitboxes = [];

    // (A) 繪製 5 個答題點的白色膠囊標籤（編號＋名稱）
    QUIZ_SPOTS.forEach((spot, idx) => {
      const scr = island.worldToScreen(new THREE.Vector3(spot.x, 1.55, spot.z));
      if (!scr) return;

      const labelText = spot.solved ? `✔ ${spot.title}` : spot.title;
      p.textSize(13);
      p.textStyle(p.BOLD);
      const tw = p.textWidth(labelText) + 26;
      const th = 28;

      p.push();
      p.rectMode(p.CENTER);
      p.stroke(spot.solved ? '#16a34a' : '#f97316');
      p.strokeWeight(2);
      p.fill(spot.solved ? '#dcfce7' : '#ffffff');
      p.rect(scr.x, scr.y, tw, th, 14);

      p.noStroke();
      p.fill(spot.solved ? '#15803d' : '#1e293b');
      p.textAlign(p.CENTER, p.CENTER);
      p.text(labelText, scr.x, scr.y + 1);
      p.pop();

      labelHitboxes.push({ index: idx, x: scr.x, y: scr.y, w: tw, h: th });
    });

    // (B) 繪製自己與其他同學頭上的暱稱、答對題數與聊天泡泡
    const drawPlayerTag = (x, z, name, solved, bubble, isMe) => {
      const scr = island.worldToScreen(new THREE.Vector3(x, 1.85, z));
      if (!scr) return;

      const tag = `${name} (${solved}/5)`;
      p.textSize(12);
      const tw = p.textWidth(tag) + 16;

      p.push();
      p.rectMode(p.CENTER);
      p.noStroke();
      p.fill(isMe ? 'rgba(37, 99, 235, 0.88)' : 'rgba(15, 23, 42, 0.78)');
      p.rect(scr.x, scr.y, tw, 22, 11);
      p.fill(255);
      p.textAlign(p.CENTER, p.CENTER);
      p.text(tag, scr.x, scr.y + 1);

      if (bubble) {
        const bw = p.textWidth(bubble) + 18;
        p.fill(255);
        p.stroke(203, 213, 225);
        p.strokeWeight(1.5);
        p.rect(scr.x, scr.y - 28, bw, 24, 10);
        p.noStroke();
        p.fill(30, 41, 59);
        p.text(bubble, scr.x, scr.y - 27);
      }
      p.pop();
    };

    if (started) {
      drawPlayerTag(
        myState.x, myState.z, myState.name, myState.solvedCount,
        myState.chatTimer > 0 ? myState.chatBubble : '', true
      );
      remotePlayers.forEach(rp => {
        drawPlayerTag(
          rp.rig.root.position.x, rp.rig.root.position.z, rp.name, rp.solved,
          rp.chatTimer > 0 ? rp.chatBubble : '', false
        );
      });

      // (C) 左上角顯示數學答題打勾進度卡片
      p.push();
      p.fill(255, 255, 255, 235);
      p.noStroke();
      p.rect(14, 14, 230, 82, 16);

      p.fill('#1e3a8a');
      p.textSize(15);
      p.textStyle(p.BOLD);
      p.textAlign(p.LEFT, p.TOP);
      p.text(`📐 數學闖關進度：${myState.solvedCount} / ${QUIZ_SPOTS.length}`, 28, 26);

      // 繪製 5 個打勾圓圈指示器
      QUIZ_SPOTS.forEach((s, i) => {
        const cx = 42 + i * 40;
        const cy = 66;
        p.stroke(s.solved ? '#16a34a' : '#f97316');
        p.strokeWeight(2);
        p.fill(s.solved ? '#22c55e' : '#fff7ed');
        p.circle(cx, cy, 26);

        p.noStroke();
        p.fill(s.solved ? '#ffffff' : '#c2410c');
        p.textSize(13);
        p.textAlign(p.CENTER, p.CENTER);
        p.text(s.solved ? '✔' : `${i + 1}`, cx, cy + 1);
      });
      p.pop();
    }
  }

  p.windowResized = () => {
    p.resizeCanvas(window.innerWidth, window.innerHeight);
    if (island) island.onResize();
  };
});