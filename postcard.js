/* 엽서 만들기 (garden.html 컬렉션 Greenhouse)
   1) "엽서 만들기"를 누르면 지금 보이는 Greenhouse 배치(그림, 캔버스)를 한 장으로 캡처한다.
   2) 같은 페이지의 엽서 창에서 왼쪽은 캡처, 오른쪽은 글 쓰는 줄 4개와 우표 칸.
   3) 우표 칸을 누르면 모은 식물 중 하나를 골라 톱니 모양 우표로 넣는다.
   4) "엽서 저장"은 같은 배치 표(LAYOUT)로 캔버스에 다시 그려 PNG(가로 2960px)로 저장한다.
   색과 글꼴은 style.css 토큰을 읽어 쓴다. 배치 저장(pos_x, pos_y, pos_scale)은 건드리지 않는다. */
(() => {
  "use strict";

  const dialog = document.querySelector("[data-postcard]");
  const openBtn = document.querySelector("[data-postcard-open]");
  const space = document.querySelector("[data-greenhouse-space]");
  if (!dialog || !openBtn || !space) return;

  const $ = (s) => dialog.querySelector(s);
  const card = $("[data-postcard-card]");
  const shotImg = $("[data-postcard-shot]");
  const stampBtn = $("[data-postcard-stamp]");
  const stampArt = $("[data-postcard-stamp-art]");
  const picker = $("[data-postcard-picker]");
  const plantList = $("[data-postcard-plants]");
  const lines = [...dialog.querySelectorAll("[data-postcard-line]")];
  const status = $("[data-postcard-status]");

  /* 엽서 배치 표. 단위는 엽서 1mm (가로 148, 세로 100). 화면과 저장 PNG가 같은 표를 쓴다. */
  const LAYOUT = {
    w: 148,
    h: 100,
    brand: { y: 7, size: 2.6, star: 2.6, gap: 1.2 },
    url: { y: 94, size: 2.1 },
    divider: { x: 74, top: 15, bottom: 85 },
    shot: { x: 8, y: 22, w: 60 }, // 높이는 캡처 비율(8:5)로
    meta: { x: 8, y: 66, size: 2.6, gap: 4.2 },
    stamp: { x: 115, y: 15, w: 25, h: 30, hole: 0.85, step: 2.6, inset: 2.4, name: 1.9 },
    lines: { x: 80, w: 60, ys: [54, 63, 72, 81], size: 4, lift: 1.7 },
  };
  const CAPTURE_W = 1600; // 캡처 캔버스 너비 (8:5)
  const EXPORT_W = 2960; // 저장 PNG 너비 (148mm × 20)

  const token = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const colors = () => ({
    paper: token("--color-bg-surface"),
    text: token("--color-text-primary"),
    muted: token("--color-text-secondary"),
    line: token("--color-border-strong"),
    hairline: token("--color-border-hairline"),
    stampBg: token("--color-bg-accent-soft"),
    star: token("--color-bg-accent"),
  });
  const fonts = () => ({ tech: token("--font-tech"), kr: token("--font-sans-kr"), mono: token("--font-mono") });

  let capture = null; // 캡처 캔버스
  let stamp = null; // { variety, en, ko, img }
  let lastFocus = null;

  /* ---------- 1. Greenhouse 캡처 ---------- */
  const loaded = (img) => (img.complete && img.naturalWidth ? Promise.resolve() : img.decode().catch(() => {}));

  function visible(el, stop) {
    for (let e = el; e && e !== stop.parentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.02) return false;
    }
    return true;
  }
  // 그림이 칸 안에서 비율을 지키며 들어간 실제 자리 (object-fit: contain)
  function contentRect(el, r) {
    const nw = el.naturalWidth || el.width;
    const nh = el.naturalHeight || el.height;
    if (!nw || !nh || getComputedStyle(el).objectFit !== "contain") return r;
    const s = Math.min(r.width / nw, r.height / nh);
    const w = nw * s;
    const h = nh * s;
    return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
  }
  function filterOf(el, stop) {
    const list = [];
    for (let e = el.parentElement; e && e !== stop; e = e.parentElement) {
      const f = getComputedStyle(e).filter;
      if (f && f !== "none") list.unshift(f);
    }
    return list.join(" ") || "none";
  }

  async function captureSpace() {
    const box = space.getBoundingClientRect();
    const s = CAPTURE_W / box.width;
    const c = document.createElement("canvas");
    c.width = CAPTURE_W;
    c.height = Math.round(box.height * s);
    const ctx = c.getContext("2d");
    const pots = [...space.querySelectorAll(".greenhouse__pot")].sort(
      (a, b) => (parseInt(a.style.zIndex, 10) || 0) - (parseInt(b.style.zIndex, 10) || 0)
    );
    await Promise.all(pots.flatMap((p) => [...p.querySelectorAll("img")].map(loaded)));
    for (const pot of pots) {
      for (const el of pot.querySelectorAll("img, canvas, .plant__fruit")) {
        if (!visible(el, pot)) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        ctx.save();
        ctx.filter = filterOf(el, pot);
        const isImg = el.tagName === "IMG" || el.tagName === "CANVAS";
        if (isImg) {
          const q = el.tagName === "IMG" ? contentRect(el, r) : r;
          // 3D 캔버스는 preserveDrawingBuffer라 지금 그려진 장면이 그대로 들어간다
          try {
            ctx.drawImage(el, (q.left - box.left) * s, (q.top - box.top) * s, q.width * s, q.height * s);
          } catch (e) {
            /* 그림을 못 읽으면 건너뛴다 */
          }
        } else {
          // 그림 파일이 없는 열매(동그라미)
          ctx.fillStyle = getComputedStyle(el).backgroundColor;
          ctx.beginPath();
          ctx.ellipse(
            (r.left + r.width / 2 - box.left) * s,
            (r.top + r.height / 2 - box.top) * s,
            (r.width / 2) * s,
            (r.height / 2) * s,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      }
    }
    return c;
  }

  /* ---------- 2. 우표 (화면과 저장이 같은 함수로 그린다) ---------- */
  // x, y, w, h는 px, u는 1mm의 px
  function drawStamp(ctx, x, y, w, h, u, plant, col, font) {
    const S = LAYOUT.stamp;
    const off = document.createElement("canvas");
    off.width = Math.ceil(w);
    off.height = Math.ceil(h);
    const o = off.getContext("2d");
    o.fillStyle = col.paper;
    o.fillRect(0, 0, w, h);
    const ins = S.inset * u;
    o.fillStyle = col.stampBg;
    o.fillRect(ins, ins, w - ins * 2, h - ins * 2);
    if (plant && plant.img) {
      const nameH = S.name * u * 2.4;
      const aw = w - ins * 2 - u * 2;
      const ah = h - ins * 2 - nameH - u;
      const im = plant.img;
      const k = Math.min(aw / im.naturalWidth, ah / im.naturalHeight);
      const iw = im.naturalWidth * k;
      const ih = im.naturalHeight * k;
      o.drawImage(im, (w - iw) / 2, ins + u * 0.5 + (ah - ih) / 2, iw, ih);
      o.fillStyle = col.text;
      o.font = `${S.name * u}px ${font.tech}`;
      o.textAlign = "center";
      o.textBaseline = "alphabetic";
      o.fillText(plant.en, w / 2, h - ins - S.name * u * 0.7, w - ins * 2 - u);
    }
    // 가장자리 톱니: 반원 구멍을 같은 간격으로 뚫는다
    o.globalCompositeOperation = "destination-out";
    const r = S.hole * u;
    const nx = Math.max(2, Math.round(w / (S.step * u)));
    const ny = Math.max(2, Math.round(h / (S.step * u)));
    o.beginPath();
    for (let i = 0; i <= nx; i++) {
      const cx = (w / nx) * i;
      o.moveTo(cx + r, 0);
      o.arc(cx, 0, r, 0, Math.PI * 2);
      o.moveTo(cx + r, h);
      o.arc(cx, h, r, 0, Math.PI * 2);
    }
    for (let j = 1; j < ny; j++) {
      const cy = (h / ny) * j;
      o.moveTo(r, cy);
      o.arc(0, cy, r, 0, Math.PI * 2);
      o.moveTo(w + r, cy);
      o.arc(w, cy, r, 0, Math.PI * 2);
    }
    o.fill();
    // 흰 엽서 위에서 우표 가장자리가 보이게 얇은 그림자
    ctx.save();
    ctx.shadowColor = col.line;
    ctx.shadowBlur = u * 0.5;
    ctx.drawImage(off, x, y, w, h);
    ctx.restore();
  }

  function paintStampPreview() {
    const r = stampArt.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    // 캔버스는 우표 칸보다 사방 1mm 크다 (그림자 자리, CSS와 같게)
    const S = LAYOUT.stamp;
    const u = (r.width / (S.w + 2)) * dpr;
    const pad = u;
    stampArt.width = Math.round(r.width * dpr);
    stampArt.height = Math.round(r.height * dpr);
    const ctx = stampArt.getContext("2d");
    ctx.clearRect(0, 0, stampArt.width, stampArt.height);
    if (stamp) drawStamp(ctx, pad, pad, stampArt.width - pad * 2, stampArt.height - pad * 2, u, stamp, colors(), fonts());
    stampBtn.classList.toggle("has-stamp", Boolean(stamp));
    stampBtn.setAttribute("aria-label", stamp ? `우표 ${stamp.ko}. 눌러서 바꾸기` : "우표 고르기");
  }

  /* ---------- 3. 모은 식물 목록 (우표 고르기) ---------- */
  function collected() {
    const seen = new Map();
    space.querySelectorAll(".greenhouse__pot").forEach((pot) => {
      const key = pot.dataset.variety || pot.getAttribute("aria-label");
      const img = pot.querySelector(".plant__layer img");
      if (!key || seen.has(key) || !img) return;
      seen.set(key, { variety: key, en: pot.dataset.en || pot.getAttribute("aria-label"), ko: pot.getAttribute("aria-label"), src: img.currentSrc || img.src });
    });
    return [...seen.values()];
  }

  function renderPicker() {
    plantList.replaceChildren(
      ...collected().map((p) => {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.className = "postcard__plant";
        b.setAttribute("aria-pressed", String(Boolean(stamp && stamp.variety === p.variety)));
        const im = document.createElement("img");
        im.src = p.src;
        im.alt = "";
        const name = document.createElement("span");
        name.className = "postcard__plant-name";
        name.lang = "en";
        name.textContent = p.en;
        const ko = document.createElement("span");
        ko.className = "sr-only";
        ko.textContent = ` ${p.ko}`;
        b.append(im, name, ko);
        b.addEventListener("click", async () => {
          const img = new Image();
          img.src = p.src;
          await loaded(img);
          stamp = { ...p, img };
          await document.fonts.load(`10px ${fonts().tech}`);
          paintStampPreview();
          prepare();
          picker.hidden = true;
          stampBtn.focus();
        });
        li.append(b);
        return li;
      })
    );
  }

  stampBtn.addEventListener("click", () => {
    if (picker.hidden) renderPicker();
    picker.hidden = !picker.hidden;
    if (!picker.hidden) picker.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });

  /* ---------- 4. 열기, 닫기 ---------- */
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  };

  function place() {
    // 화면의 엽서를 배치 표대로 놓는다 (퍼센트)
    const L = LAYOUT;
    const pct = (v, total) => `${((v / total) * 100).toFixed(4)}%`;
    const set = (el, x, y, w, h) => {
      if (x != null) el.style.left = pct(x, L.w);
      if (y != null) el.style.top = pct(y, L.h);
      if (w != null) el.style.width = pct(w, L.w);
      if (h != null) el.style.height = pct(h, L.h);
    };
    const shotH = capture ? (L.shot.w * capture.height) / capture.width : (L.shot.w * 5) / 8;
    set(shotImg, L.shot.x, L.shot.y, L.shot.w, shotH);
    const metas = dialog.querySelectorAll(".postcard__meta");
    metas.forEach((m, i) => set(m, L.meta.x, L.meta.y + L.meta.gap * i - L.meta.size * 0.85));
    set($(".postcard__divider"), L.divider.x, L.divider.top, null, L.divider.bottom - L.divider.top);
    set(stampBtn, L.stamp.x, L.stamp.y, L.stamp.w, L.stamp.h);
    lines.forEach((inp, i) => set(inp, L.lines.x, L.lines.ys[i] - L.lines.size * 1.6, L.lines.w, L.lines.size * 1.6));
  }

  async function open() {
    status.textContent = "";
    openBtn.disabled = true;
    try {
      capture = await captureSpace();
    } finally {
      openBtn.disabled = false;
    }
    shotImg.src = capture.toDataURL("image/png");
    const count = space.querySelectorAll(".greenhouse__pot").length;
    $("[data-postcard-date]").textContent = today();
    $("[data-postcard-count]").textContent = `모은 식물 ${count}개`;
    place();
    picker.hidden = true;
    lastFocus = document.activeElement;
    dialog.showModal();
    paintStampPreview();
    prepare();
    lines[0].focus({ preventScroll: true });
  }

  openBtn.addEventListener("click", open);
  $("[data-postcard-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    picker.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  });
  window.addEventListener("resize", () => {
    if (dialog.open) paintStampPreview();
  });

  /* ---------- 5. 저장 ---------- */
  function loadStar(color, px) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = c.height = Math.ceil(px);
        const x = c.getContext("2d");
        x.drawImage(img, 0, 0, c.width, c.height);
        x.globalCompositeOperation = "source-in";
        x.fillStyle = color;
        x.fillRect(0, 0, c.width, c.height);
        resolve(c);
      };
      img.onerror = () => resolve(null);
      img.src = "images/onsil_star.svg";
    });
  }

  async function render() {
    const L = LAYOUT;
    const u = EXPORT_W / L.w; // 1mm = 20px
    const c = document.createElement("canvas");
    c.width = EXPORT_W;
    c.height = Math.round(L.h * u);
    const ctx = c.getContext("2d");
    const col = colors();
    const font = fonts();
    await Promise.all([document.fonts.load(`20px ${font.tech}`), document.fonts.load(`20px ${font.kr}`)]);
    const hair = Math.max(2, parseFloat(token("--border-width-hairline")) * 2);

    ctx.fillStyle = col.paper;
    ctx.fillRect(0, 0, c.width, c.height);

    // 위 가운데 별과 ONSIL
    const bs = L.brand.size * u;
    ctx.font = `${bs}px ${font.tech}`;
    const tw = ctx.measureText("ONSIL").width;
    const star = await loadStar(col.star, L.brand.star * u);
    const total = (star ? L.brand.star * u + L.brand.gap * u : 0) + tw;
    let bx = (c.width - total) / 2;
    if (star) {
      ctx.drawImage(star, bx, L.brand.y * u - L.brand.star * u * 0.5 - bs * 0.35);
      bx += L.brand.star * u + L.brand.gap * u;
    }
    ctx.fillStyle = col.text;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillText("ONSIL", bx, L.brand.y * u);

    // 아래 가운데 주소
    ctx.font = `${L.url.size * u}px ${font.tech}`;
    ctx.fillStyle = col.muted;
    ctx.textAlign = "center";
    ctx.fillText($(".postcard__url").textContent, c.width / 2, L.url.y * u);

    // 가운데 세로선
    ctx.fillStyle = col.line;
    ctx.fillRect(L.divider.x * u - hair / 2, L.divider.top * u, hair, (L.divider.bottom - L.divider.top) * u);

    // 왼쪽: 캡처, 날짜, 모은 식물 수
    if (capture) {
      const sw = L.shot.w * u;
      ctx.drawImage(capture, L.shot.x * u, L.shot.y * u, sw, (sw * capture.height) / capture.width);
    }
    ctx.font = `${L.meta.size * u}px ${font.kr}`;
    ctx.fillStyle = col.muted;
    ctx.textAlign = "left";
    dialog.querySelectorAll(".postcard__meta").forEach((m, i) => ctx.fillText(m.textContent, L.meta.x * u, (L.meta.y + L.meta.gap * i) * u));

    // 오른쪽: 줄과 글
    ctx.font = `${L.lines.size * u}px ${font.kr}`;
    lines.forEach((inp, i) => {
      const y = L.lines.ys[i] * u;
      ctx.fillStyle = col.line;
      ctx.fillRect(L.lines.x * u, y - hair / 2, L.lines.w * u, hair);
      if (inp.value.trim()) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(L.lines.x * u, y - L.lines.size * u * 1.6, L.lines.w * u, L.lines.size * u * 1.6);
        ctx.clip();
        ctx.fillStyle = col.text;
        ctx.fillText(inp.value, L.lines.x * u, y - L.lines.lift * u);
        ctx.restore();
      }
    });

    // 우표 (없으면 빈 칸 점선)
    const S = L.stamp;
    if (stamp) {
      drawStamp(ctx, S.x * u, S.y * u, S.w * u, S.h * u, u, stamp, col, font);
    } else {
      ctx.save();
      ctx.strokeStyle = col.hairline;
      ctx.lineWidth = hair;
      ctx.setLineDash([u, u * 0.8]);
      ctx.strokeRect(S.x * u, S.y * u, S.w * u, S.h * u);
      ctx.restore();
    }
    return c;
  }

  // 저장 PNG를 미리 만들어 둔다. 휴대폰 공유 시트는 누른 직후에만 열리므로, 누를 때는 기다리지 않고 바로 연다.
  let ready = null; // { blob, stamp }
  let readyTimer = 0;
  let readyJob = null;
  function prepare() {
    ready = null;
    clearTimeout(readyTimer);
    readyTimer = setTimeout(() => {
      const job = (readyJob = render()
        .then((c) => new Promise((r) => c.toBlob(r, "image/png")))
        .then((blob) => {
          if (job === readyJob) ready = { blob };
          return blob;
        }));
    }, 250);
  }
  lines.forEach((inp) => inp.addEventListener("input", prepare));

  const fileName = () => `onsil-postcard-${today().replaceAll(".", "")}.png`;

  function download(blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName();
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    status.textContent = "PNG로 저장했다";
  }

  async function save() {
    const phone = matchMedia("(pointer: coarse)").matches;
    let blob = ready && ready.blob;
    if (!blob) {
      status.textContent = "만드는 중";
      clearTimeout(readyTimer);
      blob = await new Promise(async (r) => (await render()).toBlob(r, "image/png"));
    }
    const file = new File([blob], fileName(), { type: "image/png" });
    if (phone && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "ONSIL 엽서" });
        status.textContent = "공유 시트에서 저장했다";
        return;
      } catch (e) {
        if (e && e.name === "AbortError") {
          status.textContent = "";
          return;
        }
        // 공유가 안 되면 내려받기로
      }
    }
    download(blob);
  }

  $("[data-postcard-save]").addEventListener("click", save);

  // 확인용: 저장할 PNG를 그대로 만들어 돌려준다
  window.onsilPostcard = { render };
})();
