/* 첫 화면 움직임 (GSAP + ScrollTrigger)
   1) 인트로: 페이지가 가운데 세로 기둥에서 전체 화면으로 열린다 (1.5초, power3.inOut)
   2) 램프: 비틀린 자세(y 360°, x 54°, z 36°)에서 1.1초 만에 정면으로 풀린다 (power2.out)
   3) 스크롤: 첫 화면을 화면 폭 3배 길이 동안 고정, 그동안 램프가 y축으로 한 바퀴 돌며 화면 아래에서
      가운데로 올라온다 (scrub, power1.inOut). 화면 아래에 크게 걸친 상판과 그 위 이름이 함께 돌다가,
      후반에 이름은 원을 따라 화면 밖으로 나가고 상판은 작아지며 누워 램프 위 제자리에 얹힌다
   4) 마우스: 램프가 0.6초 늦게 따라 기운다 (quickTo, power3)
   5) 화분 목록: 마우스를 올리면 오른쪽 아래 상자가 아래에서 차오르고, 누르면 화면 전체로 커진 뒤 온실로 간다
   휴대폰도 데스크톱과 같은 순서로 하고, 원판 크기와 고정 길이만 세로 화면에 맞춘다. 4는 마우스가 있을 때만.
   모션 줄이기에서는 1~4를 하지 않는다. */
