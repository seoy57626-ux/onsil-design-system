/* 디자인 시스템 섹션(index.html #ds): style.css의 :root 토큰 이름을 모으고,
   값은 getComputedStyle로 읽어 채운다. 토큰을 고치면 이 문서도 같이 바뀐다. */
(() => {
  const root = document.querySelector("#ds");
  if (!root) return;

  // style.css의 :root 규칙에 적힌 사용자 정의 속성 이름을 순서대로 모은다
  function tokenNames() {
    const names = [];
    for (const sheet of document.styleSheets) {
      if (!sheet.href || !sheet.href.includes("style.css")) continue;
      let rules;
      try {
        rules = sheet.cssRules;
      } catch (e) {
        continue;
      }
      for (const rule of rules) {
        if (!(rule instanceof CSSStyleRule) || !rule.selectorText.startsWith(":root")) continue;
        for (let i = 0; i < rule.style.length; i++) {
          const n = rule.style[i];
          if (n.startsWith("--") && !names.includes(n)) names.push(n);
        }
      }
    }
    return names;
  }

  const css = getComputedStyle(document.documentElement);
  const value = (n) => css.getPropertyValue(n).trim().replace(/\s+/g, " ");
  const all = tokenNames();
  const pick = (re, skip) => all.filter((n) => re.test(n) && !(skip && skip.test(n)));

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function meta(li, n) {
    li.append(el("p", "ds__token t-mono-s", n), el("p", "ds__value", value(n)));
  }
  function fill(key, names, build) {
    const list = root.querySelector(`[data-ds="${key}"]`);
    if (!list) return;
    list.replaceChildren(...names.map(build));
  }

  fill("color", pick(/^--color-/), (n) => {
    const li = el("li", "ds__color");
    const chip = el("span", "ds__chip");
    chip.style.background = `var(${n})`;
    li.append(chip);
    meta(li, n);
    return li;
  });

  fill("font", pick(/^--font-/, /pixel/), (n) => {
    const li = el("li", "ds__row ds__row--line");
    const s = el("span", "ds__sample", "Onsil 온실 27.0°C");
    s.style.font = "var(--text-heading-h2)";
    s.style.fontFamily = `var(${n})`;
    li.append(s);
    meta(li, n);
    return li;
  });

  fill("text", pick(/^--text-/, /-size$|max-width|pixel/), (n) => {
    const li = el("li", "ds__row ds__row--line");
    const s = el("span", "ds__sample", /tech/.test(n) ? "Onsil" : "온실 Onsil");
    s.style.font = `var(${n})`;
    li.append(s);
    meta(li, n);
    return li;
  });

  fill("space", pick(/^--space-/), (n) => {
    const li = el("li", "ds__row ds__row--line");
    const bar = el("span", "ds__bar");
    bar.style.width = `var(${n})`;
    li.append(bar);
    meta(li, n);
    return li;
  });

  fill("radius", pick(/^--radius-/), (n) => {
    const li = el("li", "ds__row ds__row--line");
    const c = el("span", "ds__corner");
    c.style.borderRadius = `var(${n})`;
    li.append(c);
    meta(li, n);
    return li;
  });
})();
