/* 해에서 햇빛이 쏟아진다 (index.html A1)
   둥근 상판은 온실 위에 뜬 해, 별 구멍은 햇빛이 새어 드는 자리다.
   - 첫 화면 원판이 램프 위에 내려앉은 뒤, 상판 별 구멍에서 별이 하나둘 빠져나와 떨어지기 시작한다.
     빠져나간 자리는 3D 상판에서 빈 구멍으로 남는다 (lamp-scene.js lampRig.stars). 첫 화면 연출 쪽으로 되돌아가면 다시 채운다.
   - 이어지는 어두운 구간에는 별이 시간에 따라 위에서 아래로 은은하게 계속 내린다 (스크롤과 상관없는 반복).
   - 별은 아래 그라데이션(.hero-fade)에 들어서며 흐려져 사라진다.
   - 별은 화면에 붙은 캔버스 하나에 그리고, 이 구간이 화면 밖이면 그리기를 멈춘다. 휴대폰은 별 수를 줄인다.
   문구(The sun spills its light.)가 아래에서 올라오는 움직임은 feature-motion.js가 맡는다.
   움직임 줄이기 설정이면 별은 이 구간 안에 멈춘 채 흩어져 있다. */
(() => {
  const root = document.documentElement;
  if (!window.gsap || !window.ScrollTrigger) {
    root.classList.remove("has-sunfall");
    return;
  }
  gsap.registerPlugin(ScrollTrigger);

  const hero = document.querySelector("[data-hero]");
  const lamp = document.getElementById("lamp3d");
  const scene = document.querySelector("[data-sunfall]");
  const canvas = scene && scene.querySelector("canvas");
  const fade = document.querySelector(".hero-fade");
  if (!hero || !scene || !canvas || !fade) {
    root.classList.remove("has-sunfall");
    return;
  }
  const ctx2d = canvas.getContext("2d");

  // 별 모양: images/onsil_star.svg와 같은 길 (22 단위, 가운데가 원점)
  const STAR = new Path2D("M0,-11 Q1.98,-1.98 11,0 Q1.98,1.98 0,11 Q-1.98,1.98 -11,0 Q-1.98,-1.98 0,-11 Z");
  const UNIT = 22;
  const color = () => getComputedStyle(scene).getPropertyValue("--scene-signal").trim();
  const HOLES = 41; // 상판 별 구멍 수 (lamp-scene.js STARS)

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const smooth = (a, b, v) => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  // 늘 같은 모양으로 흩어지게 하는 난수 (움직임 줄이기의 멈춘 별)
  const seeded = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a, b) => a + Math.random() * (b - a);

  // 캔버스 크기 맞추기. 픽셀 밀도는 2까지
  let dpr = 1;
  function fit(w, h) {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const W = Math.round(w * dpr),
      H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
  }
  function clear() {
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.clearRect(0, 0, canvas.width, canvas.height);
  }
  // 별 하나: (x, y) 자리에 2x2 행렬(a b c d, 반지름 11 단위 기준)로
  function star(x, y, a, b, c, d) {
    ctx2d.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, x * dpr, y * dpr);
    ctx2d.fill(STAR);
  }
  const upright = (x, y, size, rot) => {
    const k = size / UNIT;
    star(x, y, Math.cos(rot) * k, Math.sin(rot) * k, -Math.sin(rot) * k, Math.cos(rot) * k);
  };

  const mm = gsap.matchMedia();
  mm.add(
    // 조건이 하나라도 맞아야 불리므로 움직임 줄이기도 따로 적는다
    {
      motion: "(prefers-reduced-motion: no-preference)",
      reduce: "(prefers-reduced-motion: reduce)",
      phone: "(max-width: 767px)",
    },
    (ctx) => {
      const phone = ctx.conditions.phone;

      /* ---------- 움직임 줄이기: 어두운 구간 안에 멈춘 별이 흩어져 있다 ---------- */
      if (!ctx.conditions.motion) {
        root.classList.remove("has-sunfall");
        const R = seeded(11);
        const dots = [];
        while (dots.length < (phone ? 12 : 22)) {
          const x = R(),
            y = R();
          // 가운데 문구 자리는 비운다
          if (Math.abs(x - 0.5) < (phone ? 0.45 : 0.3) && Math.abs(y - 0.5) < 0.1) continue;
          // 작은 별이 많고 큰 별은 드물게 (가장 큰 별이 가장 작은 별의 5배 넘게)
          const n = R() * R();
          dots.push({ x, y, s: phone ? 5 + n * 23 : 6 + n * 38, r: R() * Math.PI });
        }
        const draw = () => {
          const w = scene.clientWidth,
            h = scene.clientHeight;
          fit(w, h);
          clear();
          ctx2d.fillStyle = color();
          dots.forEach((p) => upright(p.x * w, p.y * h, p.s, p.r));
        };
        const ro = new ResizeObserver(draw);
        ro.observe(scene);
        draw();
        return () => {
          ro.disconnect();
          clear();
        };
      }

      /* ---------- 움직일 때 ---------- */
      root.classList.add("has-sunfall");
      const rig = lamp && lamp.lampRig;
      const stars3d = rig && rig.stars;

      // 별 크기(px)와 떨어지는 빠르기(px/초). 작은 별은 느리게(멀리), 큰 별은 빠르게(가까이).
      // 가장 큰 별은 가장 작은 별의 5배 넘게
      const SIZE = phone ? [5, 28] : [6, 44];
      const SPEED = phone ? [22, 150] : [28, 210];

      /* 움직임 블러: 별을 떨어지는 방향(위아래)으로 은은하게 번지게 미리 그려 둔 그림(스프라이트).
         빠르기 4단계 x 각도 24개(별은 90도마다 같은 모양). 매 프레임에는 그림을 옮겨 찍기만 한다 */
      const LEVELS = [0, 0.1, 0.18, 0.28]; // 번지는 길이 (별 크기 배, 위아래 각각)
      const ANGLES = 24;
      const QUARTER = Math.PI / 2;
      let sprites = null,
        spriteBase = 1;
      function makeSprites() {
        const col = color();
        spriteBase = Math.ceil(SIZE[1] * Math.min(devicePixelRatio || 1, 2));
        const B = spriteBase,
          k = B / UNIT;
        sprites = LEVELS.map((len) =>
          Array.from({ length: ANGLES }, (_, ai) => {
            const L = len * B;
            const c = document.createElement("canvas");
            c.width = Math.ceil(B * 1.05);
            c.height = Math.ceil(B * 1.05 + L * 2);
            const g = c.getContext("2d");
            g.fillStyle = col;
            const rot = (ai / ANGLES) * QUARTER;
            const put = (dy) => {
              g.setTransform(Math.cos(rot) * k, Math.sin(rot) * k, -Math.sin(rot) * k, Math.cos(rot) * k, c.width / 2, c.height / 2 + dy);
              g.fill(STAR);
            };
            // 옅은 잔상을 위아래로 겹친 뒤 가운데에 또렷한 별
            if (L) {
              const steps = 8;
              for (let i = 0; i <= steps; i++) {
                const f = (i / steps) * 2 - 1;
                g.globalAlpha = 0.16 * (1 - Math.abs(f) * 0.7);
                put(f * L);
              }
            }
            g.globalAlpha = 1;
            put(0);
            return c;
          })
        );
      }
      // 별 하나를 스프라이트로: 빠르기 단계(0~3)와 회전으로 그림을 골라 크기에 맞춰 찍는다
      function sprite(x, y, size, rot, level) {
        const a = ((rot % QUARTER) + QUARTER) % QUARTER;
        const img = sprites[level][Math.round((a / QUARTER) * ANGLES) % ANGLES];
        const sc = size / spriteBase;
        const w = img.width * sc,
          h = img.height * sc;
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx2d.drawImage(img, x - w / 2, y - h / 2, w, h);
      }
      const RAIN = phone ? 12 : 28; // 어두운 구간에 늘 내리는 별 수
      const DRIPS = phone ? 6 : 10; // 상판에서 빠져나오는 별 수

      let M = null; // 문서 좌표로 잰 값
      function measure() {
        const sy = scrollY;
        const st = ScrollTrigger.getAll().find((t) => t.pin === hero);
        const s = scene.getBoundingClientRect(),
          f = fade.getBoundingClientRect();
        M = {
          vw: innerWidth,
          vh: innerHeight,
          heroEnd: st ? st.end : hero.getBoundingClientRect().bottom + sy - innerHeight,
          top: s.top + sy, // 어두운 구간 위
          fadeTop: f.top + sy, // 그라데이션 시작
          gone: f.top + sy + f.height * 0.6, // 여기서 다 사라진다
          end: f.bottom + sy,
        };
      }

      // 어두운 구간에 내리는 별: 다 내리면 위에서 다시 시작
      const rain = [];
      function spawnRain(p, anywhere) {
        // n: 0(작고 멀리) ~ 1(크고 가까이). 작은 별이 많게
        const n = Math.pow(Math.random(), 1.8);
        p.size = SIZE[0] + (SIZE[1] - SIZE[0]) * n;
        p.x = between(0, M.vw);
        p.y = anywhere ? between(M.top, M.gone) : M.top - p.size;
        p.v = (SPEED[0] + (SPEED[1] - SPEED[0]) * n) * between(0.9, 1.1);
        // 빠를수록 조금 더 번진다 (가장 느린 별은 번지지 않는다)
        p.blur = Math.min(LEVELS.length - 1, Math.floor(n * LEVELS.length + 0.35));
        p.rot = between(0, Math.PI);
        p.spin = (Math.random() < 0.5 ? -1 : 1) * between(0.15, 0.9);
        p.sway = between(3, 12);
        p.phase = between(0, Math.PI * 2);
        p.freq = between(0.3, 0.8);
        p.age = between(0, 10);
        return p;
      }

      // 상판에서 빠져나오는 별
      let drips = [];
      let used = 0;
      let wait = 0.4;
      let order = [];
      const shuffle = () => {
        order = [...Array(HOLES).keys()];
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
      };
      function resetDrips() {
        if (stars3d) drips.forEach((d) => stars3d.hide(d.hole, false));
        drips = [];
        used = 0;
        wait = 0.4;
        shuffle();
      }
      function spawnDrip() {
        const hole = order[used++];
        const p = stars3d.project(hole);
        if (!p) return;
        const c = lamp.getBoundingClientRect();
        stars3d.hide(hole, true);
        drips.push({
          hole,
          x: c.left + p.x,
          y0: c.top + p.y + scrollY,
          // 구멍 모양 (누운 별)
          a: p.ax / 11,
          b: p.ay / 11,
          c: p.bx / 11,
          d: p.by / 11,
          t: 0,
          size: between(SIZE[1] * 0.3, SIZE[1] * 0.6),
          vmax: between(SPEED[0], SPEED[1]) * 1.3,
          spin: (Math.random() < 0.5 ? -1 : 1) * between(0.3, 1.2),
          drift: between(-12, 12),
        });
      }

      // 그라데이션에 들어서면 흐려진다
      const fadeOut = (y) => 1 - smooth(M.fadeTop, M.gone, y);

      let running = false;
      function frame(time, deltaTime) {
        if (!M) return;
        const dt = Math.min(deltaTime / 1000, 0.05);
        const sy = scrollY;
        if (canvas.clientWidth && (canvas.width !== Math.round(canvas.clientWidth * dpr) || canvas.height !== Math.round(canvas.clientHeight * dpr)))
          fit(canvas.clientWidth, canvas.clientHeight);
        clear();
        ctx2d.fillStyle = color();

        // 상판에서 하나둘: 상판이 화면에 보이는 동안 1초 안팎마다 하나씩
        if (stars3d && used < DRIPS) {
          const c = lamp.getBoundingClientRect();
          if (c.bottom > 0 && c.top < M.vh) {
            wait -= dt;
            if (wait <= 0) {
              spawnDrip();
              wait = between(0.6, 1.4);
            }
          }
        }
        drips = drips.filter((d) => {
          d.t += dt;
          // 구멍에서 천천히 빠져나와 점점 빨라진다
          const g = 260;
          const tc = d.vmax / g;
          const fall = d.t < tc ? 0.5 * g * d.t * d.t : 0.5 * g * tc * tc + d.vmax * (d.t - tc);
          const y = d.y0 + fall;
          if (y > M.gone) return true; // 다 사라졌어도 구멍은 비워 둔다 (그리지만 않는다)
          const x = d.x + d.drift * smooth(0, 3, d.t);
          const vy = y - sy;
          if (vy < -60 || vy > M.vh + 60) return true;
          const w = smooth(0, 0.6, d.t); // 누운 별에서 선 별로
          const s0 = Math.hypot(d.a, d.b) * UNIT;
          const k = (s0 + (d.size - s0) * smooth(0, 1, d.t)) / UNIT;
          const rot = Math.atan2(d.b, d.a) + d.spin * d.t;
          const cr = Math.cos(rot) * k,
            sr = Math.sin(rot) * k;
          ctx2d.globalAlpha = fadeOut(y);
          star(x, vy, d.a * (1 - w) + cr * w, d.b * (1 - w) + sr * w, d.c * (1 - w) - sr * w, d.d * (1 - w) + cr * w);
          return true;
        });

        // 어두운 구간에 은은하게 계속 내리는 별
        rain.forEach((p) => {
          p.y += p.v * dt;
          p.rot += p.spin * dt;
          p.age += dt;
          if (p.y > M.gone) spawnRain(p, false);
          const vy = p.y - sy;
          if (vy < -p.size || vy > M.vh + p.size) return;
          ctx2d.globalAlpha = fadeOut(p.y) * smooth(M.top - p.size, M.top + M.vh * 0.12, p.y);
          sprite(p.x + Math.sin(p.age * p.freq + p.phase) * p.sway, vy, p.size, p.rot, p.blur);
        });
        ctx2d.globalAlpha = 1;
      }

      // 상판이 내려앉은 뒤부터 그라데이션이 화면 위로 지나갈 때까지만 그린다
      function update() {
        if (!M) return;
        const sy = scrollY;
        const on = sy >= M.heroEnd - 1 && sy < M.end;
        if (sy < M.heroEnd - 1 && (used || drips.length)) resetDrips();
        if (on && !running) {
          running = true;
          gsap.ticker.add(frame);
        } else if (!on && running) {
          running = false;
          gsap.ticker.remove(frame);
          clear();
        }
      }

      const onRefresh = () => {
        measure();
        if (!rain.length) for (let i = 0; i < RAIN; i++) rain.push(spawnRain({}, true));
        update();
      };
      shuffle();
      makeSprites();
      ScrollTrigger.addEventListener("refresh", onRefresh);
      const st = ScrollTrigger.create({ start: 0, end: "max", onUpdate: update });
      onRefresh();

      return () => {
        st.kill();
        ScrollTrigger.removeEventListener("refresh", onRefresh);
        if (running) gsap.ticker.remove(frame);
        running = false;
        resetDrips();
        clear();
        root.classList.remove("has-sunfall");
      };
    }
  );
})();