(function () {
  "use strict";
  const root = document.documentElement;
  const gsap = window.gsap;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // GSAP를 못 불러오면 인트로 가림만 풀고 정적인 화면으로 둔다
  if (!gsap || !window.ScrollTrigger) {
    root.classList.remove("intro-on");
    return;
  }
  gsap.registerPlugin(ScrollTrigger);
  // 휴대폰 사파리에서 스크롤할 때 주소창이 줄었다 늘었다 하며 화면 높이만 바뀌면 다시 계산하지 않는다
  // (첫 화면 높이는 100svh라 주소창과 상관없이 같다)
  ScrollTrigger.config({ ignoreMobileResize: true });

  const hero = document.querySelector("[data-hero]");
  const wheel = document.querySelector("[data-hero-wheel]");
  const lamp = document.getElementById("lamp3d");
  const rig = lamp && lamp.lampRig;
  const navHeight = () => document.querySelector(".nav")?.offsetHeight || 0;

  /* ---------- 1. 인트로 ---------- */
  function playIntro() {
    if (!root.classList.contains("intro-on")) return;
    const body = document.body;
    const W = innerWidth,
      H = innerHeight;
    const wide = W >= 967;
    const radius = parseFloat(getComputedStyle(root).getPropertyValue("--radius-lg")) || 16;
    const gutter = parseFloat(getComputedStyle(root).getPropertyValue("--space-xl")) || 24;
    const pw = wide ? W / 3 - gutter * 2 : W / 3;
    const ph = H * 0.7783;
    const top = wide ? H * 0.1103 : (H - ph) / 2;
    const r = { x: (W - pw) / 2, y: top, w: pw, h: ph, rx: radius };
    const apply = () => {
      body.style.clipPath = `inset(${r.y}px ${W - r.x - r.w}px ${H - r.y - r.h}px ${r.x}px round ${r.rx}px)`;
    };
    apply();
    gsap.to(r, {
      x: 0,
      y: 0,
      w: W,
      h: H,
      rx: 0,
      duration: 1.5,
      delay: 0.2,
      ease: "power3.inOut",
      onUpdate: apply,
      onComplete: () => {
        body.style.clipPath = "";
        root.classList.remove("intro-on");
        ScrollTrigger.refresh();
      },
    });
  }

  /* ---------- 2~4. 램프와 카드 원 ---------- */
  const mm = gsap.matchMedia();
  mm.add("(prefers-reduced-motion: no-preference)", () => {
    if (!hero || !wheel) return;
    hero.classList.add("is-wheel");
    // 고정 길이 = 화면 폭 3배. 세로로 긴 휴대폰은 첫 화면 높이 3배 (주소창과 상관없는 높이)
    const dist = () => Math.max(3 * innerWidth, 3 * hero.clientHeight);
    const trigger = {
      trigger: hero,
      start: () => `top ${navHeight()}px`,
      end: () => `+=${dist()}`,
      scrub: true,
      invalidateOnRefresh: true,
    };
    // 큰 상판 원: 반지름은 화면 높이의 0.6배(넓이가 좁으면 폭의 0.42배), 중심은 화면 아래 가운데.
    // 세로로 긴 화면(휴대폰)은 폭의 0.62배(높이의 0.45배를 넘지 않게)라 원이 화면 양옆에 조금 걸친다.
    // 같은 값을 3D 원판(rig.plate)과 이름 원(--plate-r)에 같이 준다
    const P = rig ? rig.plate : { m: 1, angle: 0 };
    const layout = () => {
      const W = hero.clientWidth,
        H = hero.clientHeight;
      const r = Math.round(H > W ? Math.min(H * 0.45, W * 0.62) : Math.min(H * 0.6, W * 0.42));
      hero.style.setProperty("--plate-r", r + "px");
      Object.assign(P, { cx: W / 2, cy: H, r });
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(hero);
    P.m = 0;
    // 이름 원과 원판, 램프 회전은 같은 고정 구간 하나에 묶는다
    // 0~0.5: 원판과 이름이 같이 -40°까지 돈다. 0.5부터: 원판은 작아지며 램프 위로 가고, 이름은 원을 따라 화면 밖으로
    const tl = gsap.timeline({ scrollTrigger: { ...trigger, pin: true, anticipatePin: 1 } });
    const turn = { angle: 0 };
    const sync = () => {
      gsap.set(wheel, { rotation: turn.angle });
      P.angle = turn.angle;
    };
    tl.to(turn, { angle: -40, ease: "none", duration: 0.5, onUpdate: sync }, 0);
    tl.to(turn, { angle: -160, ease: "power1.in", duration: 0.35, onUpdate: sync }, 0.5);
    tl.to(P, { m: 1, ease: "power2.inOut", duration: 0.5 }, 0.5);

    let onMove = null;
    if (rig) {
      gsap.from(rig.intro.rotation, {
        y: 2 * Math.PI,
        x: 0.3 * Math.PI,
        z: 0.2 * Math.PI,
        ease: "power2.out",
        duration: 1.1,
        delay: 0.3,
      });
      tl.to(rig.spin.rotation, { y: 2 * Math.PI, ease: "power1.inOut", duration: 1 }, 0);
      // 돌면서 화면 아래에서 가운데로 올라와 끝에는 전체가 보인다
      tl.to(rig.view, { rise: 1, ease: "power1.inOut", duration: 1 }, 0);

      // 레퍼런스 공식 그대로. 위치 1단위는 램프 크기의 1/50로 맞춤
      const unit = rig.size / 50;
      const q = (obj, key) => gsap.quickTo(obj, key, { duration: 0.6, ease: "power3" });
      const xTo = q(rig.mouse.position, "x"),
        yTo = q(rig.mouse.position, "y"),
        rYTo = q(rig.mouse.rotation, "y"),
        rXTo = q(rig.mouse.rotation, "x"),
        rZTo = q(rig.mouse.rotation, "z");
      onMove = (e) => {
        const nx = e.clientX / innerWidth - 0.5,
          ny = e.clientY / innerHeight - 0.5;
        xTo(2 * nx * unit);
        yTo(4 * -ny * unit);
        rYTo(nx / 2);
        rXTo((ny * Math.PI) / 12);
        rZTo(nx / 10);
      };
      if (matchMedia("(pointer: fine)").matches) addEventListener("mousemove", onMove);
    }
    return () => {
      hero.classList.remove("is-wheel");
      ro.disconnect();
      hero.style.removeProperty("--plate-r");
      gsap.set(wheel, { clearProps: "transform" });
      Object.assign(P, { m: 1, angle: 0 });
      if (onMove) removeEventListener("mousemove", onMove);
      if (rig) {
        rig.intro.rotation.set(0, 0, 0);
        rig.spin.rotation.set(0, 0, 0);
        rig.mouse.rotation.set(0, 0, 0);
        rig.mouse.position.set(0, 0, 0);
        rig.view.rise = 0;
      }
    };
  });

  /* ---------- 5. 화분 목록 ---------- */
  const pots = document.querySelector("[data-pots]");
  if (pots) {
    const RX = parseFloat(getComputedStyle(root).getPropertyValue("--radius-md")) || 8;
    const IN = reduce ? 0.0001 : 0.78; // 차오름
    const OUT = reduce ? 0.0001 : 0.3; // 사라짐
    const GROW = 1.2; // 누르면 화면 전체로
    const FROM = { left: { x: -40, y: 0 }, right: { x: 40, y: 0 }, top: { x: 0, y: -40 } };

    // 상자 크기와 위치(미리보기 칸 기준)
    function boxRect(W, H) {
      const cs = getComputedStyle(pots);
      const inset = parseFloat(cs.getPropertyValue("--box-inset")) || 24;
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;visibility:hidden;width:var(--box-w);height:var(--box-h)";
      pots.append(probe);
      const bw = probe.offsetWidth,
        bh = probe.offsetHeight;
      probe.remove();
      return { x: W - inset - bw, y: H - inset - bh, w: bw, h: bh };
    }

    const previews = new Map();
    let current = null;
    pots.querySelectorAll("[data-preview]").forEach((el) => {
      const p = {
        el,
        media: el.querySelector(".pots__media"),
        frame: el.querySelector(".pots__frame"),
        texts: [...el.querySelectorAll("[data-from]")],
        clip: { x: 0, y: 0, w: 0, h: 0, rx: 0 },
        zoom: { x: 0, y: 0, s: 1 },
        W: 1,
        H: 1,
      };
      previews.set(el.dataset.preview, p);
    });
    const drawClip = (p) => {
      const c = p.clip;
      p.media.style.clipPath = `inset(${c.y}px ${p.W - c.x - c.w}px ${p.H - c.y - c.h}px ${c.x}px round ${c.rx}px)`;
    };
    const drawZoom = (p) => {
      p.frame.style.transform = `translate(${p.zoom.x}px, ${p.zoom.y}px) scale(${p.zoom.s})`;
    };
    // 그림 칸은 화면 크기 그대로 두고 상자 높이에 맞춰 줄인다 (누르면 1배로 커진다)
    function place(p, W, H, active) {
      p.W = W;
      p.H = H;
      const b = boxRect(W, H);
      const s = b.h / H;
      Object.assign(p.zoom, { x: b.x - (W * s - b.w) / 2, y: b.y, s });
      Object.assign(p.clip, active ? { ...b, rx: RX } : { x: b.x, y: b.y + b.h, w: b.w, h: 0, rx: 0 });
      p.box = b;
      drawClip(p);
      drawZoom(p);
    }
    function layout() {
      const W = pots.clientWidth,
        H = pots.clientHeight;
      previews.forEach((p) => {
        if (!p.el.classList.contains("is-expanding")) place(p, W, H, p === current);
      });
    }
    layout();
    if (window.ResizeObserver) new ResizeObserver(layout).observe(pots);

    function toggle(p, on) {
      const b = p.box;
      gsap.killTweensOf([p.clip, ...p.texts]);
      gsap.to(p.texts, {
        autoAlpha: on ? 1 : 0,
        x: (i, t) => (on ? 0 : FROM[t.dataset.from].x),
        y: (i, t) => (on ? 0 : FROM[t.dataset.from].y),
        duration: on ? IN : OUT,
        ease: "power3.out",
      });
      const to = on ? { y: b.y, h: b.h, rx: RX } : { y: b.y + b.h, h: 0, rx: 0 };
      gsap.to(p.clip, { ...to, duration: on ? IN : OUT, ease: "power3.out", onUpdate: () => drawClip(p) });
    }
    // 처음에는 글자를 들어올 자리(40px 바깥)에 둔다
    previews.forEach((p) => p.texts.forEach((t) => gsap.set(t, { autoAlpha: 0, ...FROM[t.dataset.from] })));

    function activate(key) {
      const p = previews.get(key) || null;
      if (p === current) return;
      if (current) toggle(current, false);
      current = p;
      pots.querySelectorAll("[data-pot]").forEach((a) => a.classList.toggle("is-active", a.dataset.pot === key));
      if (p) toggle(p, true);
    }

    let leaving = false;
    pots.querySelectorAll("[data-pot]").forEach((a) => {
      a.addEventListener("mouseenter", () => activate(a.dataset.pot));
      a.addEventListener("focus", () => activate(a.dataset.pot));
      a.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1 || leaving) return;
        const p = previews.get(a.dataset.pot);
        if (!p || reduce) return; // 모션 줄이기: 바로 이동
        e.preventDefault();
        leaving = true;
        // 미리보기를 화면 고정으로 바꾸고, 지금 모습 그대로 화면 좌표로 옮긴 뒤 키운다
        const r = pots.getBoundingClientRect();
        gsap.killTweensOf(p.clip);
        p.el.classList.add("is-expanding");
        const W = innerWidth,
          H = innerHeight;
        p.W = W;
        p.H = H;
        p.clip.x += r.left;
        p.clip.y += r.top;
        p.zoom.x += r.left;
        p.zoom.y += r.top;
        // 아직 차오르지 않았으면(휴대폰에서 바로 누름) 상자 아래 변에서 시작
        drawClip(p);
        drawZoom(p);
        gsap.to(p.clip, { x: 0, y: 0, w: W, h: H, rx: 0, duration: GROW, ease: "power4.inOut", onUpdate: () => drawClip(p) });
        gsap.to(p.zoom, {
          x: 0,
          y: 0,
          s: 1,
          duration: GROW,
          ease: "power4.inOut",
          onUpdate: () => drawZoom(p),
          onComplete: () => (location.href = a.href),
        });
      });
    });
    pots.querySelector(".pots__list").addEventListener("mouseleave", () => activate(null));

    // 뒤로 가기로 돌아오면 커진 상자를 되돌린다
    addEventListener("pageshow", (e) => {
      if (!e.persisted) return;
      leaving = false;
      current = null;
      previews.forEach((p) => {
        p.el.classList.remove("is-expanding");
        gsap.set(p.texts, { autoAlpha: 0 });
      });
      pots.querySelectorAll("[data-pot]").forEach((a) => a.classList.remove("is-active"));
      layout();
    });
  }

  playIntro();
})();
