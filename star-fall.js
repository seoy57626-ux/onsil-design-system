/* 해에서 햇빛이 쏟아진다 (index.html A1)
   둥근 상판은 온실 위에 뜬 해, 별 구멍은 햇빛이 새어 드는 자리다.
   - 첫 화면 원판이 램프 위에 얹힌 뒤, 첫 화면이 조금 더 고정된 동안(hero-motion.js 5) 별 구멍에서 별이 우르르 쏟아진다.
   - 별이 빠진 자리는 3D 상판에서 빈 구멍으로 남는다 (lamp-scene.js lampRig.stars).
   - 쏟아지기 시작하면 화면 가운데에 "The sun spills its light"가 아래에서 올라온다. 별은 문장 뒤로 지나간다.
   - 별 대부분은 화면 아래로 빠져나가고, 4개만 CONCEPT(왼쪽), STRUCTURE(오른쪽), PROCESS(왼쪽), TOOLS(오른쪽)의
     별 자리(.feature__star)에 내려앉는다. 내려앉으면 그 자리의 섹션 별이 대신 보인다.
   - 자리, 크기, 회전은 모두 스크롤 위치로 정해진다. 거꾸로 스크롤하면 거꾸로 올라가 구멍에 다시 끼워진다.
   별은 화면 전체 캔버스 하나에 그린다 (요소를 여러 개 움직이지 않아 휴대폰에서도 가볍다).
   움직임 줄이기 설정이면 별은 이 장면 안에 멈춘 채 흩어져 있고 문장은 처음부터 보인다. */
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
  const line = document.querySelector("[data-sunfall-line]");
  const anchors = [...document.querySelectorAll(".feature .feature__star")];
  if (!hero || !scene || !canvas || !line) {
    root.classList.remove("has-sunfall");
    return;
  }
  const ctx2d = canvas.getContext("2d");

  // 별 모양: images/onsil_star.svg와 같은 길 (22 단위, 가운데가 원점)
  const STAR = new Path2D("M0,-11 Q1.98,-1.98 11,0 Q1.98,1.98 0,11 Q-1.98,1.98 -11,0 Q-1.98,-1.98 0,-11 Z");
  const UNIT = 22;
  const color = () => getComputedStyle(scene).getPropertyValue("--scene-signal").trim();

  // 상판 별 도면 좌표 (lamp-scene.js STARS와 같은 순서). 맨 위쪽 = 카메라에서 먼 쪽(z가 작은 쪽)
  const PLATE = [
    [47.5, [185, 157.5, 130, 102.5, 75]],
    [75, [212.5, 157.5, 130, 102.5, 47.5]],
    [102.5, [212.5, 185, 157.5, 130, 102.5, 75, 47.5]],
    [130, [212.5, 185, 157.5, 130, 102.5, 75, 47.5]],
    [157.5, [212.5, 185, 157.5, 130, 102.5, 75, 47.5]],
    [185, [212.5, 157.5, 130, 102.5, 47.5]],
    [212.5, [185, 157.5, 130, 102.5, 75]],
  ].flatMap(([x, ys]) => ys.map((y) => [x - 130, y - 130]));
  const holeAt = (x, z) => PLATE.findIndex(([a, b]) => a === x && b === z);

  // 늘 같은 모양으로 흩어지게 하는 난수 (새로 고침해도 같다)
  const rand = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const smooth = (a, b, v) => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  // 캔버스 크기를 화면(또는 장면)에 맞춘다. 픽셀 밀도는 2까지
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
  // 별 하나: (x, y) 자리에 2x2 행렬(a b c d, 별 반지름 11 단위 기준)로
  function star(x, y, a, b, c, d) {
    ctx2d.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, x * dpr, y * dpr);
    ctx2d.fill(STAR);
  }

  const mm = gsap.matchMedia();
  mm.add(
    {
      motion: "(prefers-reduced-motion: no-preference)",
      reduce: "(prefers-reduced-motion: reduce)",
      phone: "(max-width: 767px)",
    },
    (ctx) => {
      const phone = ctx.conditions.phone;

      /* ---------- 움직임 줄이기: 장면 안에 멈춘 별이 흩어져 있다 ---------- */
      if (!ctx.conditions.motion) {
        root.classList.remove("has-sunfall");
        const R = rand(11);
        const dots = [];
        while (dots.length < (phone ? 14 : 26)) {
          const x = R(),
            y = R();
          // 가운데 문장 자리는 비운다
          if (Math.abs(x - 0.5) < (phone ? 0.45 : 0.3) && Math.abs(y - 0.5) < 0.14) continue;
          dots.push({ x, y, s: (phone ? 0.03 : 0.012) + R() * (phone ? 0.05 : 0.03), r: R() * Math.PI });
        }
        const draw = () => {
          const w = scene.clientWidth,
            h = scene.clientHeight;
          fit(w, h);
          clear();
          ctx2d.fillStyle = color();
          dots.forEach((p) => {
            const k = (p.s * w) / UNIT;
            star(p.x * w, p.y * h, Math.cos(p.r) * k, Math.sin(p.r) * k, -Math.sin(p.r) * k, Math.cos(p.r) * k);
          });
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
      const sunPin = parseFloat(hero.dataset.sunfallPin) || 0.4;
      const R = rand(7);

      // 내려앉는 별 4개: 상판 맨 위 줄 구멍에서. u는 쏟아지는 구간 안에서 빠져나오는 때(0~1)
      const TOP = -82.5;
      const land = [
        { hole: holeAt(-55, TOP), land: 0, u: 0.06, speed: 1.15, turns: 0.75 },
        { hole: holeAt(55, TOP), land: 1, u: 0.16, speed: 0.95, turns: -0.5 },
        { hole: holeAt(-27.5, TOP), land: 2, u: 0.26, speed: 1.25, turns: 1 },
        { hole: holeAt(27.5, TOP), land: 3, u: 0.36, speed: 0.85, turns: -0.75 },
      ].filter((s) => s.hole >= 0 && anchors[s.land]);
      const used = new Set(land.map((s) => s.hole));

      // 쏟아지는 별: 남은 구멍에서 골라, 위쪽 줄부터 대략 차례로 (조금씩 섞어서)
      const count = (phone ? 18 : 36) - land.length;
      const free = PLATE.map((_, i) => i).filter((i) => !used.has(i));
      for (let i = free.length - 1; i > 0; i--) {
        const j = Math.floor(R() * (i + 1));
        [free[i], free[j]] = [free[j], free[i]];
      }
      const pour = free
        .slice(0, count)
        .map((hole) => ({ hole, key: PLATE[hole][1] + R() * 60 }))
        .sort((a, b) => a.key - b.key)
        .map((s, k, arr) => ({
          hole: s.hole,
          u: 0.02 + 0.76 * Math.pow((k + R()) / arr.length, 1.15),
          span: (phone ? 0.45 : 0.5) + R() * 0.5, // 다 떨어지는 데 드는 스크롤 (화면 높이 배)
          drift: (R() - 0.5) * 0.5, // 옆으로 흩어지는 정도 (화면 폭 배)
          size: phone ? 0.03 + R() * 0.04 : 0.012 + R() * 0.03, // 끝 크기 (화면 폭 배)
          fall: 1.5 + R() * 0.6, // 떨어질수록 빨라지는 정도
          turns: (R() < 0.5 ? -1 : 1) * (0.3 + R() * 0.9),
        }));
      const list = [...land, ...pour];

      const heroST = () => ScrollTrigger.getAll().find((st) => st.pin === hero);
      let M = null; // 잰 값 (새로 고침 때마다)

      function measure() {
        const sy = scrollY;
        const vw = innerWidth,
          vh = innerHeight;
        const st = heroST();
        const pinEnd = st ? st.end : hero.getBoundingClientRect().bottom + sy - vh;
        const pinStart = st ? st.start : pinEnd - vh;
        // 원판이 얹히는 때 = 늘린 고정 구간의 시작
        const plateDone = pinStart + (pinEnd - pinStart) / (1 + sunPin);
        const len = Math.max(1, pinEnd - plateDone);
        M = {
          vw,
          vh,
          plateDone,
          pinEnd,
          len,
          stars: list.map((s) => {
            const Rs = plateDone + s.u * len;
            if (s.land != null) {
              const a = anchors[s.land].getBoundingClientRect();
              const cx = a.left + a.width / 2,
                cy = a.top + a.height / 2 + sy;
              // 별 가운데가 화면 높이 62%에 왔을 때 내려앉는다
              const L = Math.max(Rs + vh * 0.8, cy - vh * 0.62);
              return { R: Rs, L, cx, cy, size: a.width };
            }
            return { R: Rs, L: Rs + vh * s.span, size: vw * s.size };
          }),
        };
      }

      // 구멍 자리 (화면 좌표)와 구멍 모양(반지름 11 단위의 두 축)
      function holeView(s) {
        if (stars3d) {
          const p = stars3d.project(s.hole);
          const c = lamp.getBoundingClientRect();
          if (p) return { x: c.left + p.x, y: c.top + p.y, a: p.ax / 11, b: p.ay / 11, c: p.bx / 11, d: p.by / 11 };
        }
        const h = hero.getBoundingClientRect();
        const r = (M.vw * 0.006) / 11;
        return { x: h.left + h.width / 2, y: h.top + h.height * 0.2, a: r, b: 0, c: 0, d: r };
      }

      let drawn = false;
      function render() {
        if (!M) return;
        const sy = scrollY;
        const { vw, vh } = M;

        // 문장: 쏟아지기 시작할 때 아래에서 올라오고, 고정이 풀리면 첫 화면과 함께 위로 지나간다
        const show = smooth(M.plateDone, M.plateDone + M.len * 0.16, sy);
        const away = Math.max(0, sy - M.pinEnd);
        line.style.opacity = show.toFixed(3);
        line.style.visibility = show > 0 && away < vh ? "visible" : "hidden";
        line.style.transform = `translate3d(0, ${((1 - show) * vh * 0.08 - away).toFixed(1)}px, 0)`;

        let any = false;
        list.forEach((s, i) => {
          const m = M.stars[i];
          if (stars3d) stars3d.hide(s.hole, sy >= m.R);
          const landed = s.land != null && sy >= m.L;
          if (s.land != null) anchors[s.land].style.visibility = landed ? "visible" : "";
          if (sy < m.R || sy >= m.L) return;
          if (!any) {
            fit(canvas.clientWidth, canvas.clientHeight);
            clear();
            ctx2d.fillStyle = color();
            any = true;
          }
          const t = clamp01((sy - m.R) / (m.L - m.R));
          const h = holeView(s);
          let x, y, grow;
          if (s.land != null) {
            // 가로는 일찍 가장자리 쪽으로, 세로는 별마다 다른 빠르기로 섹션 별 자리까지
            const kx = 1 - Math.pow(1 - t, phone ? 3.6 : 3.2);
            const ky = Math.pow(t, s.speed);
            x = h.x + (m.cx - h.x) * kx;
            y = h.y + (m.cy - sy - h.y) * ky;
            grow = Math.pow(t, 2.2);
          } else {
            // 구멍 바깥쪽으로 흩어지며 점점 빨라져 화면 아래로 빠져나간다
            const out = ((h.x - vw / 2) / vw) * 0.9 + s.drift;
            x = h.x + out * vw * (1 - Math.pow(1 - t, 1.6));
            y = h.y + (vh + m.size - h.y) * Math.pow(t, s.fall);
            grow = Math.pow(t, 1.2);
          }
          // 크기: 구멍 크기에서 끝 크기로
          const s0 = Math.hypot(h.a, h.b) * UNIT;
          const k = (s0 + (m.size - s0) * grow) / UNIT;
          // 회전: 구멍 각도에서 별마다 다른 바퀴 수만큼 (내려앉는 별은 끝에 바로 선다)
          const r0 = Math.atan2(h.b, h.a);
          const r1 = s.turns * 2 * Math.PI;
          const rot = r0 + (r1 - r0) * (1 - Math.pow(1 - t, 2));
          // 처음엔 구멍과 같은 누운 모양에서 빠져나오며 선다
          const w = smooth(0, phone ? 0.12 : 0.08, t);
          const cr = Math.cos(rot) * k,
            sr = Math.sin(rot) * k;
          star(x, y, h.a * (1 - w) + cr * w, h.b * (1 - w) + sr * w, h.c * (1 - w) - sr * w, h.d * (1 - w) + cr * w);
        });
        if (!any && drawn) clear();
        drawn = any;
      }

      const onRefresh = () => {
        measure();
        render();
      };
      ScrollTrigger.addEventListener("refresh", onRefresh);
      const st = ScrollTrigger.create({ start: 0, end: "max", onUpdate: render });
      // 쏟아지는 동안은 램프가 마우스를 따라 기울어도 구멍 자리를 따라간다
      const tick = () => {
        if (M && scrollY > M.plateDone - M.vh * 0.2 && scrollY < M.pinEnd + M.vh) render();
      };
      gsap.ticker.add(tick);
      measure();
      render();

      return () => {
        st.kill();
        gsap.ticker.remove(tick);
        ScrollTrigger.removeEventListener("refresh", onRefresh);
        clear();
        drawn = false;
        if (stars3d) list.forEach((s) => stars3d.hide(s.hole, false));
        anchors.forEach((a) => (a.style.visibility = ""));
        line.style.cssText = "";
        root.classList.remove("has-sunfall");
      };
    }
  );
})();
