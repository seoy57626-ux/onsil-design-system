/* 소개 페이지 CONCEPT, STRUCTURE, PROCESS, TOOLS 섹션의 스크롤 움직임.
   첫 화면 원판과 같은 GSAP + ScrollTrigger를 쓴다. 첫 화면 움직임(hero-motion.js)은 건드리지 않는다.
   - 별: 페이지보다 조금 느리게 따라오고(패럴랙스), 섹션을 지나는 동안 천천히 돌며 살짝 기운다.
         스크롤 위치에 묶여 있어서 거꾸로 스크롤하면 거꾸로 돈다.
   - 큰 제목: 섹션에 들어오면 마스크 안에서 아래에서 위로 올라온다.
   - 설명: 제목보다 살짝 늦게 아래에서 올라온다.
   움직임 줄이기 설정이면 아무것도 움직이지 않고 처음부터 다 보인다. */
(() => {
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  const sections = [...document.querySelectorAll(".feature")];
  if (!sections.length) return;

  // 길이는 CSS 모션 토큰에서 읽는다 (ms → s)
  const css = getComputedStyle(document.documentElement);
  const sec = (name, fallback) => {
    const v = parseFloat(css.getPropertyValue(name));
    return (Number.isFinite(v) ? v : fallback) / 1000;
  };
  const CINEMATIC = sec("--motion-duration-cinematic", 800);
  const SLOW = sec("--motion-duration-slow", 400);
  const FAST = sec("--motion-duration-fast", 160);

  const mm = gsap.matchMedia();
  mm.add("(prefers-reduced-motion: no-preference)", () => {
    sections.forEach((section, i) => {
      const star = section.querySelector(".feature__star");
      const word = section.querySelector(".feature__word");
      const body = section.querySelector(".feature__body");
      const parts = body ? [...body.children] : [];
      // 별이 왼쪽이면 시계 방향, 오른쪽이면 반시계 방향으로 돈다
      const dir = section.classList.contains("feature--star-right") ? -1 : 1;

      if (star) {
        gsap.fromTo(
          star,
          { yPercent: -12, rotation: -20 * dir, rotationY: -14 * dir, rotationX: 8, transformPerspective: 1200 },
          {
            yPercent: 12,
            rotation: 20 * dir,
            rotationY: 14 * dir,
            rotationX: -8,
            ease: "none",
            scrollTrigger: { trigger: section, start: "top bottom", end: "bottom top", scrub: true },
          }
        );
      }

      const tl = gsap.timeline({
        scrollTrigger: { trigger: section, start: "top 80%", toggleActions: "play none none reverse" },
      });
      if (word) tl.from(word, { yPercent: 110, duration: CINEMATIC, ease: "power3.out" });
      if (parts.length) {
        tl.from(
          parts,
          { y: 48, autoAlpha: 0, duration: CINEMATIC, ease: "power3.out", stagger: FAST },
          word ? SLOW * 0.5 : 0
        );
      }
    });
  });
})();
