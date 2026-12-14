/* 소개 페이지 위 메뉴: 지금 보고 있는 섹션의 링크에 aria-current를 붙여 굵게 보인다.
   메뉴 바로 아래 선을 지난 마지막 섹션이 지금 섹션. 첫 화면(히어로)에서는 아무것도 고르지 않는다. */
(() => {
  const links = [...document.querySelectorAll('.nav__links a[href^="#"]')];
  const items = links
    .map((a) => ({ a, el: document.getElementById(a.getAttribute("href").slice(1)) }))
    .filter((x) => x.el)
    .sort((p, q) => (p.el.compareDocumentPosition(q.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  if (!items.length) return;
  const nav = document.querySelector(".nav");
  let current = null;
  let queued = false;

  function update() {
    queued = false;
    const line = (nav ? nav.offsetHeight : 0) + innerHeight * 0.3;
    let next = null;
    for (const x of items) if (x.el.getBoundingClientRect().top <= line) next = x;
    // 페이지 끝까지 내리면 마지막 섹션
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) next = items[items.length - 1];
    if (next === current) return;
    if (current) current.a.removeAttribute("aria-current");
    if (next) next.a.setAttribute("aria-current", "true");
    current = next;
  }
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  update();
})();
