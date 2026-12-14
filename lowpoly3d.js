// 입체 로우폴리: garden-lowpoly-extract.py mesh가 만든 면(images/plants-lowpoly/mesh/{그림}.json)을 three.js로 그립니다.
// 앞에서 보면 평면 로우폴리 그림과 같은 면, 같은 색이고, 돌리면 두께와 앞뒤 깊이가 보입니다.
//
// 화면에는 렌더러(캔버스)가 하나뿐입니다. 키우기 화면과 도감 패널 중 지금 보이는 칸으로 캔버스를 옮겨 그립니다.
// 그림 칸(garden.js의 createPlantView)이 보여 주는 것을 매 프레임 그대로 따라 합니다:
// 어떤 단계 그림인지, 얹은 조각(꽃, 열매)의 자리와 크기, 크기와 시듦 변형, 새 단계가 아래에서 차오르는 자르기,
// 이전 단계가 흐려지는 정도. 그래서 성장 단계와 전환 타이밍은 garden.js 그대로이고, 이 파일은 보이는 모습만 맡습니다.
(function () {
  "use strict";
  if (!window.THREE) return;
  const T = THREE;

  const L3 = {
    dir: "images/plants-lowpoly/mesh/",
    version: "lp3d2", // 면 데이터를 다시 만들면 올립니다 (브라우저에 남은 옛 파일 대신 새 파일을 받게)
    fov: 6, // 거의 원근 없이 그림처럼
    sway: 0.55, // 저절로 좌우로 도는 폭 (라디안)
    swaySpeed: 0.35, // 초당
    dragSpeed: 0.006,
    turnEase: 3,
    // 빛: 카메라를 거의 똑바로 보는 면은 그림 색 그대로, 돌아간 만큼만 어두워집니다 (정면은 평면 그림과 같은 색)
    turnDark: 0.35, // 옆을 향한 면이 어두워지는 정도 (0~1)
    topLight: 0.3, // 위를 향한 면은 밝게, 아래를 향한 면은 어둡게 (정면을 보는 면에는 영향 없음)
    maxPixelRatio: 2,
    // 따라 그릴 그림 칸 (앞에 있을수록 먼저). 열린 도감 패널이 키우기 화면보다 먼저입니다
    hosts: ["dialog[open] [data-specimen-plant]", "[data-plant-box]"],
  };

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const nameOf = (src) => (src || "").split("/").pop().replace(/\.png.*$/, "");

  /* ---------- 면 데이터 ---------- */
  const cache = new Map();
  function load(name) {
    if (!cache.has(name)) {
      cache.set(
        name,
        fetch(L3.dir + name + ".json?v=" + L3.version)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      );
    }
    return cache.get(name);
  }

  // 면마다 그림 색(fcol)을 그대로 두고, 면이 카메라에서 돌아간 만큼만 어둡게 합니다.
  // clipY 위쪽은 그리지 않습니다 (새 단계가 화분에서 위로 차오르는 모습). yMap: 이 몸의 y → 단계 기준 y
  function makeMaterial() {
    return new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: false,
      extensions: { derivatives: true }, // WebGL1에서 면 방향(dFdx) 쓰기
      uniforms: {
        turnDark: { value: L3.turnDark },
        topLight: { value: L3.topLight },
        opacity: { value: 1 },
        clipY: { value: 1e6 },
        yMap: { value: new T.Vector2(0, 1) },
      },
      vertexShader: `
        attribute vec3 fcol;
        uniform vec2 yMap;
        varying vec3 vCol;
        varying vec3 vView;
        varying float vY;
        void main() {
          vCol = fcol;
          vY = yMap.x + position.y * yMap.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vView = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float turnDark;
        uniform float topLight;
        uniform float opacity;
        uniform float clipY;
        varying vec3 vCol;
        varying vec3 vView;
        varying float vY;
        void main() {
          if (vY > clipY) discard;
          vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
          if (dot(n, -vView) < 0.0) n = -n;
          float facing = dot(n, normalize(-vView));
          // 카메라를 거의 똑바로 보는 면(약 25도 안)은 그림 색 그대로, 그보다 돌아간 면만 어둡게
          float turn = 1.0 - smoothstep(0.3, 0.9, facing);
          float k = 1.0 - turnDark * turn + topLight * n.y * turn;
          gl_FragColor = vec4(vCol * clamp(k, 0.0, 1.15), opacity);
        }`,
    });
  }

  // 면 데이터 → 몸 하나. 원점은 그 그림의 기준점(화분 바닥 가운데, 조각 그림은 가운데). 1 = 800px 그림의 100px
  function buildMesh(d) {
    const u = 100 * (d.size[0] / 800);
    const [ox, oy] = d.origin;
    const n = d.f.length / 3;
    const pos = new Float32Array(n * 9);
    const col = new Float32Array(n * 9);
    for (let f = 0; f < n; f++) {
      const r = d.c[f * 3] / 255;
      const g = d.c[f * 3 + 1] / 255;
      const b = d.c[f * 3 + 2] / 255;
      for (let j = 0; j < 3; j++) {
        const i = d.f[f * 3 + j] * 3;
        pos.set([(d.v[i] - ox) / u, (oy - d.v[i + 1]) / u, d.v[i + 2] / u], f * 9 + j * 3);
        col.set([r, g, b], f * 9 + j * 3);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("fcol", new T.BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    const mesh = new T.Mesh(geo, makeMaterial());
    mesh.userData = { u, ox, oy };
    return mesh;
  }

  // 그림 앞면의 깊이: 그림 px (x, y)를 가운데로 반지름 r 안 몇 곳에서 앞에서 쏜 광선이 처음 닿는 곳 중 가장 앞.
  // 조각(꽃, 열매)을 그 앞에 얹어서, 평면 그림처럼 잎 위에 보이게 합니다
  const ray = new T.Raycaster();
  const probeMat = new T.MeshBasicMaterial({ side: T.DoubleSide });
  function frontZ(mesh, x, y, r) {
    const { u, ox, oy } = mesh.userData;
    const probe = new T.Mesh(mesh.geometry, probeMat);
    let z = -1e6;
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
      ray.set(new T.Vector3((x + dx * r - ox) / u, (oy - y - dy * r) / u, 100), new T.Vector3(0, 0, -1));
      const hit = ray.intersectObject(probe, false)[0];
      if (hit) z = Math.max(z, hit.point.z);
    }
    return z > -1e6 ? z : 0;
  }

  /* ---------- 렌더러 하나 ---------- */
  let core = null;
  function makeCore() {
    const canvas = document.createElement("canvas");
    canvas.className = "lowpoly3d";
    canvas.setAttribute("aria-hidden", "true");
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (e) {
      return null; // WebGL이 안 되면 평면 그림이 그대로 보입니다
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, L3.maxPixelRatio));
    renderer.setClearColor(0x000000, 0);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(L3.fov, 1, 1, 400);
    // 그림 칸 틀: 그림 가운데(400, 400)가 원점. 그림 칸의 크기, 시듦 변형을 이 틀에 그대로 줍니다
    const frame = new T.Group();
    frame.matrixAutoUpdate = false;
    scene.add(frame);
    // 바닥 그림자 (흰 바탕에서 화분이 떠 보이지 않게). 색은 토큰
    const css = getComputedStyle(document.documentElement);
    const shadowColor = new T.Color(css.getPropertyValue("--lowpoly-shadow").trim() || "#09090b");
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgb(40,40,40)"); // alphaMap은 밝기로 투명도를 정합니다
    gr.addColorStop(0.6, "rgb(14,14,14)");
    gr.addColorStop(1, "rgb(0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const shadow = new T.Mesh(
      new T.PlaneGeometry(3.4, 1.4),
      new T.MeshBasicMaterial({ color: shadowColor, alphaMap: new T.CanvasTexture(c), transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.visible = false;
    frame.add(shadow);
    return { canvas, renderer, scene, camera, frame, shadow, w: 0, h: 0 };
  }

  // 지금 따라 그리는 상태
  const view = { yaw: 0, drag: 0, t: 0 };
  const layers = new Map(); // 그림 칸의 .plant__layer 요소 → 3D 단계
  let host = null; // 지금 캔버스가 있는 그림 칸
  let still = null; // 고정 각도 (미리 그리기, 시험 페이지)

  function clearLayers() {
    layers.forEach((L) => core.frame.remove(L.group));
    layers.clear();
  }

  function attach(box) {
    if (host === box) return;
    detach();
    host = box;
    view.drag = 0;
    box.parentElement.append(core.canvas);
    box.parentElement.classList.add("has-lowpoly3d");
    watch(box.parentElement);
  }

  function detach() {
    if (!host) return;
    host.parentElement.classList.remove("has-lowpoly3d", "is-lowpoly3d");
    core.canvas.remove();
    clearLayers();
    host = null;
  }

  // 단계 그림 하나: 바탕 몸 + 얹은 조각들. 바탕의 기준점(화분 바닥 가운데)을 축으로 돕니다
  function makeLayer(el) {
    const L = { el, group: new T.Group(), spin: new T.Group(), base: null, pieces: [], ready: false, failed: false };
    L.group.add(L.spin);
    const img = el.querySelector("img:not(.plant__piece)");
    const name = img && nameOf(img.getAttribute("src"));
    if (!name) {
      L.failed = true; // 그림 파일이 없는 임시 그림은 3D로 그리지 않습니다 (평면 그대로)
      return L;
    }
    const pieceEls = [...el.querySelectorAll("img.plant__piece")];
    const pieceName = pieceEls.length ? nameOf(pieceEls[0].getAttribute("src")) : null;
    Promise.all([load(name), pieceName ? load(pieceName) : null]).then(([d, pd]) => {
      if (!d || (pieceName && !pd)) {
        L.failed = true;
        return;
      }
      L.base = buildMesh(d);
      L.spin.add(L.base);
      const { u, ox, oy } = L.base.userData;
      L.unit = u;
      L.oy = oy;
      // 그림 틀 안 자리: 기준점이 그림 px (ox, oy)에 오게
      L.group.position.set((ox - 400) / 100, (400 - oy) / 100, 0);
      if (pd) {
        pieceEls.forEach((p) => {
          const x = (parseFloat(p.style.left) / 100) * 800;
          const y = (parseFloat(p.style.top) / 100) * 800;
          const k = parseFloat(p.style.width) / 100; // 조각 너비 = 그림 너비의 k
          const m = buildMesh(pd);
          m.scale.setScalar(k); // 조각 몸은 너비 8(= 그림 한 장)로 만들어지므로 k배
          m.geometry.computeBoundingBox();
          const back = -m.geometry.boundingBox.min.z * k; // 조각 뒷면까지 두께
          const r = (k * 800) / 2; // 조각 반지름 (그림 px)
          m.position.set((x - ox) / u, (oy - y) / u, frontZ(L.base, x, y, r * 0.6) + back);
          m.material.uniforms.yMap.value.set(m.position.y, k);
          L.spin.add(m);
          L.pieces.push(m);
        });
      }
      L.ready = true;
    });
    return L;
  }

  // CSS 변형 matrix(a, b, c, d, e, f)의 a, b, c, d
  function cssMatrix(el) {
    const t = getComputedStyle(el).transform;
    const m = t && t.match(/matrix\(([^)]+)\)/);
    if (!m) return [1, 0, 0, 1];
    const v = m[1].split(",").map(Number);
    return [v[0], v[1], v[2], v[3]];
  }
  const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3]];
  function clipTop(el) {
    const c = getComputedStyle(el).clipPath;
    const m = c && c.match(/inset\(\s*([\d.]+)%/);
    return m ? parseFloat(m[1]) / 100 : 0;
  }

  const mA = new T.Matrix4();
  const mB = new T.Matrix4();
  // 그림 칸을 따라 3D 장면을 맞춥니다. 그릴 수 있으면 true
  function sync() {
    const plant = host.querySelector(".plant");
    const body = host.querySelector(".plant__body");
    if (!plant || !body) return false;
    const els = [...body.querySelectorAll(".plant__layer")];
    layers.forEach((L, el) => {
      if (!els.includes(el)) {
        core.frame.remove(L.group);
        layers.delete(el);
      }
    });
    if (!els.length) return false;
    for (const el of els) {
      let L = layers.get(el);
      if (!L) {
        L = makeLayer(el);
        layers.set(el, L);
        core.frame.add(L.group);
      }
      if (L.failed) return false;
    }
    // 칸 크기와 그림 자리 (object-fit: contain, 800 × 800 그림)
    const B = host.getBoundingClientRect();
    const C = core.canvas.parentElement.getBoundingClientRect();
    if (!B.width || !B.height || !C.width || !C.height) return false;
    const S = Math.min(B.width, B.height);
    const x0 = (B.width - S) / 2;
    const y0 = (B.height - S) / 2;
    // 크기와 시듦: .plant와 .plant__body 변형 (둘 다 칸의 50% 95%가 축)
    const [a, b, c, d] = mul(cssMatrix(plant), cssMatrix(body));
    const OX = ((0.5 * B.width - x0) / S) * 8 - 4;
    const OY = 4 - ((0.95 * B.height - y0) / S) * 8;
    // 화면 좌표(y 아래)의 [[a c][b d]] → 3D(y 위)의 [[a -c][-b d]]. 깊이는 같은 배율로
    mA.set(a, -c, 0, 0, -b, d, 0, 0, 0, 0, Math.sqrt(Math.abs(a * d - b * c)), 0, 0, 0, 0, 1);
    core.frame.matrix.makeTranslation(OX, OY, 0).multiply(mA).multiply(mB.makeTranslation(-OX, -OY, 0));
    core.frame.matrixWorldNeedsUpdate = true;
    // 단계마다 자르기(차오름)와 흐려짐
    let first = null;
    layers.forEach((L) => {
      if (!L.ready) return;
      const st = getComputedStyle(L.el);
      const op = parseFloat(st.opacity);
      const top = clipTop(L.el); // 칸 위에서부터 가린 비율
      const clipDraw = ((top * B.height - y0) / S) * 800; // 그림 px y. 이보다 위는 가림
      const clipLocal = top > 0 ? (L.oy - clipDraw) / L.unit : 1e6;
      const fade = op < 0.999;
      [L.base, ...L.pieces].forEach((m) => {
        const U = m.material.uniforms;
        U.opacity.value = op;
        U.clipY.value = clipLocal;
        if (m.material.transparent !== fade) {
          m.material.transparent = fade;
          m.material.needsUpdate = true;
        }
        m.renderOrder = fade ? 1 : 0;
      });
      if (!first && !fade) first = L;
    });
    first = first || [...layers.values()].find((L) => L.ready);
    if (!first) return false;
    // 그림자는 지금 보이는 그림의 화분 바닥에
    core.shadow.position.set(first.group.position.x, first.group.position.y + 0.002, 0);
    core.shadow.visible = true;
    // 색 바꿈(흐리게, 시듦)은 캔버스에 같은 CSS filter로
    const f = [getComputedStyle(body).filter, getComputedStyle(plant).filter].filter((x) => x && x !== "none").join(" ");
    if (core.canvas.style.filter !== f) core.canvas.style.filter = f;
    // 캔버스는 칸을 둘러싼 틀 전체. 카메라는 그림 한 장(8 × 8)이 그림 자리(S × S)에 꼭 맞게
    const w = Math.round(C.width);
    const h = Math.round(C.height);
    if (core.w !== w || core.h !== h) {
      core.renderer.setSize(w, h, false);
      core.w = w;
      core.h = h;
    }
    const cam = core.camera;
    const dist = 4 / Math.tan(T.MathUtils.degToRad(L3.fov / 2));
    cam.aspect = 1;
    cam.position.set(0, 0, dist);
    cam.lookAt(0, 0, 0);
    cam.near = dist - 20;
    cam.far = dist + 20;
    cam.setViewOffset(S, S, C.left - (B.left + x0), C.top - (B.top + y0), C.width, C.height);
    cam.updateProjectionMatrix();
    return true;
  }

  function pickHost() {
    for (const sel of L3.hosts) {
      const box = document.querySelector(sel);
      if (box && box.offsetParent && box.getBoundingClientRect().width > 0) return box;
    }
    return null;
  }

  // 화면 밖이면 그리지 않습니다
  let onScreen = true;
  let io = null;
  function watch(el) {
    if (!window.IntersectionObserver) return;
    if (io) io.disconnect();
    onScreen = true;
    io = new IntersectionObserver((es) => (onScreen = es.some((e) => e.isIntersecting)));
    io.observe(el);
  }

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    if (still == null) {
      const box = pickHost();
      if (!box) return detach();
      if (box !== host) attach(box);
    }
    if (!host || !onScreen) return;
    const ok = sync();
    host.parentElement.classList.toggle("is-lowpoly3d", ok);
    if (!ok) return;
    let target = still;
    if (target == null) {
      if (!reduced.matches) view.t += dt; // 움직임 줄이기 설정이면 저절로 돌지 않습니다
      target = (reduced.matches ? 0 : Math.sin(view.t * L3.swaySpeed) * L3.sway) + view.drag;
      view.yaw += (target - view.yaw) * Math.min(1, dt * L3.turnEase);
    } else view.yaw = target;
    layers.forEach((L) => (L.spin.rotation.y = view.yaw));
    core.renderer.render(core.scene, core.camera);
  }

  // 끌어서 돌리기 (세로로는 페이지가 그대로 스크롤)
  function setupDrag(canvas) {
    let drag = null;
    canvas.addEventListener("pointerdown", (e) => {
      drag = { x: e.clientX, id: e.pointerId };
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add("is-dragging");
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      view.drag += (e.clientX - drag.x) * L3.dragSpeed;
      drag.x = e.clientX;
    });
    const end = () => {
      drag = null;
      canvas.classList.remove("is-dragging");
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
  }

  function start() {
    if (core) return true;
    core = makeCore();
    if (!core) return false;
    setupDrag(core.canvas);
    requestAnimationFrame(loop);
    return true;
  }

  // 고정 각도로 그림 칸 하나를 그립니다 (컬렉션, 첫 화면 그림을 미리 만들 때와 시험 페이지에서만 씀)
  function hold(box, yaw) {
    if (!start()) return false;
    still = yaw;
    attach(box);
    return true;
  }

  /* ---------- 시험 페이지(garden-lowpoly3d.html): 그림 하나만 띄우기 ---------- */
  function mount(media) {
    const box = document.createElement("div");
    box.className = "plant-box";
    box.innerHTML = '<div class="plant"><div class="plant__body"><div class="plant__layer"><img alt="" /></div></div></div>';
    media.append(box);
    hold(box, 0);
    return {
      renderer: core && core.renderer,
      view: {
        set hold(v) {
          still = v;
        },
      },
      show(name) {
        box.querySelector("img").setAttribute("src", "images/plants-lowpoly/" + name + ".png");
        clearLayers();
      },
    };
  }

  window.onsil3d = { L3, start, hold, mount, view };
  if (document.querySelector("[data-plant-box]")) start();
})();
