/* LED 프로파일 램프 — 03 SPATIAL RENDER 칸 스크롤(휠·드래그) 조립 애니메이션
   단위 1 = 1 mm. Three.js r150 UMD 필요. */
(function () {
  "use strict";
  const host = document.getElementById("lamp3d");
  if (!host || !window.THREE) return;
  const T = THREE;

  /* ---------- 설정값 ---------- */
  const CFG = {
    W: 130, // 랜턴 외곽 폭(정사각, 2020 프로파일 바깥면 기준)
    Y0: 90, // 랜턴 바닥 높이
    H: 260, // 랜턴 높이
    LED_PER_FACE: 12, // 4면 × 12 = 48구
    LED_PITCH: 1000 / 60, // 60개/m
    LED_Y0: 120, // 스트립 시작 높이
    PLATE_R: 125, // 상판 반지름 (지름 250)
    PLATE_T: 3, // 상판 두께
    WARM: new T.Color(1.0, 0.72, 0.42),
    // 카메라 키프레임 [진행도, 방위각°(+z에서 +x 쪽), 고도각°]
    CAM: [
      [0.0, -42, 34],
      [0.35, -18, 22],
      [0.68, 16, 15],
      [1.0, 30, 12],
    ],
    WHEEL_RANGE: 2400, // 휠 delta 누적 이만큼이면 0→1
    DRAG_RANGE: 520, // 드래그 px 이만큼이면 0→1
  };
  const C = CFG.W / 2 - 10; // 프로파일 중심선 오프셋 (55)
  const Y1 = CFG.Y0 + CFG.H; // 350, 프레임 윗면 = 상판 아랫면
  const IN = C - 10; // 기둥 안쪽 면까지 (45)
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 렌더러 ---------- */
  const canvas = host.querySelector(".lamp3d__canvas");
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch (e) {
    return; // WebGL 불가 → 기존 이미지 유지
  }
  host.classList.add("is-3d");
  // 휴대폰처럼 화면이 좁으면 그리는 양을 줄임
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 2));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  // 장면 색은 전부 디자인 시스템 CSS 토큰(--scene-*)에서 읽음
  const css = getComputedStyle(host);
  const token = (name, fallback) => {
    const v = css.getPropertyValue(name).trim();
    try { return new T.Color(v || fallback); } catch (e) { return new T.Color(fallback); }
  };
  const SCENE_BG = token("--scene-bg", "#e4e4e7");
  const SCENE_GRID = token("--scene-grid", "#ffffff");
  const SCENE_ENV = token("--scene-env", "#e4e4e7");
  const SOFTBOX = token("--scene-softbox", "#ffffff");
  const LIGHT_KEY = token("--scene-light-key", "#ffffff");
  const LIGHT_RIM = token("--scene-light-rim", "#f6f6f6");
  const LIGHT_GROUND = token("--scene-light-ground", "#686669");
  const SIGNAL = token("--scene-signal", "#e3ee06");
  const SIGNAL_SOFT = token("--scene-signal-soft", "#f0f49b");
  const CABLE = token("--scene-cable", "#09090b");
  CFG.WARM = SIGNAL_SOFT.clone();
  renderer.setClearColor(SCENE_BG, 1);

  const scene = new T.Scene();
  // 화면 출력은 sRGB로 바뀌므로 안개와 그리드에는 선형 값을 줘야 바탕색(clear color)과 같은 색으로 보인다
  const SCENE_BG_LIN = SCENE_BG.clone().convertSRGBToLinear();
  scene.fog = new T.Fog(SCENE_BG_LIN, 1000, 3000);
  const camera = new T.PerspectiveCamera(28, 1, 5, 20000);

  /* ---------- 유틸 ---------- */
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const seg = (p, a, b) => {
    const t = clamp((p - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const UP = V(0, 1, 0);

  /* ---------- 환경맵: three.js RoomEnvironment (model-viewer 방 장면) ----------
     크롬은 비칠 게 있어야 보인다. 흰 조명 상자가 있는 회색 방을 작은 큐브맵에 한 번 그려 PMREM으로 굽는다.
     화면에 그려지는 색이 아니라 반사에만 쓰는 흑백 빛이라 토큰 규칙의 예외. 폰은 큐브 한 면 32px, 넓은 화면은 64px.
     (r150의 fromScene은 256px로 고정이라, 작은 큐브를 먼저 그리고 fromCubemap으로 넘긴다) */
  function roomScene() {
    const s = new T.Scene();
    const geo = new T.BoxGeometry();
    geo.deleteAttribute("uv");
    // 벽과 상자는 어둡게: 검정 배경에서 크롬에 조명 상자만 밝은 띠로 또렷하게 비치도록
    const wall = new T.MeshStandardMaterial({ side: T.BackSide });
    wall.color.setScalar(0.06);
    const boxM = new T.MeshStandardMaterial();
    boxM.color.setScalar(0.06);
    const light = new T.PointLight(0xffffff, 5.0, 28, 2);
    light.position.set(0.418, 16.199, 0.3);
    s.add(light);
    const box = (m, p, r, sc) => {
      const b = new T.Mesh(geo, m);
      b.position.set(p[0], p[1], p[2]);
      b.rotation.set(0, r, 0);
      b.scale.set(sc[0], sc[1], sc[2]);
      s.add(b);
    };
    box(wall, [-0.757, 13.219, 0.717], 0, [31.713, 28.305, 28.591]);
    box(boxM, [-10.906, 2.009, 1.846], -0.195, [2.328, 7.905, 4.651]);
    box(boxM, [-5.607, -0.754, -0.758], 0.994, [1.97, 1.534, 3.955]);
    box(boxM, [6.167, 0.857, 7.803], 0.561, [3.927, 6.285, 3.687]);
    box(boxM, [-2.017, 0.018, 6.124], 0.333, [2.002, 4.566, 2.064]);
    box(boxM, [2.291, -0.756, -2.621], -0.286, [1.546, 1.552, 1.496]);
    box(boxM, [-2.193, -0.369, -5.547], 0.516, [3.875, 3.487, 2.986]);
    const lamp = (k) => {
      const m = new T.MeshBasicMaterial();
      m.color.setScalar(k);
      return m;
    };
    box(lamp(50), [-16.116, 14.37, 8.208], 0, [0.1, 2.428, 2.739]);
    box(lamp(50), [-16.109, 18.021, -8.207], 0, [0.1, 2.425, 2.751]);
    box(lamp(17), [14.904, 12.198, -1.832], 0, [0.15, 4.265, 6.331]);
    box(lamp(43), [-0.462, 8.89, 14.52], 0, [4.38, 5.441, 0.088]);
    box(lamp(20), [3.235, 11.486, -12.541], 0, [2.5, 2.0, 0.1]);
    box(lamp(100), [0, 20, 0], 0, [1.0, 0.1, 1.0]);
    // 크롬 사진 스튜디오처럼 둘레에 세로로 긴 흰 조명 띠 6개: 램프와 원판이 돌면 반사 띠가 면을 따라 흐른다
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      box(lamp(i % 2 ? 24 : 48), [Math.sin(a) * 13, 6, Math.cos(a) * 13], a, [i % 2 ? 0.5 : 1.1, 22, 0.1]);
    }
    // 발밑의 밝은 바닥 판: 세운 면에 아래는 밝고 위는 어두운 지평선 띠가 생겨 크롬으로 읽힌다
    box(lamp(0.6), [0, -0.9, 0], 0, [2.6, 0.05, 2.6]);
    return s;
  }
  function makeEnv() {
    const size = innerWidth < 768 ? 32 : 64;
    const room = roomScene();
    const cubeRT = new T.WebGLCubeRenderTarget(size, { type: T.HalfFloatType });
    const cubeCam = new T.CubeCamera(0.1, 100, cubeRT);
    const tm = renderer.toneMapping;
    renderer.toneMapping = T.NoToneMapping;
    cubeCam.update(renderer, room);
    renderer.toneMapping = tm;
    const pm = new T.PMREMGenerator(renderer);
    const tex = pm.fromCubemap(cubeRT.texture).texture;
    pm.dispose();
    cubeRT.dispose();
    room.traverse((o) => o.isMesh && o.material.dispose());
    return tex;
  }
  scene.environment = makeEnv();

  /* ---------- 텍스처 ---------- */
  function glowTex() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.18, "rgba(255,255,255,0.55)");
    r.addColorStop(0.5, "rgba(255,255,255,0.12)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  }
  // 디퓨저 발광 맵: LED가 있는 세로 띠(가로 위치 uc)가 밝다. 패널 아래 y0, 높이 h (mm)
  function diffuserTex(uc, y0, h) {
    const w = 64,
      hh = 256;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = hh;
    const g = c.getContext("2d");
    const img = g.createImageData(w, hh);
    const v0 = (CFG.LED_Y0 - y0) / h; // LED 시작(아래 기준)
    const v1 = v0 + (CFG.LED_PER_FACE * CFG.LED_PITCH) / h;
    for (let y = 0; y < hh; y++) {
      const v = 1 - y / (hh - 1); // 캔버스 위 = 패널 위
      const dv = v < v0 ? (v0 - v) / 0.12 : v > v1 ? (v - v1) / 0.12 : 0;
      const fy = Math.exp(-dv * dv * 2);
      for (let x = 0; x < w; x++) {
        const u = (x / (w - 1) - uc) / 0.28;
        const f = (Math.exp(-u * u) * 0.85 + 0.15) * fy;
        const k = Math.round(255 * clamp(f));
        const i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = k;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding;
    return t;
  }

  /* ---------- 재질 ---------- */
  const M = {
    // 알루미늄 프로파일: 거울이 아니라 은색 바탕에 반짝임이 강한 금속. 거칠기를 조금 둬 바탕이 은색으로 차고,
    // 환경의 밝은 띠는 세게 받아 둥근 모서리와 슬롯 경사면에 하이라이트가 또렷하게 맺힌다
    alu: new T.MeshStandardMaterial({ color: 0xd2d5da, metalness: 1, roughness: 0.12, envMapIntensity: 0.9 }),
    bracket: new T.MeshStandardMaterial({ color: 0xb9b4aa, metalness: 0.85, roughness: 0.42 }),
    bracketDark: new T.MeshStandardMaterial({ color: 0x4a4a4c, metalness: 0.6, roughness: 0.55 }),
    // 볼트: 크롬
    bolt: new T.MeshStandardMaterial({ color: 0xd2d5da, metalness: 1, roughness: 0.05 }),
    pcb: new T.MeshStandardMaterial({ color: 0x111214, metalness: 0, roughness: 0.5 }),
    ledBody: new T.MeshStandardMaterial({ color: 0xf2f0ea, metalness: 0, roughness: 0.6 }),
    ledLens: new T.MeshBasicMaterial({ color: 0xffffff }),
    cable: new T.MeshStandardMaterial({ color: CABLE, metalness: 0, roughness: 0.55 }),
    // 4면 광확산 아크릴 (반투명 흰색, 프레임 홈에 끼움). LED는 판 가운데 뒤
    diffuser: new T.MeshStandardMaterial({
      color: 0xf3f3f1,
      metalness: 0,
      roughness: 0.85,
      envMapIntensity: 0.5,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      side: T.DoubleSide,
      emissive: SIGNAL_SOFT,
      emissiveMap: diffuserTex(0.5, CFG.Y0 + 16, CFG.H - 32),
      emissiveIntensity: 0,
    }),
    // 상판: 광확산 패널과 같은 불투명한 우윳빛 아크릴 (색, 거칠기, 반사 세기는 패널과 같고 비치지 않는다).
    // 검정 배경에서 묻히지 않게 판 자체 색으로 은은하게 밝힌다 (새 색 없음)
    plate: new T.MeshStandardMaterial({
      color: 0xf3f3f1,
      metalness: 0,
      roughness: 0.85,
      envMapIntensity: 0.5,
      emissive: 0xf3f3f1,
      emissiveIntensity: 0.1,
    }),
    // 별 구멍 속: 처음부터 끝까지 신호색(--scene-signal) 면. 빛 번짐 없음
    starHole: new T.MeshBasicMaterial({ color: SIGNAL.clone().convertSRGBToLinear(), side: T.DoubleSide, toneMapped: false }),
  };

  /* ---------- 조명 ---------- */
  scene.add(new T.HemisphereLight(LIGHT_KEY, LIGHT_GROUND, 0.35));
  const key = new T.DirectionalLight(LIGHT_KEY, 1.1);
  key.position.set(-400, 900, 600);
  scene.add(key);
  const rim = new T.DirectionalLight(LIGHT_RIM, 0.6);
  rim.position.set(600, 300, -700);
  scene.add(rim);
  const lampLight = new T.PointLight(SIGNAL_SOFT, 0, 560, 1);
  lampLight.position.set(0, CFG.Y0 + CFG.H / 2, 0);
  scene.add(lampLight);

  /* ---------- 2020 프로파일 ---------- */
  function profile2020Shape() {
    const o = 3.1,
      w = 5.5,
      d1 = 1.8,
      d2 = 6.1;
    // 한 변: 둥근 바깥 모서리(반지름 1) → 슬롯 입구(폭 6.2) → 턱(두께 1.8) → 안쪽 폭 11 → 경사 바닥(깊이 6.1)
    const side = [
      [-10, 9],
      [-9.71, 9.71],
      [-9, 10],
      [-o, 10],
      [-o, 10 - d1],
      [-w, 10 - d1],
      [-w + 1.5, 10 - d2],
      [w - 1.5, 10 - d2],
      [w, 10 - d1],
      [o, 10 - d1],
      [o, 10],
    ];
    const pts = [];
    for (let k = 0; k < 4; k++) {
      const a = (-k * Math.PI) / 2,
        c = Math.cos(a),
        s = Math.sin(a);
      side.forEach(([x, y]) => pts.push(new T.Vector2(x * c - y * s, x * s + y * c)));
    }
    const sh = new T.Shape(pts);
    sh.holes.push(new T.Path().absarc(0, 0, 2.1, 0, Math.PI * 2));
    return sh;
  }
  const PROFILE = profile2020Shape();
  const geoCache = {};
  function profGeo(L, axis) {
    const k = L + axis;
    if (geoCache[k]) return geoCache[k];
    const g = new T.ExtrudeGeometry(PROFILE, { depth: L, bevelEnabled: false, curveSegments: 8 });
    g.translate(0, 0, -L / 2);
    if (axis === "x") g.rotateY(Math.PI / 2);
    else if (axis === "y") g.rotateX(-Math.PI / 2);
    return (geoCache[k] = g);
  }
  function profile(L, axis, pos) {
    const m = new T.Mesh(profGeo(L, axis), M.alu);
    m.position.copy(pos);
    return m;
  }

  /* ---------- 코너 브래킷 ----------
     로컬: 꼭짓점 원점, 다리 +X·+Y, 두께 방향은 -Z (0 ~ -d) */
  function bracket(L, d, mat) {
    const th = 3;
    const g = new T.Group();
    const legX = new T.Mesh(new T.BoxGeometry(L, th, d), mat);
    legX.position.set(L / 2, th / 2, -d / 2);
    const legY = new T.Mesh(new T.BoxGeometry(th, L, d), mat);
    legY.position.set(th / 2, L / 2, -d / 2);
    g.add(legX, legY);
    const tri = new T.Shape([new T.Vector2(th, th), new T.Vector2(L - 1, th), new T.Vector2(th, L - 1)]);
    const triG = new T.ExtrudeGeometry(tri, { depth: th, bevelEnabled: false });
    const cheek = new T.Mesh(triG, mat);
    cheek.position.z = -th;
    g.add(cheek);
    if (d >= 16) {
      const back = new T.Mesh(triG, mat);
      back.position.z = -d;
      g.add(back);
    }
    const r = d >= 16 ? 4.4 : 2.4;
    const boltG = new T.CylinderGeometry(r, r, 2.2, 16);
    const b1 = new T.Mesh(boltG, M.bolt);
    b1.position.set(L * 0.66, th + 1.1, -d / 2);
    const b2 = new T.Mesh(boltG, M.bolt);
    b2.rotation.z = Math.PI / 2;
    b2.position.set(th + 1.1, L * 0.66, -d / 2);
    g.add(b1, b2);
    return g;
  }
  // X축·Y축 방향과 바깥쪽(n)을 받아 배치. 오른손 좌표계가 되도록 X/Y를 바꿈
  function placeBracket(b, origin, X, Y, outward) {
    let x = X.clone(),
      y = Y.clone();
    let z = new T.Vector3().crossVectors(x, y);
    if (outward && z.dot(outward) < 0) {
      [x, y] = [y, x];
      z = new T.Vector3().crossVectors(x, y);
    }
    b.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
    b.position.copy(origin);
    return { z };
  }

  /* ---------- 부품 등록 ---------- */
  const root = new T.Group();
  scene.add(root);
  const parts = [];
  function addPart(obj, off, a, b) {
    root.add(obj);
    const ax = V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    parts.push({
      obj,
      home: obj.position.clone(),
      homeQ: obj.quaternion.clone(),
      off,
      a,
      b,
      ax,
      tilt: 0.12 + Math.random() * 0.14,
      ph: Math.random() * Math.PI * 2,
    });
  }

  // 1) 받침 십자
  addPart(profile(320, "x", V(0, 10, 0)), V(0, -120, 0), 0.1, 0.16);
  [-1, 1].forEach((s) => addPart(profile(150, "z", V(0, 10, s * 85)), V(0, 0, s * 170), 0.13, 0.2));
  // 2) 스파인 (받침 → 랜턴 안, 상판 아래 20mm에서 끝)
  const SPINE_TOP = Y1 - 20;
  addPart(profile(SPINE_TOP - 20, "y", V(0, (SPINE_TOP + 20) / 2, 0)), V(0, 260, 0), 0.17, 0.25);
  // 3) 받침 브래킷 4
  [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1)].forEach((dir) => {
    const b = bracket(28, 20, M.bracket);
    const { z } = placeBracket(b, V(0, 0, 0), dir, UP, null);
    b.position.copy(dir.clone().multiplyScalar(10)).add(V(0, 20, 0)).addScaledVector(z, 10);
    addPart(b, dir.clone().multiplyScalar(70).add(V(0, 50, 0)), 0.22, 0.28);
  });
  // 4) 랜턴 하단: 가로바 반쪽 2 (스파인 ↔ 레일) + 하단 레일 4 (기둥 사이)
  const halfBar = IN - 10;
  [-1, 1].forEach((s) => addPart(profile(halfBar, "x", V(s * (10 + halfBar / 2), CFG.Y0 + 10, 0)), V(s * 120, 0, 0), 0.24, 0.3));
  const FACES = [
    { n: V(0, 0, 1), t: V(1, 0, 0) },
    { n: V(0, 0, -1), t: V(-1, 0, 0) },
    { n: V(1, 0, 0), t: V(0, 0, -1) },
    { n: V(-1, 0, 0), t: V(0, 0, 1) },
  ];
  const railAxis = (f) => (Math.abs(f.n.z) > 0 ? "x" : "z");
  FACES.forEach((f) =>
    addPart(profile(2 * IN, railAxis(f), f.n.clone().multiplyScalar(C).setY(CFG.Y0 + 10)), f.n.clone().multiplyScalar(130), 0.25, 0.31)
  );
  // 5) 기둥 4 (130×130×260 프레임)
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].forEach(([sx, sz]) => addPart(profile(CFG.H, "y", V(sx * C, CFG.Y0 + CFG.H / 2, sz * C)), V(sx * 110, 170, sz * 110), 0.28, 0.35));
  // 면 브래킷 (다이캐스팅, 기둥 안쪽 모서리)
  function faceBrackets(top) {
    FACES.forEach((f) => {
      [-1, 1].forEach((sx) => {
        const b = bracket(34, 8, top ? M.bracketDark : M.bracket);
        const origin = f.n
          .clone()
          .multiplyScalar(C + 9.5)
          .addScaledVector(f.t, sx * IN)
          .setY(top ? Y1 - 20 : CFG.Y0 + 20);
        placeBracket(b, origin, f.t.clone().multiplyScalar(-sx), top ? UP.clone().negate() : UP.clone(), f.n);
        const off = f.n.clone().multiplyScalar(70).add(V(0, top ? 40 : -20, 0));
        addPart(b, off, top ? 0.53 : 0.32, top ? 0.58 : 0.37);
      });
    });
  }
  faceBrackets(false);

  // 6) LED 스트립 (스파인 4면 × 12구)
  const N = CFG.LED_PER_FACE * 4;
  const stripLen = CFG.LED_PER_FACE * CFG.LED_PITCH;
  const stripGeo = new T.BoxGeometry(10, stripLen, 0.4);
  stripGeo.translate(0, stripLen / 2, 0);
  const strips = [];
  const ledBodyIM = new T.InstancedMesh(new T.BoxGeometry(5, 5, 1.6), M.ledBody, N);
  const ledLensIM = new T.InstancedMesh(new T.CircleGeometry(1.7, 16), M.ledLens, N);
  const ledPos = []; // 발광 위치
  const ledFace = [];
  const ledIdx = [];
  const ledMat = []; // 기본 행렬
  const SPINE_FACES = [V(0, 0, 1), V(1, 0, 0), V(0, 0, -1), V(-1, 0, 0)];
  SPINE_FACES.forEach((n, fi) => {
    const q = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), n);
    const s = new T.Mesh(stripGeo, M.pcb);
    s.quaternion.copy(q);
    s.position.copy(n.clone().multiplyScalar(10.2)).setY(CFG.LED_Y0);
    s.scale.y = 0.0001;
    root.add(s);
    strips.push(s);
    for (let i = 0; i < CFG.LED_PER_FACE; i++) {
      const y = CFG.LED_Y0 + CFG.LED_PITCH * (i + 0.5);
      const pBody = n.clone().multiplyScalar(10.4 + 0.8).setY(y);
      const pLens = n.clone().multiplyScalar(10.4 + 1.62).setY(y);
      ledMat.push([pBody, pLens, q]);
      ledPos.push(n.clone().multiplyScalar(14).setY(y));
      ledFace.push(fi);
      ledIdx.push(i);
    }
  });
  ledLensIM.instanceColor = new T.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  root.add(ledBodyIM, ledLensIM);
  const _m = new T.Matrix4();
  const _s = new T.Vector3();
  function setLedVisible(k, vis) {
    const [pb, pl, q] = ledMat[k];
    _s.setScalar(vis ? 1 : 0.0001);
    ledBodyIM.setMatrixAt(k, _m.compose(pb, q, _s));
    ledLensIM.setMatrixAt(k, _m.compose(pl, q, _s));
  }

  // 빛 번짐 Points
  const glowGeo = new T.BufferGeometry();
  const gp = new Float32Array(N * 3),
    gcol = new Float32Array(N * 3);
  ledPos.forEach((p, k) => p.toArray(gp, k * 3));
  glowGeo.setAttribute("position", new T.BufferAttribute(gp, 3));
  glowGeo.setAttribute("color", new T.BufferAttribute(gcol, 3));
  const GLOW_MAP = glowTex();
  const glow = new T.Points(
    glowGeo,
    new T.PointsMaterial({
      size: 34,
      map: GLOW_MAP,
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  glow.renderOrder = 1; // 디퓨저보다 먼저: 판 너머로 번져 보이게
  root.add(glow);

  // 7) 광확산 패널 4면: 프레임 홈에 끼우는 반투명 흰색 아크릴, 아래 두 모서리 45° 34mm 컷 (브래킷 자리)
  {
    const pw = 2 * C - 12,
      ph = CFG.H - 32,
      cut = 34;
    const sh = new T.Shape([
      new T.Vector2(-pw / 2 + cut, 0),
      new T.Vector2(pw / 2 - cut, 0),
      new T.Vector2(pw / 2, cut),
      new T.Vector2(pw / 2, ph),
      new T.Vector2(-pw / 2, ph),
      new T.Vector2(-pw / 2, cut),
    ]);
    const g = new T.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: false });
    g.translate(0, 0, -1.5);
    const pos = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / pw + 0.5, pos.getY(i) / ph);
    FACES.forEach((f) => {
      const m = new T.Mesh(g, M.diffuser);
      m.quaternion.setFromUnitVectors(V(0, 0, 1), f.n);
      m.position.copy(f.n.clone().multiplyScalar(C)).setY(CFG.Y0 + 16);
      m.renderOrder = 2;
      addPart(m, V(0, 300, 0), 0.45, 0.52);
    });
  }
  // 8) 상단 레일 4 + 상단 브래킷
  FACES.forEach((f) =>
    addPart(profile(2 * IN, railAxis(f), f.n.clone().multiplyScalar(C).setY(Y1 - 10)), f.n.clone().multiplyScalar(110).add(V(0, 120, 0)), 0.5, 0.56)
  );
  faceBrackets(true);

  // 9) 상판: 지름 250 두께 3 원판. 별 구멍 41개와 볼트 구멍 4개는
  //    커팅 파일 lantern_top_D250_sparkle22_h6.5.svg 그대로 (260×260 도면, 중심 130,130, 단위 mm)
  //    도면 (x, y) → 모델 (x − 130, z = y − 130)
  const SVG_C = 130;
  const STARS = [
    [47.5, [185, 157.5, 130, 102.5, 75]],
    [75, [212.5, 157.5, 130, 102.5, 47.5]],
    [102.5, [212.5, 185, 157.5, 130, 102.5, 75, 47.5]],
    [130, [212.5, 185, 157.5, 130, 102.5, 75, 47.5]],
    [157.5, [212.5, 185, 157.5, 130, 102.5, 75, 47.5]],
    [185, [212.5, 157.5, 130, 102.5, 47.5]],
    [212.5, [185, 157.5, 130, 102.5, 75]],
  ].flatMap(([x, ys]) => ys.map((y) => [x - SVG_C, y - SVG_C]));
  const BOLTS = [[75, 75], [185, 75], [75, 185], [185, 185]].map(([x, y]) => [x - SVG_C, y - SVG_C]);
  // 곡선 4꼭짓점 별: 꼭짓점 반지름 11, 오목한 곳 조절점 1.98 (도면의 Q 곡선 그대로)
  // 셰이프 좌표 (x, −z)로 그리고, 눕힐 때 −z가 다시 z가 된다
  function starPath(P, cx, cz) {
    const R = 11,
      k = 1.98,
      y = -cz;
    P.moveTo(cx, y - R);
    P.quadraticCurveTo(cx + k, y - k, cx + R, y);
    P.quadraticCurveTo(cx + k, y + k, cx, y + R);
    P.quadraticCurveTo(cx - k, y + k, cx - R, y);
    P.quadraticCurveTo(cx - k, y - k, cx, y - R);
    return P;
  }
  // 바깥 원은 점 160개로 (별 곡선 분할 수와 따로)
  const plateShape = new T.Shape(
    Array.from({ length: 160 }, (_, i) => new T.Vector2(CFG.PLATE_R * Math.cos((i / 160) * Math.PI * 2), CFG.PLATE_R * Math.sin((i / 160) * Math.PI * 2)))
  );
  STARS.forEach(([x, z]) => plateShape.holes.push(starPath(new T.Path(), x, z)));
  BOLTS.forEach(([x, z]) => plateShape.holes.push(new T.Path().absarc(x, -z, 3.25, 0, Math.PI * 2, true)));
  const plateGeo = new T.ExtrudeGeometry(plateShape, { depth: CFG.PLATE_T, bevelEnabled: false, curveSegments: 10 });
  plateGeo.rotateX(-Math.PI / 2); // 셰이프 (x, y) → 모델 (x, −y), 두께는 +y
  const plateGroup = new T.Group();
  plateGroup.position.y = Y1; // 기둥 윗면에 틈 없이 얹음
  plateGroup.add(new T.Mesh(plateGeo, M.plate));
  // 별 구멍 속: 두께 가운데에 별 모양 면. 불이 켜지면 빛 색으로
  // 별마다 따로 둔다: 소개 페이지에서 별이 하나씩 빠져나가면(star-fall.js) 그 자리는 빈 구멍이 된다
  const starFill = new T.Group();
  starFill.position.y = CFG.PLATE_T / 2;
  const starMeshes = STARS.map(([x, z]) => {
    const g = new T.ShapeGeometry(starPath(new T.Shape(), x, z), 10);
    g.rotateX(-Math.PI / 2);
    const m = new T.Mesh(g, M.starHole);
    starFill.add(m);
    return m;
  });
  plateGroup.add(starFill);
  // M5 둥근머리 볼트(머리 지름 9.5, 높이 2.75) + 와셔(바깥지름 10, 두께 1), 기둥 중심(±55) 위
  const headGeo = new T.LatheGeometry(
    [V(0, 0, 0), V(4.75, 0, 0), V(4.75, 0.6, 0), V(4.3, 1.7, 0), V(3.2, 2.4, 0), V(1.6, 2.7, 0), V(0, 2.75, 0)].map((v) => new T.Vector2(v.x, v.y)),
    24
  );
  const washerGeo = new T.CylinderGeometry(5, 5, 1, 24);
  BOLTS.forEach(([x, z]) => {
    const w = new T.Mesh(washerGeo, M.bolt);
    w.position.set(x, CFG.PLATE_T + 0.5, z);
    const h = new T.Mesh(headGeo, M.bolt);
    h.position.set(x, CFG.PLATE_T + 1, z);
    plateGroup.add(w, h);
  });
  addPart(plateGroup, V(0, 220, 0), 0.58, 0.64);

  // 10) 전원 케이블
  const cableCurve = new T.CatmullRomCurve3([
    V(0, CFG.LED_Y0 + 2, 11.8),
    V(0, CFG.LED_Y0 - 6, 12.2),
    V(0, 84, 16),
    V(-18, 58, 38),
    V(-46, 26, 66),
    V(-82, 4, 96),
    V(-150, 3.5, 124),
    V(-220, 3.5, 140),
    V(-280, 3.5, 148),
  ]);
  const CAB_SEG = 180,
    CAB_RAD = 10;
  const cable = new T.Mesh(new T.TubeGeometry(cableCurve, CAB_SEG, 2.4, CAB_RAD, false), M.cable);
  cable.geometry.setDrawRange(0, 0);
  root.add(cable);

  // 바닥 그리드
  const GRID_LIN = SCENE_GRID.clone().convertSRGBToLinear();
  const grid = new T.GridHelper(4000, 66, GRID_LIN, GRID_LIN);
  grid.material.transparent = true;
  grid.material.opacity = 0.7;
  scene.add(grid);

  /* ---------- 쇼케이스 (data-showcase) ----------
     완성되어 불이 켜진 램프 한 대. 회전은 바깥(hero-motion.js, GSAP)이 정한다.
     offset(램프 중심) > mouse(마우스 따라 기울기) > intro(처음 풀리는 자세) > spin(스크롤 한 바퀴) > root */
  const SHOW = host.hasAttribute("data-showcase");
  let plateHome = null;
  let showSphere = null,
    showFit = null;
  if (SHOW) {
    root.updateMatrixWorld(true);
    const b = new T.Box3();
    for (const pt of parts) b.expandByObject(pt.obj);
    showSphere = b.getBoundingSphere(new T.Sphere());
    // 맞춤 계산용: 끝 자세(정면, 한 바퀴 돈 뒤)의 실제 꼭짓점 (램프 중심 기준)
    showFit = [];
    const vtx = new T.Vector3();
    for (const pt of parts)
      pt.obj.traverse((o) => {
        const pos = o.isMesh && !o.isInstancedMesh && o.geometry.attributes.position;
        if (!pos) return;
        const step = Math.max(1, Math.floor(pos.count / 400));
        for (let i = 0; i < pos.count; i += step) showFit.push(vtx.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).sub(showSphere.center).clone());
      });
    // 맞춤 여유: 상판 위 30mm까지 화면 안에 (예전 빛 번짐 높이. 구도를 그대로 두려고 남긴다)
    STARS.forEach(([x, z]) => showFit.push(V(x, Y1 + CFG.PLATE_T + 30, z).sub(showSphere.center)));
    const offsetG = new T.Group(),
      mouseG = new T.Group(),
      introG = new T.Group(),
      spinG = new T.Group();
    scene.remove(root);
    offsetG.position.copy(showSphere.center);
    root.position.copy(showSphere.center).negate();
    offsetG.add(mouseG);
    mouseG.add(introG);
    introG.add(spinG);
    spinG.add(root);
    scene.add(offsetG);
    // view.rise 0→1: 화면 아래(윗부분만 보임)에서 가운데(전체가 보임)로 (CSS --lamp-shift/zoom → --lamp-shift-end/zoom-end)
    // 상판은 따로 움직인다: 처음엔 화면에 붙은 큰 원판(정면), plate.m 0→1에 따라 작아지며 누워
    // 램프 위 제자리(plateHome)로 온다. m=1이면 제자리와 똑같은 행렬이라 이음새가 없다.
    // plate.angle은 화면에서 도는 각도(도, CSS rotate와 같은 방향), cx·cy·r은 캔버스 기준 px
    plateHome = new T.Object3D();
    plateHome.position.copy(plateGroup.position);
    root.add(plateHome);
    scene.add(plateGroup);
    plateGroup.matrixAutoUpdate = false;
    M.plate.fog = false;
    M.starHole.fog = false;
    host.lampRig = {
      mouse: mouseG,
      intro: introG,
      spin: spinG,
      view: { rise: 0 },
      plate: { m: 1, angle: 0, cx: 0, cy: 0, r: 0 },
      size: showSphere.radius * 2,
      // 상판 별 (star-fall.js): 별 하나 숨기기, 화면(캔버스 px)에서의 자리와 모양
      stars: {
        count: STARS.length,
        hide(i, hidden) {
          if (starMeshes[i]) starMeshes[i].visible = !hidden;
        },
        // 중심(x, y)과 별의 가로축(ax, ay), 세로축(bx, by) 벡터. 별 꼭짓점 반지름(11mm)만큼의 길이
        project(i) {
          const s = STARS[i];
          if (!s) return null;
          plateGroup.updateMatrixWorld(true);
          const top = CFG.PLATE_T;
          const pt = (x, z) => {
            const v = V(x, top, z).applyMatrix4(plateGroup.matrixWorld).project(camera);
            return [((v.x + 1) / 2) * vw, ((1 - v.y) / 2) * vh];
          };
          const [cx, cy] = pt(s[0], s[1]);
          const [ax, ay] = pt(s[0] + 11, s[1]);
          const [bx, by] = pt(s[0], s[1] + 11);
          return { x: cx, y: cy, ax: ax - cx, ay: ay - cy, bx: bx - cx, by: by - cy };
        },
      },
    };
  }

  /* ---------- UI ---------- */
  const elBar = host.querySelector(".lamp3d__bar i");
  const elStage = host.querySelector(".lamp3d__stage");
  const elCoords = host.querySelector(".scene__coords");
  const STAGES = [
    [0.1, "01 / EXPLODED  —  SCROLL ▼"],
    [0.35, "02 / FRAME ASSEMBLY"],
    [0.55, "03 / LED STRIP + DIFFUSER"],
    [0.68, "04 / WIRING"],
    [1.01, "05 / POWER ON"],
  ];
  let lastStage = "";

  /* ---------- 입력: 휠 / 드래그 ---------- */
  let target = 0,
    cur = 0;
  const AUTO = host.hasAttribute("data-autoplay");
  // 쇼케이스는 회전을 바깥(hero-motion.js)이 정하므로 휠·드래그·키를 받지 않습니다 (페이지 스크롤을 막지 않게)
  const INPUT = !AUTO && !SHOW;
  let holdUntil = 0; // 사용자가 만지면 자동 재생을 잠시 멈춤
  if (INPUT) host.addEventListener(
    "wheel",
    (e) => {
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      if ((d > 0 && target >= 1) || (d < 0 && target <= 0)) return; // 끝이면 페이지로 넘김
      e.preventDefault();
      target = clamp(target + d / CFG.WHEEL_RANGE);
    },
    { passive: false }
  );
  let dragY = null;
  if (INPUT || AUTO) canvas.addEventListener("pointerdown", (e) => {
    dragY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    host.classList.add("is-drag");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (dragY === null) return;
    target = clamp(target - (e.clientY - dragY) / CFG.DRAG_RANGE);
    dragY = e.clientY;
    holdUntil = performance.now() + 4000;
  });
  const endDrag = () => {
    dragY = null;
    host.classList.remove("is-drag");
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  if (INPUT) host.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 0.04, ArrowRight: 0.04, ArrowUp: -0.04, ArrowLeft: -0.04, End: 1, Home: -1 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    target = clamp(target + step);
  });
  // 테스트·외부 제어용
  host.lampSetProgress = (v, instant) => {
    target = clamp(v);
    if (instant) cur = target;
  };

  /* ---------- 크기 ---------- */
  let vw = 1,
    vh = 1,
    shiftY = 0, // 쇼케이스: 램프를 화면 아래로 내리는 비율
    zoom = 1, // 쇼케이스: 확대
    framing = { s0: 0, s1: 0, z0: 1, z1: 1, m: 0, e0: 8, e1: 8 }; // 시작과 끝 (CSS에서 읽음). 확대가 "fit"이면 램프 높이에 맞춤
  function resize() {
    const r = host.getBoundingClientRect();
    vw = Math.max(1, Math.round(r.width));
    vh = Math.max(1, Math.round(r.height));
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    if (SHOW) {
      const cs = getComputedStyle(host);
      const num = (name, fallback) => {
        const v = parseFloat(cs.getPropertyValue(name));
        return Number.isFinite(v) ? v : fallback;
      };
      const zoomOf = (name, fallback) => (cs.getPropertyValue(name).trim() === "fit" ? "fit" : num(name, fallback));
      framing.s0 = num("--lamp-shift", 0);
      framing.z0 = zoomOf("--lamp-zoom", 1);
      framing.s1 = num("--lamp-shift-end", framing.s0);
      framing.z1 = cs.getPropertyValue("--lamp-zoom-end").trim() ? zoomOf("--lamp-zoom-end", 1) : framing.z0;
      framing.m = num("--lamp-margin", 0); // "fit"일 때 위아래 여백(px)
      framing.e0 = num("--lamp-angle", 8); // 카메라 고도(도), 시작과 끝
      framing.e1 = num("--lamp-angle-end", framing.e0);
    }
    camera.updateProjectionMatrix();
  }
  resize();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(host);
  else window.addEventListener("resize", resize);

  let visible = true;
  if (window.IntersectionObserver) {
    new IntersectionObserver((en) => (visible = en[0].isIntersecting), { rootMargin: "100px" }).observe(host);
  }

  /* ---------- 업데이트 ---------- */
  const _q = new T.Quaternion();
  const box = new T.Box3();
  const sph = new T.Sphere();
  const camC = V(0, 250, 0);
  let camR = 0;
  const ledCol = new T.Color();
  const tmpC = new T.Color();

  function camAngles(p) {
    const K = CFG.CAM;
    for (let i = 0; i < K.length - 1; i++) {
      if (p <= K[i + 1][0]) {
        const t = seg(p, K[i][0], K[i + 1][0]);
        return [K[i][1] + (K[i + 1][1] - K[i][1]) * t, K[i][2] + (K[i + 1][2] - K[i][2]) * t];
      }
    }
    return [K[K.length - 1][1], K[K.length - 1][2]];
  }

  /* fit: 정면에서 조금 위(고도 8°)로 볼 때 램프 전체(어느 방향으로 돌아도)가 화면 높이에서
     위아래 --lamp-margin만 남기고 꽉 차는 거리와, 위아래 가운데에 오게 하는 이동량 */
  let showEl = 8;
  const fitCache = new Map(); // 화면 크기·여백·고도별
  let ring = null;
  // 좌우 맞춤용: 점마다 (세로축에서 거리, 높이). 가까운 값은 하나로
  function fitRing() {
    if (ring) return ring;
    const seen = new Map();
    for (const q of showFit) {
      const r = Math.round(Math.hypot(q.x, q.z)),
        h = Math.round(q.y / 4) * 4;
      const k = h * 1000 + r;
      if (!seen.has(k)) seen.set(k, [r, h]);
    }
    return (ring = [...seen.values()]);
  }
  function fitView(hv, hh, elDeg) {
    const key = vw + "x" + vh + "/" + framing.m + "/" + elDeg;
    if (fitCache.has(key)) return fitCache.get(key);
    const el = T.MathUtils.degToRad(elDeg);
    const dir = V(0, Math.sin(el), Math.cos(el)); // 램프 중심에서 카메라 쪽
    const up = V(0, Math.cos(el), -Math.sin(el));
    const pts = showFit;
    const ndc = (D) => {
      let top = -Infinity,
        bot = Infinity;
      for (const q of pts) {
        const depth = D - q.dot(dir);
        const y = q.dot(up) / depth / Math.tan(hv);
        top = Math.max(top, y);
        bot = Math.min(bot, y);
      }
      return [top, bot];
    };
    const want = 2 * Math.max(0.1, 1 - (2 * framing.m) / vh); // NDC 높이 2 중 쓸 만큼
    let lo = showSphere.radius * 1.01 + 1,
      hi = 1e6;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      const [t, b] = ndc(mid);
      if (t - b > want) lo = mid;
      else hi = mid;
    }
    // 좌우: 램프가 세로축으로 돌므로 각 점이 어느 방향을 향해도 좌우 여백 안에 들어와야 한다
    const wantX = Math.max(0.1, 1 - (2 * framing.m) / vw);
    const tw = Math.tan(hv) * camera.aspect;
    const RING = fitRing();
    const wide = (D) => {
      let mx = 0;
      for (const [r, h] of RING)
        for (let a = 0; a < 24; a++) {
          const ph = (a / 24) * Math.PI * 2;
          const depth = D - (r * Math.cos(ph) * Math.cos(el) + h * Math.sin(el));
          mx = Math.max(mx, Math.abs(r * Math.sin(ph)) / depth / tw);
        }
      return mx;
    };
    if (wide(hi) > wantX) {
      lo = hi;
      let top = hi * 4;
      while (wide(top) > wantX) top *= 2;
      hi = top;
      for (let i = 0; i < 50; i++) {
        const mid = (lo + hi) / 2;
        if (wide(mid) > wantX) lo = mid;
        else hi = mid;
      }
    }
    const [t, b] = ndc(hi);
    const D = hi;
    const zoom = (camR * 1.03) / (Math.sin(Math.min(hv, hh)) * D);
    const res = { zoom, shift: (t + b) / 4 };
    if (fitCache.size > 40) fitCache.clear();
    fitCache.set(key, res);
    return res;
  }

  const _hc = V(0, 0, 0);
  const _bp = V(0, 0, 0),
    _hp = V(0, 0, 0),
    _hs = V(1, 1, 1),
    _bq = new T.Quaternion(),
    _hq = new T.Quaternion(),
    _qa = new T.Quaternion(),
    _mb = new T.Matrix4(),
    _X = V(1, 0, 0),
    _Z = V(0, 0, 1);
  function placePlate(dist) {
    const P = host.lampRig.plate;
    scene.updateMatrixWorld(true);
    plateHome.matrixWorld.decompose(_hp, _hq, _hs);
    const e = clamp(P.m);
    if (e >= 1 || !P.r) {
      plateGroup.matrix.compose(_hp, _hq, _hs);
    } else {
      // 화면 원(cx, cy, r px)에 꼭 맞는 크기와 자리: 램프보다 카메라 쪽, 화면과 나란한 면
      camera.updateMatrixWorld();
      const d = Math.max(camera.near + 10, dist - camR * 1.15);
      const pe = camera.projectionMatrix.elements;
      const nx = (P.cx / vw) * 2 - 1,
        ny = 1 - (P.cy / vh) * 2;
      _bp.set(((nx + pe[8]) * d) / pe[0], ((ny + pe[9]) * d) / pe[5], -d);
      // 카메라 기준으로 섞는다: 화면 위치는 e로, 깊이는 늦게(e⁴) 따라가 램프 앞을 지나다 마지막에 얹힌다
      _mb.copy(camera.matrixWorld).invert();
      _hc.copy(_hp).applyMatrix4(_mb);
      const ez = e * e * e * e;
      _bp.set(_bp.x + (_hc.x - _bp.x) * e, _bp.y + (_hc.y - _bp.y) * e, _bp.z + (_hc.z - _bp.z) * ez).applyMatrix4(camera.matrixWorld);
      const S = ((P.r * 2) / vh) * (d / pe[5]) / CFG.PLATE_R;
      // 윗면이 카메라를 보게 눕힌 뒤(별 도면의 아래 = 화면 아래), 화면에서 angle만큼 돈다
      _bq.copy(camera.quaternion)
        .multiply(_qa.setFromAxisAngle(_Z, (-P.angle * Math.PI) / 180))
        .multiply(new T.Quaternion().setFromAxisAngle(_X, Math.PI / 2));
      _bq.slerp(_hq, e);
      // 위치는 이미 섞었다
      const sc = Math.pow(S, 1 - e) * Math.pow(_hs.x, e); // 크기는 비율로 줄어야 고르게 보인다
      plateGroup.matrix.compose(_bp, _bq, _s.setScalar(sc));
    }
    plateGroup.matrixWorldNeedsUpdate = true;
  }

  function update(p, time, dt) {
    const idle = reduce ? 0 : 1;
    // 부품 분리/조립
    for (const pt of parts) {
      const k = 1 - seg(p, pt.a, pt.b);
      pt.obj.position.copy(pt.home).addScaledVector(pt.off, k);
      if (k > 0) {
        pt.obj.position.y += Math.sin(time * 1.3 + pt.ph) * 4 * k * idle;
        _q.setFromAxisAngle(pt.ax, pt.tilt * k * (1 + 0.15 * Math.sin(time * 0.9 + pt.ph) * idle));
        pt.obj.quaternion.copy(pt.homeQ).premultiply(_q);
      } else pt.obj.quaternion.copy(pt.homeQ);
    }

    // LED 스트립 깔기 (면마다 아래→위)
    const fill = seg(p, 0.68, 0.78);
    const rainbow = seg(p, 0.8, 0.86) * (1 - seg(p, 0.92, 0.97));
    const breathe = p > 0.9 && !reduce ? 0.86 + 0.14 * Math.sin(time * 1.7) : 1;
    const hueShift = reduce ? p * 3 : time * 0.22 + p * 2;
    let sum = 0;
    for (let k = 0; k < N; k++) {
      const fi = ledFace[k],
        i = ledIdx[k];
      const rev = seg(p, 0.36 + fi * 0.02, 0.42 + fi * 0.02);
      strips[fi].scale.y = Math.max(0.0001, rev);
      setLedVisible(k, (i + 0.5) / CFG.LED_PER_FACE <= rev + 1e-4);

      const lvl = clamp(fill * (CFG.LED_PER_FACE + 2) - i) * breathe;
      // 무지개 대신 시스템 신호색: 라임 ↔ 흰빛 사이를 흐름
      tmpC.copy(SIGNAL).lerp(LIGHT_KEY, 0.3 + 0.3 * Math.sin((i * 0.012 + hueShift) * Math.PI * 2));
      ledCol.copy(CFG.WARM).lerp(tmpC, rainbow);
      // 렌즈: 꺼짐 = 옅은 회색
      const off = 0.32 * (1 - lvl);
      ledLensIM.instanceColor.setXYZ(k, off + ledCol.r * lvl, off + ledCol.g * lvl, off + ledCol.b * lvl);
      gcol[k * 3] = ledCol.r * lvl * 0.5;
      gcol[k * 3 + 1] = ledCol.g * lvl * 0.5;
      gcol[k * 3 + 2] = ledCol.b * lvl * 0.5;
      sum += lvl;
    }
    ledBodyIM.instanceMatrix.needsUpdate = true;
    ledLensIM.instanceMatrix.needsUpdate = true;
    ledLensIM.instanceColor.needsUpdate = true;
    glowGeo.attributes.color.needsUpdate = true;
    const avg = sum / N;
    // 디퓨저·실내광은 평균 색으로
    tmpC.setRGB(0, 0, 0);
    for (let k = 0; k < N; k++) tmpC.r += gcol[k * 3], tmpC.g += gcol[k * 3 + 1], tmpC.b += gcol[k * 3 + 2];
    if (sum > 0) tmpC.multiplyScalar(1 / (sum * 0.5));
    else tmpC.copy(CFG.WARM);
    M.diffuser.emissive.copy(tmpC);
    M.diffuser.emissiveIntensity = avg * 1.1;
    M.diffuser.opacity = 0.8 + avg * 0.12;
    lampLight.color.copy(tmpC);
    lampLight.intensity = avg * 1.8;

    // 케이블
    const cf = seg(p, 0.56, 0.68);
    cable.visible = cf > 0 && !SHOW; // 쇼케이스: 전선은 중앙 기둥 안으로 지나가 보이지 않음
    cable.geometry.setDrawRange(0, Math.floor(cf * CAB_SEG) * CAB_RAD * 6);

    // 카메라 맞춤 (현재 물체 경계구 기준, 부드럽게). 쇼케이스는 처음 크기로 고정
    if (SHOW) sph.copy(showSphere);
    else {
      root.updateMatrixWorld(true);
      box.makeEmpty();
      for (const pt of parts) box.expandByObject(pt.obj);
      if (cable.visible) box.expandByPoint(cableCurve.getPoint(cf));
      box.getBoundingSphere(sph);
    }
    const a = Math.min(1, dt * 4);
    if (camR === 0 || SHOW) {
      camC.copy(sph.center);
      camR = sph.radius;
    } else {
      camC.lerp(sph.center, a);
      camR += (sph.radius - camR) * a;
    }
    const hv = T.MathUtils.degToRad(camera.fov / 2);
    const hh = Math.atan(Math.tan(hv) * camera.aspect);
    if (SHOW) {
      const F0 = framing.z0 === "fit" ? fitView(hv, hh, framing.e0) : null;
      const F1 = framing.z1 === "fit" ? fitView(hv, hh, framing.e1) : null;
      const z0 = F0 ? F0.zoom : framing.z0;
      const z1 = F1 ? F1.zoom : framing.z1;
      const s0 = F0 ? F0.shift : framing.s0;
      const s1 = F1 ? F1.shift : framing.s1;
      const k = host.lampRig.view.rise;
      showEl = framing.e0 + (framing.e1 - framing.e0) * k;
      shiftY = s0 + (s1 - s0) * k;
      zoom = z0 + (z1 - z0) * k;
    }
    const dist = ((camR / Math.sin(Math.min(hv, hh))) * 1.03) / zoom;
    // 쇼케이스는 정면에서 조금 위
    let [az, el] = SHOW ? [0, showEl] : camAngles(p); // 쇼케이스: 스크롤 따라 정면에서 위로
    if (!reduce && !SHOW) az += Math.sin(time * 0.35) * 2.5;
    const azr = T.MathUtils.degToRad(az),
      elr = T.MathUtils.degToRad(el);
    const dir = V(Math.sin(azr) * Math.cos(elr), Math.sin(elr), Math.cos(azr) * Math.cos(elr));
    camera.position.copy(camC).addScaledVector(dir, dist);
    camera.lookAt(camC);
    camera.near = Math.max(1, dist - camR * 1.5);
    camera.far = dist + camR * 8;
    if (SHOW && shiftY) camera.setViewOffset(vw, vh, 0, -Math.round(vh * shiftY), vw, vh);
    else if (SHOW) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (SHOW) placePlate(dist);
    scene.fog.near = dist + camR * 0.6;
    scene.fog.far = dist + camR * 5;

    // UI
    if (elBar) elBar.style.transform = `scaleX(${p.toFixed(4)})`;
    const st = STAGES.find((s) => p < s[0])[1];
    if (elStage && st !== lastStage) elStage.textContent = lastStage = st;
    if (elCoords)
      elCoords.textContent = `X ${dir.x >= 0 ? " " : ""}${dir.x.toFixed(3)}  /  Y ${dir.y.toFixed(3)}  /  Z ${dir.z.toFixed(3)}`;
  }

  /* ---------- 루프 ---------- */
  let last = performance.now(),
    time = 0,
    autoT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!visible) return;
    time += dt;
    if (SHOW) target = cur = 1;
    else if (AUTO && dragY === null && now > holdUntil) {
      if (reduce) target = 1;
      else {
        // 분해 1.2s, 조립 5s, 점등 유지 2.8s, 분해 3s
        const L = [1.2, 5, 2.8, 3];
        const tot = L[0] + L[1] + L[2] + L[3];
        let t = (autoT += dt) % tot;
        if (t < L[0]) target = 0;
        else if ((t -= L[0]) < L[1]) target = t / L[1];
        else if ((t -= L[1]) < L[2]) target = 1;
        else target = 1 - (t - L[2]) / L[3];
      }
    }
    cur += (target - cur) * Math.min(1, dt * (AUTO ? 4 : 7));
    if (Math.abs(target - cur) < 1e-4) cur = target;
    update(cur, time, dt);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
})();
