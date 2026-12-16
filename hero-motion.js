/* 첫 화면 움직임 (GSAP + ScrollTrigger)
   1) 인트로: 페이지가 가운데 세로 기둥에서 전체 화면으로 열린다 (1.5초, power3.inOut)
   2) 램프: 비틀린 자세(y 360°, x 54°, z 36°)에서 1.1초 만에 정면으로 풀린다 (power2.out)
   3) 스크롤: 첫 화면을 화면 폭 3배 길이 동안 고정, 그동안 램프가 y축으로 한 바퀴 돌며 화면 아래에서
      가운데로 올라온다 (scrub, power1.inOut). 화면 아래에 크게 걸친 상판과 그 위 이름이 함께 돌다가,
      후반에 이름은 원을 따라 화면 밖으로 나가고 상판은 작아지며 누워 램프 위 제자리에 얹힌다
   4) 마우스: 램프가 0.6초 늦게 따라 기운다 (quickTo, power3)
   5) 햇빛: 원판이 얹힌 뒤에도 고정 길이의 0.4배(data-sunfall-pin) 동안 더 고정한다. 그동안 별이 쏟아진다 (star-fall.js).
      타임라인 끝에 같은 비율의 빈 구간을 붙여 1~3의 스크롤 위치는 그대로다.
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
    // 원판이 얹힌 뒤 더 고정하는 비율 (햇빛이 쏟아지는 장면)
    const sunPin = parseFloat(hero.dataset.sunfallPin) || 0;
    const trigger = {
      trigger: hero,
      start: () => `top ${navHeight()}px`,
      end: () => `+=${dist() * (1 + sunPin)}`,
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
    // 5. 빈 구간: 원판이 얹힌 채로 고정 (고정 길이를 늘린 만큼 타임라인도 같은 비율로 늘린다)
    if (sunPin) tl.to({}, { duration: tl.duration() * sunPin });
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

  playIntro();
})();
