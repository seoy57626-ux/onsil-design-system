/* 상판에서 떨어진 별들 (index.html)
   첫 화면 원판이 램프 위에 내려앉은 뒤, 상판 맨 위쪽 별 구멍에서 별이 하나씩 빠져나와 떨어진다.
   - 별 4개는 CONCEPT(왼쪽), STRUCTURE(오른쪽), PROCESS(왼쪽), TOOLS(오른쪽)의 별 자리(.feature__star)에 내려앉는다.
   - 나머지 작은 별 몇 개는 섹션 사이를 천천히 지나 화면 밖으로 사라진다.
   - 자리, 크기, 회전은 모두 스크롤 위치로 정해진다. 거꾸로 스크롤하면 거꾸로 올라가 구멍에 다시 끼워진다.
   - 빠져나간 별의 구멍은 3D 상판에서 빈 구멍으로 남는다 (lamp-scene.js lampRig.stars).
   첫 화면(hero-motion.js)과 같은 GSAP ScrollTrigger를 쓰고, 첫 화면 고정 구간이 끝난 뒤에만 움직인다.
   움직임 줄이기 설정이면 아무것도 하지 않는다: 섹션마다 별이 제자리에 그대로 보인다(CSS). */
(() => {
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  const root = document.documentElement;
  const hero = document.querySelector("[data-hero]");
  const lamp = document.getElementById("lamp3d");
  const layer = document.querySelector("[data-starfall]");
  const anchors = [...document.querySelectorAll(".feature .feature__star")];
  if (!hero || !layer || !anchors.length) return;

  // 별 요소 기본 크기(px, CSS 토큰 --starfall-base). 실제 크기는 변환으로
  const BASE = parseFloat(getComputedStyle(root).getPropertyValue("--starfall-base")) || 100;
  const HALF = BASE / 2;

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

  const smooth = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  const mm = gsap.matchMedia();
  mm.add(
    { motion: "(prefers-reduced-motion: no-preference)", phone: "(max-width: 767px)" },
    (ctx) => {
      if (!ctx.conditions.motion) return;
      const phone = ctx.conditions.phone;
      const rig = lamp && lamp.lampRig;
      const stars3d = rig && rig.stars;

      /* 별 목록. order는 빠져나오는 순서
         land: 내려앉을 섹션 번호, 없으면 지나가는 작은 별 (끝 x는 화면 폭 비율, 크기는 화면 폭 비율) */
      const TOP = -82.5,
        ROW2 = -55;
      const list = [
        { hole: holeAt(-55, TOP), land: 0, order: 0, speed: 1.15, turns: 0.75 },
        { hole: holeAt(0, TOP), order: 1, endX: phone ? -0.12 : 0.04, size: phone ? 0.05 : 0.03, span: 2.2, speed: 0.9, turns: -1 },
        { hole: holeAt(55, TOP), land: 1, order: 2, speed: 0.95, turns: -0.5 },
        { hole: holeAt(-27.5, TOP), land: 2, order: 3, speed: 1.25, turns: 1 },
        { hole: holeAt(-82.5, ROW2), order: 4, endX: phone ? 1.12 : 0.96, size: phone ? 0.04 : 0.024, span: 3, speed: 1.1, turns: 0.5 },
        { hole: holeAt(27.5, TOP), land: 3, order: 5, speed: 0.85, turns: -0.75 },
        ...(phone
          ? []
          : [
              { hole: holeAt(82.5, ROW2), order: 6, endX: 0.12, size: 0.02, span: 2.6, speed: 0.8, turns: -0.5 },
              { hole: holeAt(0, ROW2), order: 7, endX: 0.9, size: 0.028, span: 3.4, speed: 1, turns: 0.75 },
            ]),
      ].filter((s) => s.hole >= 0);

      root.classList.add("has-starfall");
      const els = list.map(() => {
        const el = document.createElement("span");
        el.className = "starfall__star";
        el.hidden = true;
        layer.append(el);
        return el;
      });

      const heroST = () => ScrollTrigger.getAll().find((st) => st.pin === hero);
      let M = null; // 잰 값 (새로 고침 때마다)

      function measure() {
        const sy = scrollY,
          sx = scrollX;
        const vh = innerHeight,
          vw = innerWidth;
        const lr = layer.getBoundingClientRect();
        const st = heroST();
        const heroEnd = st ? st.end : hero.getBoundingClientRect().bottom + sy - vh;
        const gap = vh * (phone ? 0.06 : 0.08);
        M = {
          vh,
          vw,
          ox: lr.left + sx,
          oy: lr.top + sy,
          heroEnd,
          stars: list.map((s) => {
            const R = heroEnd + s.order * gap;
            if (s.land != null) {
              const a = anchors[s.land].getBoundingClientRect();
              const cx = a.left + a.width / 2 + sx,
                cy = a.top + a.height / 2 + sy;
              // 별 가운데가 화면 높이 62%에 왔을 때 내려앉는다
              const L = Math.max(R + vh * 0.8, cy - vh * 0.62);
              return { R, L, ex: cx, ey: cy, size: a.width, rot: 0 };
            }
            const L = R + vh * s.span;
            const size = vw * s.size;
            // 화면 아래 밖으로 나가는 자리 (휴대폰은 글자 칸을 피해 옆으로 빠진다)
            return { R, L, ex: vw * s.endX + sx, ey: L + vh * 1.1 + size, size, rot: 0, pass: true };
          }),
        };
      }

      // 구멍 자리 (문서 좌표). 3D가 없으면 첫 화면 가운데에서 시작
      function holeDoc(i, s) {
        const sy = scrollY,
          sx = scrollX;
        if (stars3d) {
          const p = stars3d.project(s.hole);
          const c = lamp.getBoundingClientRect();
          if (p) return { x: c.left + p.x + sx, y: c.top + p.y + sy, a: p.ax, b: p.ay, c: p.bx, d: p.by };
        }
        const h = hero.getBoundingClientRect();
        const r = M.vw * 0.006;
        return { x: h.left + h.width / 2 + sx, y: h.top + h.height * 0.45 + sy, a: r, b: 0, c: 0, d: r };
      }

      function render() {
        if (!M) return;
        const sy = scrollY;
        list.forEach((s, i) => {
          const m = M.stars[i];
          const el = els[i];
          const out = sy < m.R || (m.pass && sy > m.L);
          if (stars3d) stars3d.hide(s.hole, sy >= m.R);
          el.hidden = out;
          if (out) return;
          const t = clamp01((sy - m.R) / (m.L - m.R));
          const h = holeDoc(i, s);
          // 자리: 가로는 일찍 가장자리 쪽으로(휴대폰은 더 빨리), 세로는 별마다 다른 빠르기
          const kx = 1 - Math.pow(1 - t, phone ? 3.6 : 3.2);
          const ky = Math.pow(t, s.speed);
          const x = h.x + (m.ex - h.x) * kx - M.ox;
          const y = h.y + (m.ey - h.y) * ky - M.oy;
          // 크기: 구멍 크기에서 점점 커진다 (끝에서 가장 빨리)
          const s0 = Math.hypot(h.a, h.b) * 2;
          const size = s0 + (m.size - s0) * Math.pow(t, m.pass ? 1.2 : 2.2);
          // 회전: 구멍 각도에서 별마다 다른 바퀴 수만큼 돌아 내려앉을 때 바로 선다
          const r0 = Math.atan2(h.b, h.a);
          const r1 = ((m.rot + s.turns * 360) * Math.PI) / 180;
          const rot = r0 + (r1 - r0) * (1 - Math.pow(1 - t, 2));
          const k = size / BASE;
          const ta = Math.cos(rot) * k,
            tb = Math.sin(rot) * k,
            tc = -Math.sin(rot) * k,
            td = Math.cos(rot) * k;
          // 처음엔 구멍과 같은 기울어진 모양(누운 별)에서 빠져나오며 선다
          const w = smooth(0, phone ? 0.12 : 0.08, t);
          const a = (h.a / HALF) * (1 - w) + ta * w,
            b = (h.b / HALF) * (1 - w) + tb * w,
            c = (h.c / HALF) * (1 - w) + tc * w,
            d = (h.d / HALF) * (1 - w) + td * w;
          el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) matrix(${a.toFixed(4)}, ${b.toFixed(4)}, ${c.toFixed(4)}, ${d.toFixed(4)}, 0, 0)`;
        });
      }

      const onRefresh = () => {
        measure();
        render();
      };
      ScrollTrigger.addEventListener("refresh", onRefresh);
      const st = ScrollTrigger.create({ start: 0, end: "max", onUpdate: render });
      // 빠져나오는 동안은 램프가 마우스를 따라 기울어도 구멍 자리를 따라간다
      const tick = () => {
        if (M && scrollY > M.heroEnd - M.vh && scrollY < M.heroEnd + M.vh * 1.5) render();
      };
      gsap.ticker.add(tick);
      measure();
      render();

      return () => {
        st.kill();
        gsap.ticker.remove(tick);
        ScrollTrigger.removeEventListener("refresh", onRefresh);
        els.forEach((el) => el.remove());
        if (stars3d) list.forEach((s) => stars3d.hide(s.hole, false));
        root.classList.remove("has-starfall");
      };
    }
  );
})();
