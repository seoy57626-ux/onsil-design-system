// 온실 화면: 램프(아두이노)나 슬라이더의 온도와 습도로 화분을 키웁니다.
(() => {
  "use strict";

  /* =========================================================
     1 · 설정값
     숫자를 바꿀 때는 여기만 고치면 됩니다.
     ========================================================= */
  const CONFIG = {
    // 환경을 읽고 게이지를 채우는 간격 (아두이노도 2초마다 보냅니다)
    tickMs: 2000,

    // Web Serial
    serial: {
      baudRate: 9600,
      staleMs: 6000, // 이 시간 동안 값이 안 오면 슬라이더 값으로 돌아갑니다
    },

    // 실제 값을 화면 값으로 바꾸기
    // 화면 온도 = screenBase + (실제 온도 - realBase) × ratio, screenMin~screenMax 밖은 자릅니다
    temp: { realBase: 24, screenBase: 27, ratio: 5 / 6, screenMin: 27, screenMax: 32 },
    // 실제 습도 humMin~humMax(%)를 습도 지수 0~100으로 바꿉니다
    humidity: { realMin: 30, realMax: 70 },

    // 램프가 없을 때 쓰는 슬라이더 (실제 값 기준)
    sliders: {
      temp: { min: 20, max: 35, step: 0.1, start: 24 },
      hum: { min: 20, max: 80, step: 1, start: 50 },
    },

    // 성장 속도
    speed: {
      demoByDefault: true, // 발표용 데모 속도로 시작합니다
      normalSlowdown: 20, // 데모 속도를 끄면 이만큼 느려집니다
    },

    // 게이지 규칙 (점수는 0~1)
    growth: {
      growFrom: 0.35, // 이 점수 이상이면 점수만큼 게이지가 찹니다
      shrinkBelow: 0.15, // 이 점수 미만이면 게이지가 조금 줄어듭니다 (그 사이는 멈춤)
      shrinkPerTick: 0.01, // 한 번에 줄어드는 양 (게이지 전체가 1)
      wiltBelow: 0.35, // 이 점수 미만이면 시든 모습이 됩니다
    },

    // 같은 품종이라도 모습 차이 (키우는 동안의 평균 점수로 정합니다)
    look: {
      startQuality: 0.75,
      scale: [0.72, 1], // 작게, 크게
      saturate: [0.35, 1], // 흐리게, 진하게
      tone: [0.55, 1],
      fruit: [1, 6], // 열매 개수 범위
    },

    // 카테고리. demoSeconds = 점수 1로 새싹부터 완성까지 걸리는 시간(초, 데모 속도). 새싹, 자람, 완성 3단계라 한 단계는 demoSeconds의 1/2입니다
    categories: {
      tropical: {
        name: "열대",
        speedName: "빠르게 자람",
        demoSeconds: 180,
        temp: [30, 32],
        tempFalloff: 2, // 범위에서 이만큼 벗어나면 온도 점수 0
        humFloor: 0.4, // 습도 지수 0일 때 남는 비율. 지수가 높을수록 1에 가까워집니다
        likes: ["화면 30~32°C", "습할수록 좋음"],
        pick: { by: "avgHumIndex", atLeast: 65, yes: "monstera", no: "alocasia" },
      },
      bonsai: {
        name: "분재",
        speedName: "천천히 자람",
        demoSeconds: 280,
        temp: [27, 29],
        tempFalloff: 2,
        hum: [40, 60],
        humFalloff: 25,
        likes: ["화면 27~29°C", "습도 지수 40~60"],
        pick: { by: "avgScreenTemp", atMost: 28, yes: "plum", no: "pine" },
      },
      fruit: {
        name: "열매",
        speedName: "보통으로 자람",
        demoSeconds: 230,
        temp: [27, 31], // 새싹 단계. 품종이 갈린 뒤에는 품종의 temp를 따릅니다
        tempFalloff: 2,
        streakFullSeconds: 40, // 범위에 이만큼 머물면 보너스가 다 찹니다
        streakFloor: 0.6, // 막 범위에 들어왔을 때의 비율
        likes: ["화면 27~31°C", "오래 유지할수록 좋음"],
        pick: { by: "avgScreenTemp", atLeast: 29.5, yes: "lemon", no: "strawberry" },
      },
    },

    // 품종. 2단계부터는 품종 단계를 따릅니다. temp가 있으면 갈린 뒤에는 그 범위를 좋아합니다 (likes는 화면 글자).
    // stages가 없으면 자람({키}_grow), 완성({키}_done) 두 단계예요.
    // fruit: true 이면 점수에 따라 열매 개수가 달라집니다 (fruitSlots 자리에 얹음).
    varieties: {
      monstera: { name: "몬스테라", category: "tropical" },
      alocasia: { name: "알로카시아", category: "tropical" },
      plum: { name: "매화", category: "bonsai" },
      pine: { name: "소나무", category: "bonsai" },
      lemon: {
        name: "레몬",
        category: "fruit",
        temp: [29.5, 32],
        likes: ["화면 29.5~32°C", "오래 유지할수록 좋음"],
        stageSeconds: 50, // 단계가 많아서 2단계부터는 한 단계를 짧게 (열매 카테고리 기본은 115초)
        // image가 작은 조각 그림(fullMinWidth 미만)이면 base 그림 위에 slots 자리마다 얹습니다.
        // image가 800px 그림이면 그 그림만 씁니다. piece는 큰 그림 위에 덧얹을 조각 그림입니다.
        // slots: [가로 %, 세로 %], size: 그림 칸 너비 대비 조각 크기
        stages: [
          { name: "성장", image: "lemon_grow" },
          {
            name: "꽃",
            image: "lemon_flower",
            base: "lemon_grow",
            size: 9,
            note: "꽃이 피었어요.",
            slots: [[33, 44], [47, 36], [62, 41], [70, 53], [38, 58], [56, 55]],
          },
          {
            name: "열매",
            image: "lemon_fruit",
            base: "lemon_done",
            size: 11,
            note: "열매가 맺혔어요.",
            slots: [[34, 45], [58, 38], [47, 55]],
          },
          {
            name: "완성",
            image: "lemon_done",
            piece: "lemon_fruit",
            size: 11,
            slots: [[34, 45], [58, 38], [47, 55], [70, 47], [40, 27]],
          },
        ],
      },
      strawberry: {
        name: "딸기",
        category: "fruit",
        fruit: true,
        temp: [27, 29.5],
        likes: ["화면 27~29.5°C", "오래 유지할수록 좋음"],
      },
    },

    // 예전 품종 (컬렉션에 남은 기록의 이름만 보여 줍니다)
    retired: { maple: "단풍", tomato: "토마토" },

    // 실시간 (Supabase readings 테이블)
    sync: {
      sendEveryMs: 2000, // 보내기 간격
      freshMs: 10000, // 받기 모드에서 이보다 오래된 값이면 성장을 멈춥니다
      sources: { sensor: "sensor", slider: "slider", test: "test" }, // readings.source에 들어가는 글자
      autoTest: { min: 24, max: 30, halfSeconds: 60 }, // 24°C에서 30°C까지 60초 동안 오르고 60초 동안 내려옵니다
    },

    // 화면 아래 QR이 가리키는 주소
    qrUrl: "https://seoy57626-ux.github.io/onsil-design-system/garden.html",

    stages: ["새싹"], // 카테고리 공통 단계. 그다음부터는 품종 단계
    screenStages: ["sprout", "leaf", "bud", "bloom"], // style.css의 화면 배경 단계

    // 그림 파일. 없으면 임시 그림이 나옵니다.
    images: {
      dir: "images/plants",
      ext: "png",
      fullMinWidth: 400, // 이보다 좁은 그림은 단계 그림이 아니라 얹는 조각 그림으로 봅니다
      sprout: { tropical: "sprout_3", bonsai: "sprout_1", fruit: "sprout_2" }, // 카테고리별 새싹
    },

    // 점수에 따라 개수가 달라지는 열매 자리 (그림 안에서 가로 %, 세로 %)
    fruitSlots: {
      strawberry: [[29, 83], [72, 83], [33, 75], [68, 75], [42, 71], [58, 71]],
    },
  };

  // 확인용: 주소 뒤에 ?fast=20 을 붙이면 2초 한 번을 0.1초마다 돌립니다.
  const PARAMS = new URLSearchParams(location.search);
  const TIME_SCALE = Math.max(1, Number(PARAMS.get("fast")) || 1);

  // Web Serial이 없는 브라우저(휴대폰)는 받기 모드로 엽니다. 노트북에서는 ?mode=receive 로 열 수 있어요.
  const HAS_SERIAL = "serial" in navigator;
  const MODE = !HAS_SERIAL || PARAMS.get("mode") === "receive" ? "receive" : "send";

  /* =========================================================
     2 · 변환과 점수
     ========================================================= */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = ([a, b], q) => a + (b - a) * q;
  const inRange = (v, [lo, hi]) => v >= lo && v <= hi;
  const fit = (v, [lo, hi], falloff) => (inRange(v, [lo, hi]) ? 1 : clamp(1 - (v < lo ? lo - v : v - hi) / falloff, 0, 1));

  function toScreenTemp(real) {
    const c = CONFIG.temp;
    return clamp(c.screenBase + (real - c.realBase) * c.ratio, c.screenMin, c.screenMax);
  }
  function toHumIndex(real) {
    const c = CONFIG.humidity;
    return clamp(((real - c.realMin) / (c.realMax - c.realMin)) * 100, 0, 100);
  }

  // 지금 좋아하는 온도 범위. 품종이 갈린 뒤 품종에 temp가 있으면 그 범위입니다
  const tempRange = (pot) => {
    const v = pot.variety && CONFIG.varieties[pot.variety];
    return (v && v.temp) || CONFIG.categories[pot.cat].temp;
  };

  const slowFactor = () => (state.demo ? 1 : CONFIG.speed.normalSlowdown);

  // 지금 환경이 카테고리가 좋아하는 환경에 얼마나 맞는지 (0~1)
  const SCORE = {
    tropical(e, c) {
      return fit(e.screenT, c.temp, c.tempFalloff) * (c.humFloor + ((1 - c.humFloor) * e.hIdx) / 100);
    },
    bonsai(e, c) {
      return fit(e.screenT, c.temp, c.tempFalloff) * fit(e.hIdx, c.hum, c.humFalloff);
    },
    fruit(e, c, pot) {
      const kept = Math.min(1, pot.streak / (c.streakFullSeconds * slowFactor()));
      return fit(e.screenT, tempRange(pot), c.tempFalloff) * (c.streakFloor + (1 - c.streakFloor) * kept);
    },
  };

  function hintFor(pot, e) {
    const cat = pot.cat;
    const c = CONFIG.categories[cat];
    const t = tempRange(pot);
    if (e.screenT < t[0]) return "조금 추워요.";
    if (e.screenT > t[1]) return "조금 더워요.";
    if (cat === "tropical" && e.hIdx < 60) return "더 습하면 좋아요.";
    if (cat === "bonsai" && e.hIdx < c.hum[0]) return "조금 건조해요.";
    if (cat === "bonsai" && e.hIdx > c.hum[1]) return "조금 습해요.";
    return "";
  }

  function pickVariety(pot) {
    const c = CONFIG.categories[pot.cat];
    const p = c.pick;
    const early = pot.early;
    if (p.by === "avgHumIndex") return early.hIdx / early.ticks >= p.atLeast ? p.yes : p.no;
    if (p.by === "avgScreenTemp") {
      const avg = early.screenT / early.ticks;
      return (p.atLeast != null ? avg >= p.atLeast : avg <= p.atMost) ? p.yes : p.no;
    }
    if (p.by === "longestStreak") return early.longest >= p.atLeastSeconds * slowFactor() ? p.yes : p.no;
    return p.no;
  }

  // 품종이 갈린 뒤 단계 목록
  function varietyStages(variety) {
    const v = CONFIG.varieties[variety];
    return (v && v.stages) || [
      { name: "자람", image: `${variety}_grow` },
      { name: "완성", image: `${variety}_done` },
    ];
  }
  const stageNames = (pot) => [...CONFIG.stages, ...(pot.variety ? varietyStages(pot.variety) : varietyStages("")).map((x) => x.name)];
  const lastStage = (pot) => stageNames(pot).length;
  const isDone = (pot) => pot.stage >= lastStage(pot);
  const FIRST_VARIETY_STAGE = CONFIG.stages.length + 1; // 품종이 갈린 뒤 첫 단계 번호

  // 단계마다 보여 줄 그림
  function stageSpec(cat, stage, variety) {
    if (stage < FIRST_VARIETY_STAGE) return { image: CONFIG.images.sprout[cat] || "sprout" };
    const list = varietyStages(variety);
    return list[Math.min(stage - FIRST_VARIETY_STAGE, list.length - 1)];
  }

  /* =========================================================
     3 · 상태
     ========================================================= */
  const state = {
    demo: CONFIG.speed.demoByDefault,
    manual: { t: CONFIG.sliders.temp.start, h: CONFIG.sliders.hum.start },
    sensor: { connected: false, t: null, h: null, at: 0 },
    pot: null,
    view: "pick",
    mode: MODE,
    send: { on: false, autoTest: false, autoStart: 0, lastAt: 0, failed: false, busy: false },
    remote: { t: null, h: null, source: null, createdAt: 0, at: 0, status: "connecting", error: false },
  };

  function newPot(cat) {
    return {
      cat,
      stage: 1,
      gauge: 0,
      variety: null,
      seconds: 0,
      ticks: 0,
      sum: { screenT: 0, realT: 0, h: 0, hIdx: 0, score: 0 },
      early: { ticks: 0, screenT: 0, hIdx: 0, longest: 0 }, // 1~2단계 기록 (품종 결정용)
      streak: 0,
      score: 0,
      wilting: false,
      falling: false,
      saved: false,
    };
  }

  const sensorFresh = () =>
    state.sensor.connected && state.sensor.t != null && Date.now() - state.sensor.at < CONFIG.serial.staleMs;

  // 자동 테스트: min에서 max까지 천천히 올랐다가 내려오기를 반복합니다
  function autoTestTemp() {
    const a = CONFIG.sync.autoTest;
    const sec = ((Date.now() - state.send.autoStart) / 1000) % (a.halfSeconds * 2);
    const k = sec <= a.halfSeconds ? sec / a.halfSeconds : 2 - sec / a.halfSeconds;
    return a.min + (a.max - a.min) * k;
  }

  const withScreen = (o) => ({ ...o, screenT: toScreenTemp(o.realT), hIdx: toHumIndex(o.h) });

  function env() {
    if (state.mode === "receive") {
      const r = state.remote;
      const has = r.t != null;
      return withScreen({
        realT: has ? r.t : CONFIG.sliders.temp.start,
        h: has && r.h != null ? r.h : CONFIG.sliders.hum.start,
        source: has ? r.source : null,
        missing: !has,
        waiting: !has || Date.now() - r.at > CONFIG.sync.freshMs,
      });
    }
    const fromSensor = sensorFresh();
    const h = fromSensor && state.sensor.h != null ? state.sensor.h : state.manual.h;
    if (state.send.autoTest) return withScreen({ realT: autoTestTemp(), h, source: "test", auto: true, fromSensor });
    const realT = fromSensor ? state.sensor.t : state.manual.t;
    return withScreen({ realT, h, source: fromSensor ? "sensor" : "slider", fromSensor });
  }

  const quality = (pot) => (pot.ticks ? pot.sum.score / pot.ticks : CONFIG.look.startQuality);
  const fruitCount = (pot) => {
    const [lo, hi] = CONFIG.look.fruit;
    const n = Math.round(lo + (hi - lo) * quality(pot));
    return isDone(pot) ? n : Math.ceil(n / 2);
  };

  /* =========================================================
     4 · 성장 (2초마다)
     ========================================================= */
  function tick() {
    const pot = state.pot;
    const e = env();
    if (!pot || isDone(pot)) return render(e);
    pot.waiting = Boolean(e.waiting);
    if (pot.waiting) return render(e); // 받기 모드에서 새 값이 없으면 멈춥니다

    const c = CONFIG.categories[pot.cat];
    const g = CONFIG.growth;
    const sec = CONFIG.tickMs / 1000;

    pot.streak = inRange(e.screenT, tempRange(pot)) ? pot.streak + sec : 0;
    const score = SCORE[pot.cat](e, c, pot);

    pot.ticks += 1;
    pot.seconds += sec;
    pot.score = score;
    pot.sum.screenT += e.screenT;
    pot.sum.realT += e.realT;
    pot.sum.h += e.h;
    pot.sum.hIdx += e.hIdx;
    pot.sum.score += score;
    if (pot.stage < FIRST_VARIETY_STAGE) {
      pot.early.ticks += 1;
      pot.early.screenT += e.screenT;
      pot.early.hIdx += e.hIdx;
      pot.early.longest = Math.max(pot.early.longest, pot.streak);
    }

    const v = pot.variety && CONFIG.varieties[pot.variety];
    // 기본 단계 수에서 한 단계 시간을 나눕니다 (새싹, 자람, 완성이면 넘어가는 횟수 2)
    const defaultSteps = CONFIG.stages.length + 1;
    const stageSeconds = pot.stage >= FIRST_VARIETY_STAGE && v && v.stageSeconds ? v.stageSeconds : c.demoSeconds / defaultSteps;
    const perStage = stageSeconds * slowFactor();
    let delta = 0;
    if (score >= g.growFrom) delta = (sec / perStage) * score;
    else if (score < g.shrinkBelow) delta = -g.shrinkPerTick / slowFactor();
    pot.gauge = clamp(pot.gauge + delta, 0, 1);
    pot.wilting = score < g.wiltBelow;
    pot.falling = delta < 0;

    if (pot.gauge >= 1) {
      if (pot.stage === FIRST_VARIETY_STAGE - 1) pot.variety = pickVariety(pot);
      pot.stage += 1;
      pot.gauge = 0;
      if (isDone(pot)) pot.wilting = false;
    }
    render(e);
  }

  /* =========================================================
     5 · 그림 (파일이 있으면 파일, 없으면 임시 그림)
     ========================================================= */
  const imageCache = new Map();
  // 그림이 있으면 { src, width }, 없으면 null
  function findImage(name) {
    if (!name) return Promise.resolve(null);
    if (!imageCache.has(name)) {
      imageCache.set(
        name,
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ src: img.src, width: img.naturalWidth });
          img.onerror = () => resolve(null);
          img.src = `${CONFIG.images.dir}/${name}.${CONFIG.images.ext}`;
        })
      );
    }
    return imageCache.get(name);
  }

  // 임시 그림 조각 (200 × 200 칸 안에 그립니다)
  const ph = {
    pot: () => '<rect class="ph-pot" x="64" y="150" width="72" height="9" rx="1"/><path class="ph-pot" d="M68 159H132L125 190H75Z"/>',
    stem: (d) => `<path class="ph-stem" d="${d}"/>`,
    trunk: (d) => `<path class="ph-trunk" d="${d}"/>`,
    leaf: (cx, cy, rx, ry, rot = 0) =>
      `<ellipse class="ph-leaf" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})"/>`,
    monstera: (cx, cy, rx, ry, rot = 0) =>
      `<g transform="rotate(${rot} ${cx} ${cy})">${ph.leaf(cx, cy, rx, ry)}` +
      [-0.45, 0.15].map((k) => `<line class="ph-cut" x1="${cx - rx * 0.35}" y1="${cy + ry * k}" x2="${cx - rx - 2}" y2="${cy + ry * (k - 0.25)}"/>`).join("") +
      [-0.45, 0.15].map((k) => `<line class="ph-cut" x1="${cx + rx * 0.35}" y1="${cy + ry * k}" x2="${cx + rx + 2}" y2="${cy + ry * (k - 0.25)}"/>`).join("") +
      "</g>",
    arrow: (x, y, s) =>
      `<polygon class="ph-leaf" points="${x},${y - s} ${x + s * 0.65},${y + s * 0.55} ${x},${y + s * 0.25} ${x - s * 0.65},${y + s * 0.55}"/>`,
    star: (cx, cy, r) => {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.48 : r;
        pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
      }
      return `<polygon class="ph-leaf" points="${pts.join(" ")}"/>`;
    },
    pad: (cx, cy, rx) => ph.leaf(cx, cy, rx, Math.round(rx * 0.34)),
    trio: (cx, cy, r) =>
      ph.leaf(cx - r, cy, r * 0.8, r * 0.55, -30) + ph.leaf(cx + r, cy, r * 0.8, r * 0.55, 30) + ph.leaf(cx, cy - r * 0.7, r * 0.55, r * 0.8),
  };
  const fan = (tips) => tips.map(([x, y]) => ph.stem(`M100 150 Q${(100 + x) / 2} ${(150 + y) / 2 + 8} ${x} ${y}`)).join("");

  const DRAW = {
    sprout: () => ph.stem("M100 150 Q99 138 100 128") + ph.leaf(90, 126, 11, 5, -25) + ph.leaf(110, 126, 11, 5, 25),
    monstera_grow: () =>
      fan([[72, 110], [128, 104], [100, 86]]) + ph.monstera(70, 106, 24, 16, -25) + ph.monstera(130, 100, 24, 16, 25) + ph.monstera(100, 80, 18, 22, 90),
    monstera_done: () =>
      fan([[62, 104], [138, 98], [78, 70], [124, 64], [100, 44]]) +
      ph.monstera(62, 104, 26, 17, -30) + ph.monstera(138, 98, 26, 17, 30) + ph.monstera(78, 70, 24, 17, -15) +
      ph.monstera(124, 64, 24, 17, 15) + ph.monstera(100, 42, 20, 24, 90),
    alocasia_grow: () => fan([[78, 112], [122, 106], [100, 90]]) + ph.arrow(78, 104, 20) + ph.arrow(122, 98, 20) + ph.arrow(100, 80, 22),
    alocasia_done: () =>
      fan([[64, 106], [136, 100], [82, 76], [120, 68], [100, 52]]) +
      ph.arrow(64, 98, 22) + ph.arrow(136, 92, 22) + ph.arrow(82, 66, 24) + ph.arrow(120, 58, 24) + ph.arrow(100, 40, 26),
    plum_grow: () =>
      ph.trunk("M100 150 Q96 130 100 110 Q103 100 100 92") + ph.stem("M100 120 Q90 112 84 104") + ph.stem("M100 112 Q110 104 116 96") +
      [[84, 100, 10], [116, 92, 10], [100, 86, 11], [92, 94, 8], [108, 104, 8]].map((s) => ph.star(...s)).join(""),
    plum_done: () =>
      ph.trunk("M100 150 Q92 128 100 104 Q106 88 100 70") +
      ["M100 118 Q84 104 74 88", "M100 108 Q118 94 128 80", "M100 92 Q90 76 86 62", "M100 86 Q112 70 116 56"].map(ph.stem).join("") +
      [[70, 84, 12], [80, 72, 11], [128, 76, 12], [118, 64, 11], [92, 56, 12], [108, 52, 12], [100, 40, 12], [86, 84, 9], [114, 88, 9], [100, 66, 10]]
        .map((s) => ph.star(...s))
        .join(""),
    pine_grow: () => ph.trunk("M100 150 Q84 132 96 116 Q108 104 96 94") + ph.trunk("M98 120 Q108 116 114 112") + ph.pad(114, 110, 18) + ph.pad(94, 90, 24),
    pine_done: () =>
      ph.trunk("M100 150 Q80 128 98 110 Q116 94 96 76 Q86 66 100 56") + ph.trunk("M98 110 Q120 106 134 104") + ph.trunk("M96 82 Q76 80 66 82") +
      ph.pad(134, 100, 24) + ph.pad(66, 78, 24) + ph.pad(116, 72, 16) + ph.pad(100, 52, 26),
    lemon_grow: () =>
      ph.stem("M120 152 V60") + ph.stem("M100 150 Q94 118 104 96 Q110 82 104 70") +
      ph.leaf(88, 130, 11, 5, -25) + ph.leaf(114, 116, 11, 5, 25) + ph.leaf(90, 100, 11, 5, -25) + ph.leaf(116, 84, 10, 5, 25) + ph.leaf(98, 72, 9, 5, -15),
    lemon_done: () =>
      ph.stem("M122 152 V36") + ph.stem("M100 150 Q92 116 104 90 Q114 66 102 42") +
      ph.leaf(86, 132, 13, 6, -25) + ph.leaf(116, 120, 13, 6, 25) + ph.leaf(86, 106, 13, 6, -25) + ph.leaf(118, 92, 13, 6, 25) +
      ph.leaf(88, 78, 12, 6, -25) + ph.leaf(116, 62, 12, 6, 25) + ph.leaf(96, 46, 10, 5, -15),
    strawberry_grow: () => fan([[84, 130], [100, 122], [116, 130]]) + ph.trio(82, 130, 8) + ph.trio(118, 130, 8) + ph.trio(100, 120, 9),
    strawberry_done: () =>
      ph.stem("M84 148 Q60 148 58 168") + ph.stem("M116 148 Q142 148 144 168") +
      fan([[74, 128], [126, 128], [90, 116], [110, 116], [100, 106]]) +
      ph.trio(72, 128, 10) + ph.trio(128, 128, 10) + ph.trio(88, 114, 10) + ph.trio(112, 114, 10) + ph.trio(100, 102, 10),
  };

  function placeholder(name) {
    const draw = DRAW[name] || DRAW.sprout; // sprout_1 같은 새싹과 모르는 이름은 새싹 임시 그림
    return (
      `<svg viewBox="0 0 200 200" aria-hidden="true">` +
      `<text class="ph-label" x="100" y="14" font-size="6">${name}.${CONFIG.images.ext}</text>` +
      draw() +
      ph.pot() +
      `</svg>`
    );
  }

  const isPiece = (found) => Boolean(found) && found.width < CONFIG.images.fullMinWidth;

  // 단계 그림 한 장. 작은 조각 그림이면 바탕 그림 위에 정해진 자리마다 얹습니다.
  async function makeLayer(spec) {
    const layer = document.createElement("div");
    layer.className = "plant__layer";
    layer.dataset.name = spec.image;
    const main = await findImage(spec.image);
    const mainIsPiece = isPiece(main);
    const fullName = mainIsPiece ? spec.base : spec.image;
    const full = mainIsPiece ? await findImage(spec.base) : main;
    if (full && !isPiece(full)) {
      const img = document.createElement("img");
      img.src = full.src;
      img.alt = "";
      layer.append(img);
    } else {
      layer.innerHTML = placeholder(fullName || spec.image);
    }
    const piece = mainIsPiece ? main : await findImage(spec.piece);
    if (isPiece(piece) && spec.slots) {
      spec.slots.forEach(([x, y]) => {
        const img = document.createElement("img");
        img.className = "plant__piece";
        img.src = piece.src;
        img.alt = "";
        img.style.left = `${x}%`;
        img.style.top = `${y}%`;
        img.style.width = `${spec.size || 10}%`;
        layer.append(img);
      });
    }
    return layer;
  }

  // 화분 그림 한 칸. 단계가 바뀌면 새 그림이 천천히 자라 나옵니다.
  function createPlantView(box) {
    box.innerHTML = '<div class="plant"><div class="plant__body"><div class="plant__fruits"></div></div></div>';
    const plant = box.querySelector(".plant");
    const body = box.querySelector(".plant__body");
    const fruits = box.querySelector(".plant__fruits");
    let shown = null;
    let token = 0;
    let fruitFor = null;

    async function setImage(spec, animate) {
      if (shown === spec.image) return;
      shown = spec.image;
      const my = ++token;
      const layer = await makeLayer(spec);
      if (my !== token) return;
      const olds = [...body.querySelectorAll(".plant__layer")];
      body.insertBefore(layer, fruits);
      if (animate && !reduced) {
        // 화면이 숨겨지면 animationcancel이 옵니다. 그때도 마무리해서 다시 보일 때 처음부터 돌지 않게 합니다.
        const settle = () => layer.classList.remove("is-entering");
        layer.classList.add("is-entering");
        layer.addEventListener("animationend", settle, { once: true });
        layer.addEventListener("animationcancel", settle, { once: true });
        olds.forEach((o) => {
          o.classList.add("is-leaving");
          o.addEventListener("animationend", () => o.remove(), { once: true });
          o.addEventListener("animationcancel", () => o.remove(), { once: true });
        });
      } else {
        olds.forEach((o) => o.remove());
      }
    }

    async function setFruits(variety, count) {
      const slots = (variety && CONFIG.fruitSlots[variety]) || [];
      if (fruitFor !== variety) {
        fruitFor = variety;
        fruits.innerHTML = "";
        const found = slots.length ? await findImage(`${variety}_fruit`) : null;
        const src = found && found.src;
        slots.forEach(([x, y]) => {
          const el = document.createElement(src ? "img" : "span");
          if (src) {
            el.src = src;
            el.alt = "";
            el.classList.add("is-image");
          }
          el.classList.add("plant__fruit", "is-hidden");
          el.style.left = `${x}%`;
          el.style.top = `${y}%`;
          fruits.append(el);
        });
      }
      [...fruits.children].forEach((el, i) => el.classList.toggle("is-hidden", i >= count));
    }

    function setLook(q, wilting) {
      const L = CONFIG.look;
      body.style.setProperty("--plant-scale", lerp(L.scale, q).toFixed(3));
      body.style.setProperty("--plant-saturate", lerp(L.saturate, q).toFixed(3));
      body.style.setProperty("--plant-tone", lerp(L.tone, q).toFixed(3));
      plant.classList.toggle("is-wilting", Boolean(wilting));
    }

    function reset() {
      shown = null;
      token++;
      fruitFor = null;
      body.querySelectorAll(".plant__layer").forEach((o) => o.remove());
      fruits.innerHTML = "";
    }

    return { setImage, setFruits, setLook, reset };
  }

  /* =========================================================
     6 · 램프 연결 (Web Serial)
     ========================================================= */
  const serial = { port: null, reader: null, piped: null, closing: false };

  async function connectLamp() {
    if (!("serial" in navigator)) {
      setLampNote("이 브라우저는 연결을 지원하지 않아요. 크롬에서 열어 주세요.");
      return;
    }
    try {
      serial.port = await navigator.serial.requestPort();
      await serial.port.open({ baudRate: CONFIG.serial.baudRate });
    } catch (err) {
      serial.port = null;
      setLampNote(err && err.name === "NotFoundError" ? "포트를 고르지 않았어요." : "연결하지 못했어요. 다시 해 주세요.");
      return;
    }
    state.sensor = { connected: true, t: null, h: null, at: 0 };
    setLampNote("연결됐어요. 값을 기다리는 중이에요.");
    render(env());
    readLoop(serial.port);
  }

  async function readLoop(port) {
    const decoder = new TextDecoderStream();
    serial.piped = port.readable.pipeTo(decoder.writable).catch(() => {});
    serial.reader = decoder.readable.getReader();
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await serial.reader.read();
        if (done) break;
        buffer += value;
        let i;
        while ((i = buffer.indexOf("\n")) >= 0) {
          handleLine(buffer.slice(0, i).trim());
          buffer = buffer.slice(i + 1);
        }
      }
    } catch {
      // 케이블이 빠지면 여기로 옵니다
    }
    await disconnectLamp();
  }

  function handleLine(line) {
    if (!line.startsWith("{")) return;
    let data;
    try {
      data = JSON.parse(line);
    } catch {
      return; // 센서가 nan을 보내는 등 깨진 줄은 건너뜁니다
    }
    const t = Number(data.t);
    const h = Number(data.h);
    if (!Number.isFinite(t)) return;
    state.sensor.t = t;
    state.sensor.h = Number.isFinite(h) ? h : state.sensor.h;
    state.sensor.at = Date.now();
    setLampNote("2초마다 값을 받고 있어요.");
    render(env());
  }

  async function disconnectLamp() {
    if (serial.closing) return;
    serial.closing = true;
    try {
      await serial.reader?.cancel();
    } catch {}
    await serial.piped;
    try {
      await serial.port?.close();
    } catch {}
    Object.assign(serial, { port: null, reader: null, piped: null, closing: false });
    const was = state.sensor.connected;
    state.sensor = { connected: false, t: null, h: null, at: 0 };
    if (was) setLampNote("연결이 끊겼어요. 슬라이더 값을 써요.");
    render(env());
  }

  if ("serial" in navigator) {
    navigator.serial.addEventListener("disconnect", (e) => {
      if (serial.port && e.target === serial.port) disconnectLamp();
    });
  }

  /* =========================================================
     7 · 화면
     ========================================================= */
  const $ = (sel) => document.querySelector(sel);
  const out = (key, text) => document.querySelectorAll(`[data-out="${key}"]`).forEach((el) => (el.textContent = text));
  const SOURCE_NAME = { sensor: "램프 센서", slider: "슬라이더", test: "자동 테스트" };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 받침에 따라 "로" 또는 "으로"
  const withRo = (word) => {
    const code = word.charCodeAt(word.length - 1) - 0xac00;
    const jong = code >= 0 && code < 11172 ? code % 28 : 0;
    return word + (jong === 0 || jong === 8 ? "로" : "으로");
  };
  const pad2 = (n) => String(n).padStart(2, "0");
  const clock = (s) => `${pad2(Math.floor(s / 60))}:${pad2(Math.floor(s % 60))}`;
  const duration = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}시간 ${Math.floor((s % 3600) / 60)}분` : s >= 60 ? `${Math.floor(s / 60)}분 ${Math.round(s % 60)}초` : `${Math.round(s)}초`);

  const els = {
    temp: $("#temp"),
    hum: $("#hum"),
    screen: $("[data-screen]"),
    gauge: $("[data-gauge]"),
    gaugeBar: $("[data-gauge-bar]"),
    hud: $(".card-hud"),
    connect: $("[data-connect]"),
    demo: $("[data-demo]"),
    done: $("[data-done]"),
    save: $("[data-save]"),
    steps: $("[data-stage-scale]"),
    collection: $("[data-collection]"),
    syncCard: $("[data-sync-card]"),
    send: $("[data-send]"),
    autotest: $("[data-autotest]"),
    modeLink: $("[data-mode-link]"),
  };
  const plantView = createPlantView($("[data-plant-box]"));
  let lampNote = "9600bps · 크롬에서 연결해요";
  const setLampNote = (text) => {
    lampNote = text;
    out("lamp-note", text);
  };

  function setupSliders() {
    [
      [els.temp, CONFIG.sliders.temp],
      [els.hum, CONFIG.sliders.hum],
    ].forEach(([input, c]) => {
      input.min = c.min;
      input.max = c.max;
      input.step = c.step;
      input.value = c.start;
    });
    els.temp.addEventListener("input", () => {
      state.manual.t = Number(els.temp.value);
      render(env());
    });
    els.hum.addEventListener("input", () => {
      state.manual.h = Number(els.hum.value);
      render(env());
    });
  }

  function noteFor(pot, e) {
    if (isDone(pot)) return "다 자랐어요.";
    if (pot.waiting) return state.remote.t == null ? "노트북이 보내는 값을 기다리고 있어요." : "새 값이 안 들어와서 잠깐 멈췄어요.";
    if (!pot.ticks) return "환경을 읽는 중이에요.";
    if (pot.stage === FIRST_VARIETY_STAGE && pot.gauge < 0.1) return `${withRo(CONFIG.varieties[pot.variety].name)} 자라기 시작했어요.`;
    const spec = stageSpec(pot.cat, pot.stage, pot.variety);
    if (pot.stage > FIRST_VARIETY_STAGE && pot.gauge < 0.1 && spec.note) return spec.note;
    const hint = hintFor(pot, e);
    const s = pot.score;
    const g = CONFIG.growth;
    const base =
      s >= 0.75 ? "잘 자라고 있어요." : s >= g.growFrom ? "천천히 자라고 있어요." : s >= g.shrinkBelow ? "자라지 않고 있어요." : "시들고 있어요.";
    return hint ? `${base} ${hint}` : base;
  }

  function render(e) {
    // 환경 값
    const dash = e.missing;
    const sourceName = SOURCE_NAME[e.source] || e.source || "없음";
    out("real-temp", dash ? "--" : `${e.realT.toFixed(1)}°C`);
    out("screen-temp", dash ? "--.-" : e.screenT.toFixed(1));
    out("screen-temp-full", dash ? "--" : `${e.screenT.toFixed(1)}°C`);
    out("hum", dash ? "--" : `${Math.round(e.h)}%`);
    out("hum-index", dash ? "--" : String(Math.round(e.hIdx)));
    out("hum-index-short", dash ? "--" : String(Math.round(e.hIdx)));
    out("temp-field", `${e.realT.toFixed(1)}°C`);
    out("hum-field", `${Math.round(e.h)}%`);
    if (state.mode === "receive") {
      out("bar-source", `받기 · ${sourceName}`);
      out("lamp-title", "받은 값");
      out("lamp-state", sourceName);
      els.hud.dataset.lamp = e.waiting ? "off" : "on";
    } else {
      out("bar-source", sourceName);
      out("lamp-title", "램프 · DHT22");
      out("lamp-state", state.sensor.connected ? "연결됨" : "끊김");
      els.hud.dataset.lamp = state.sensor.connected ? "on" : "off";
    }
    els.connect.textContent = state.sensor.connected ? "연결 끊기" : "램프 연결";
    els.temp.disabled = Boolean(e.fromSensor || e.auto);
    els.hum.disabled = Boolean(e.fromSensor);
    if (e.fromSensor || e.auto) els.temp.value = clamp(e.realT, CONFIG.sliders.temp.min, CONFIG.sliders.temp.max);
    if (e.fromSensor) els.hum.value = clamp(e.h, CONFIG.sliders.hum.min, CONFIG.sliders.hum.max);
    const help = e.fromSensor ? "램프 센서 값을 쓰는 중이에요." : "램프가 없을 때 쓰는 값이에요.";
    out("temp-help", e.auto ? "자동 테스트가 온도를 움직이는 중이에요." : help);
    out("hum-help", help);
    renderSync(e);
    els.temp.setAttribute("aria-valuetext", `실제 ${e.realT.toFixed(1)}°C, 화면 ${e.screenT.toFixed(1)}°C`);
    els.hum.setAttribute("aria-valuetext", `${Math.round(e.h)}%, 습도 지수 ${Math.round(e.hIdx)}`);
    els.demo.setAttribute("aria-pressed", String(state.demo));

    const pot = state.pot;
    if (!pot) return;
    const c = CONFIG.categories[pot.cat];
    const v = pot.variety ? CONFIG.varieties[pot.variety] : null;
    const names = stageNames(pot);
    const stageName = names[pot.stage - 1];
    const done = isDone(pot);

    out("score-short", pot.ticks ? pot.score.toFixed(2) : "0.00");
    out("heading", `${c.name} 화분`);
    out("bar-title", `온실 화면 · ${c.name}`);
    out("stage-num", pad2(pot.stage));
    out("plant-index", `[ ${pad2(pot.stage)} · ${stageName} ]`);
    out("plant-meta", `${c.name} · ${v ? v.name : "품종 미정"}`);
    renderLikes(pot.cat, pot.variety);
    out("plant-time", clock(pot.seconds));
    out("plant-title", v ? `${v.name} · ${stageName}` : stageName);
    out("plant-note", noteFor(pot, e));

    const pct = Math.floor(pot.gauge * 100);
    out("gauge-num", `${pct}%`);
    els.gauge.style.setProperty("--gauge", pot.gauge.toFixed(4));
    els.gauge.classList.toggle("is-falling", pot.falling);
    els.gauge.hidden = done;
    els.gaugeBar.setAttribute("aria-valuenow", String(pct));

    const bg = CONFIG.screenStages;
    els.screen.dataset.stage = bg[Math.round(((pot.stage - 1) / (names.length - 1)) * (bg.length - 1))];
    renderSteps(names, pot.stage);

    plantView.setImage(stageSpec(pot.cat, pot.stage, pot.variety), pot.ticks > 0);
    plantView.setLook(quality(pot), pot.wilting);
    plantView.setFruits(v && v.fruit && pot.stage >= FIRST_VARIETY_STAGE ? pot.variety : null, v && v.fruit ? fruitCount(pot) : 0);

    els.done.hidden = !done;
    if (done) {
      out("done-title", v.name);
      out("done-note", `${duration(pot.seconds)} 동안 키웠어요. 평균 화면 ${(pot.sum.screenT / pot.ticks).toFixed(1)}°C, 습도 ${Math.round(pot.sum.h / pot.ticks)}%.`);
      if (pot.savedLocal) out("done-note", "연결이 안 돼서 이 기기에 임시 저장했어요. 연결되면 자동으로 올라가요.");
      els.save.disabled = pot.saved;
      els.save.textContent = pot.saved ? (pot.savedLocal ? "임시 저장했어요" : "담았어요") : "컬렉션에 담기";
      document.querySelectorAll("[data-after-save]").forEach((b) => (b.hidden = !pot.saved));
    }
  }

  // 성장 단계 표. 레몬처럼 단계가 많은 품종이면 칸이 늘어납니다.
  function renderSteps(names, current) {
    const ol = els.steps;
    if (ol.dataset.names !== names.join("|")) {
      ol.dataset.names = names.join("|");
      ol.style.setProperty("--stage-count", names.length);
      ol.innerHTML = "";
      names.forEach((name, i) => {
        const li = document.createElement("li");
        li.innerHTML = `<span class="t-mono-s">${pad2(i + 1)}</span><span class="t-body-s"></span>`;
        li.lastChild.textContent = name;
        ol.append(li);
      });
    }
    [...ol.children].forEach((li, i) => li.setAttribute("aria-current", String(i + 1 === current)));
  }

  // 품종이 갈려서 좋아하는 범위가 바뀌면 다시 그립니다
  function renderLikes(cat, variety) {
    const box = $('[data-out="likes"]');
    const key = `${cat}/${variety || ""}`;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.innerHTML = "";
    const c = CONFIG.categories[cat];
    const v = variety && CONFIG.varieties[variety];
    [...((v && v.likes) || c.likes), c.speedName].forEach((text) => {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = text;
      box.append(tag);
    });
  }

  /* ---------- 화면 전환 ---------- */
  function show(view) {
    if (view === "garden" && !state.pot) view = "pick";
    state.view = view;
    document.querySelectorAll("[data-view]").forEach((el) => (el.hidden = el.dataset.view !== view));
    if (view === "collection") renderCollection();
    window.scrollTo({ top: 0 });
  }

  function startPot(cat) {
    state.pot = newPot(cat);
    plantView.reset();
    renderLikes(cat);
    show("garden");
    render(env());
  }

  function leavePot() {
    const pot = state.pot;
    if (pot && !isDone(pot) && pot.ticks > 0 && !confirm("지금 화분을 두고 새로 고를까요?")) return;
    if (pot && isDone(pot) && !pot.saved && !confirm("아직 컬렉션에 담지 않았어요. 새로 고를까요?")) return;
    state.pot = null;
    show("pick");
  }

  /* ---------- 컬렉션 ---------- */
  async function saveCurrent() {
    const pot = state.pot;
    if (!pot || !isDone(pot) || pot.saved) return;
    const v = CONFIG.varieties[pot.variety];
    const c = CONFIG.categories[pot.cat];
    const n = pot.ticks;
    els.save.disabled = true;
    try {
      const saved = await window.OnsilStore.saveToCollection({
        variety: pot.variety,
        varietyName: v.name,
        category: pot.cat,
        categoryName: c.name,
        grownSeconds: Math.round(pot.seconds),
        avgScreenTemp: +(pot.sum.screenT / n).toFixed(1),
        avgRealTemp: +(pot.sum.realT / n).toFixed(1),
        avgHumidity: Math.round(pot.sum.h / n),
        avgHumidityIndex: Math.round(pot.sum.hIdx / n),
        quality: +quality(pot).toFixed(2),
        fruitCount: v.fruit ? fruitCount(pot) : 0,
      });
      pot.saved = true;
      pot.savedLocal = Boolean(saved.pending);
    } catch {
      out("done-note", "저장하지 못했어요. 다시 눌러 주세요.");
    }
    render(env());
  }

  let collectionToken = 0;
  async function renderCollection() {
    const my = ++collectionToken;
    out("collection-lead", "불러오는 중이에요.");
    const { items, online } = await window.OnsilStore.loadCollection();
    if (my !== collectionToken) return; // 더 나중에 연 화면이 있으면 그쪽을 씁니다
    const ul = els.collection;
    ul.innerHTML = "";
    const offline = online ? "" : " 지금은 연결이 안 돼서 이 기기에 임시 저장된 것만 보여요.";
    out("collection-lead", (items.length ? `${items.length}개를 모았어요.` : "아직 모은 식물이 없어요. 화분을 끝까지 키우면 여기에 담을 수 있어요.") + offline);
    items.forEach((item, i) => {
      const v = CONFIG.varieties[item.variety];
      const c = CONFIG.categories[item.category];
      const li = document.createElement("li");
      li.className = "card-project";
      li.innerHTML = `
        <div class="card-project__media">
          <div class="plant-box"></div>
          <span class="card-project__index t-mono-s">[ ${pad2(items.length - i)} ]</span>
        </div>
        <div class="card-project__content">
          <div class="card-project__meta t-mono-s"><span></span><span></span></div>
          <h3 class="card-project__title t-h3"></h3>
          <p class="card-project__desc t-body-s"></p>
          <div class="tags t-mono-s"></div>
        </div>`;
      const [meta1, meta2] = li.querySelectorAll(".card-project__meta span");
      meta1.textContent = c ? c.name : item.category || "";
      meta2.textContent = item.savedAt ? new Date(item.savedAt).toLocaleDateString("ko-KR") : "";
      li.querySelector("h3").textContent = v ? v.name : CONFIG.retired[item.variety] || item.variety || "이름 없음";
      li.querySelector(".card-project__desc").textContent = `${duration(item.grownSeconds || 0)} 동안 키웠어요.`;
      const t = Number(item.avgRealTemp);
      const tags = [
        Number.isFinite(t) ? `평균 ${t.toFixed(1)}°C` : null,
        Number.isFinite(t) ? `화면 ${toScreenTemp(t).toFixed(1)}°C` : null,
        item.avgHumidity != null ? `습도 ${Math.round(item.avgHumidity)}%` : null,
        item.pending ? "임시 저장" : null,
      ];
      const tagBox = li.querySelector(".tags");
      tags.filter(Boolean).forEach((text) => {
        const tag = document.createElement("span");
        tag.className = "tag";
        tag.textContent = text;
        tagBox.append(tag);
      });
      ul.append(li);

      const view = createPlantView(li.querySelector(".plant-box"));
      const finalSpec = v ? varietyStages(item.variety).slice(-1)[0] : { image: `${item.variety}_done` };
      view.setImage(finalSpec, false);
      // 점수와 열매 개수가 없는 옛 기록은 가장 건강한 모습으로 보여 줍니다
      const q = Number.isFinite(Number(item.quality)) && item.quality !== null ? Number(item.quality) : 1;
      view.setLook(clamp(q, 0, 1), false);
      if (v && v.fruit) view.setFruits(item.variety, item.fruitCount ?? CONFIG.look.fruit[1]);
    });
  }

  /* =========================================================
     8 · 실시간 (Supabase)
     ========================================================= */
  const db = () => window.OnsilSupabase && window.OnsilSupabase.client;
  const timeOf = (ms) => {
    const d = new Date(ms);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  };
  const ago = (ms) => {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    return s < 60 ? `${s}초 전` : s < 3600 ? `${Math.floor(s / 60)}분 전` : `${Math.floor(s / 3600)}시간 전`;
  };

  function renderSync(e) {
    if (state.mode === "receive") {
      const r = state.remote;
      const live = r.status === "live";
      els.syncCard.dataset.sync = live ? "on" : "off";
      out("sync-title", "실시간 · 받기");
      out("sync-state", r.error ? "읽기 실패" : live ? "실시간 연결됨" : r.status === "connecting" ? "연결 중" : "끊김");
      out("sync-label-1", "마지막 받음");
      out("sync-value-1", r.t == null ? "없음" : `${timeOf(r.at)} · ${ago(r.at)}`);
      out("sync-label-2", "보낸 곳");
      out("sync-value-2", r.source ? SOURCE_NAME[r.source] || r.source : "없음");
      out(
        "sync-note",
        r.error ? "Supabase에서 값을 읽지 못했어요." : !live ? "다시 연결하는 중이에요." : e.waiting ? "노트북이 보내는 값을 기다리고 있어요." : "노트북이 보내는 값으로 자라요."
      );
    } else {
      const s = state.send;
      els.syncCard.dataset.sync = s.on && !s.failed ? "on" : "off";
      out("sync-title", "실시간 · 보내기");
      out("sync-state", s.on ? (s.failed ? "보내기 실패" : "보내는 중") : "꺼짐");
      out("sync-label-1", "보내는 값");
      out("sync-value-1", `${SOURCE_NAME[e.source]} · ${e.realT.toFixed(1)}°C`);
      out("sync-label-2", "마지막 보냄");
      out("sync-value-2", s.lastAt ? `${timeOf(s.lastAt)} · ${ago(s.lastAt)}` : "없음");
      out(
        "sync-note",
        s.failed ? "보내지 못했어요. 인터넷과 테이블 권한을 확인해 주세요." : s.on ? "2초마다 Supabase로 보내요." : "켜면 2초마다 Supabase로 보내요."
      );
      els.send.setAttribute("aria-pressed", String(s.on));
      els.autotest.setAttribute("aria-pressed", String(s.autoTest));
    }
  }

  async function sendReading() {
    const s = state.send;
    if (state.mode !== "send" || !s.on || s.busy) return;
    const e = env();
    s.busy = true;
    try {
      if (!db()) throw new Error("no supabase");
      const { error } = await db()
        .from("readings")
        .insert({ t: +e.realT.toFixed(1), h: +e.h.toFixed(1), source: CONFIG.sync.sources[e.source] });
      if (error) throw error;
      s.failed = false;
      s.lastAt = Date.now();
    } catch (err) {
      s.failed = true;
      console.warn("readings insert", err);
    }
    s.busy = false;
    renderSync(env());
  }

  function applyRemote(row, at) {
    const created = Date.parse(row.created_at) || at;
    const r = state.remote;
    if (r.t != null && created < r.createdAt) return; // 더 오래된 값은 버립니다
    Object.assign(r, { t: Number(row.t), h: row.h == null ? null : Number(row.h), source: row.source, createdAt: created, at, error: false });
    render(env());
  }

  async function fetchLatest() {
    try {
      const { data, error } = await db().from("readings").select("t,h,source,created_at").order("created_at", { ascending: false }).limit(1);
      if (error) throw error;
      if (data && data[0]) applyRemote(data[0], Date.parse(data[0].created_at));
    } catch (err) {
      state.remote.error = true;
      console.warn("readings select", err);
      renderSync(env());
    }
  }

  function startReceiving() {
    if (!db()) {
      Object.assign(state.remote, { status: "off", error: true });
      return;
    }
    fetchLatest();
    db()
      .channel("onsil-readings")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "readings" }, (payload) => applyRemote(payload.new, Date.now()))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          state.remote.status = "live";
          fetchLatest(); // 다시 연결됐을 때 놓친 값을 채웁니다
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          state.remote.status = "off";
        }
        renderSync(env());
      });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) fetchLatest();
    });
  }

  /* ---------- QR ---------- */
  function renderQr() {
    const box = $("[data-qr]");
    const link = $("[data-qr-link]");
    link.href = CONFIG.qrUrl;
    link.textContent = CONFIG.qrUrl.replace(/^https:\/\//, "");
    if (typeof window.qrcode !== "function") {
      box.hidden = true; // 라이브러리가 안 열리면 주소만 보여 줍니다
      return;
    }
    const qr = window.qrcode(0, "M");
    qr.addData(CONFIG.qrUrl);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    const q = 4; // 바깥 여백 4칸 (QR 규격)
    box.innerHTML = `<svg viewBox="${-q} ${-q} ${n + q * 2} ${n + q * 2}" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  }

  /* ---------- 시작 ---------- */
  function previews() {
    document.querySelectorAll("[data-preview]").forEach((box) => {
      const view = createPlantView(box);
      view.setImage(stageSpec(box.dataset.preview, 1), false);
    });
  }

  setupSliders();
  previews();
  document.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => startPot(b.dataset.pick)));
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => show(b.dataset.go)));
  $("[data-restart]").addEventListener("click", leavePot);
  $("[data-new]").addEventListener("click", leavePot);
  els.save.addEventListener("click", saveCurrent);
  els.connect.addEventListener("click", () => (state.sensor.connected ? disconnectLamp() : connectLamp()));
  els.demo.addEventListener("click", () => {
    state.demo = !state.demo;
    render(env());
  });
  setLampNote(HAS_SERIAL ? lampNote : "이 브라우저는 연결을 지원하지 않아요. 크롬에서 열어 주세요.");

  // 보내기 / 받기
  $(".garden").dataset.mode = state.mode;
  if (HAS_SERIAL) {
    els.modeLink.hidden = false;
    if (state.mode === "send") {
      els.modeLink.href = "garden.html?mode=receive";
      els.modeLink.target = "_blank";
      els.modeLink.textContent = "[ 받기 모드로 열기 ]";
    } else {
      els.modeLink.href = "garden.html";
      els.modeLink.textContent = "[ 보내기 모드로 열기 ]";
    }
  }
  els.send.addEventListener("click", () => {
    state.send.on = !state.send.on;
    state.send.failed = false;
    if (state.send.on) sendReading();
    render(env());
  });
  els.autotest.addEventListener("click", () => {
    const s = state.send;
    if (s.autoTest) {
      // 끌 때는 마지막 값을 슬라이더에 남깁니다
      state.manual.t = +autoTestTemp().toFixed(1);
      els.temp.value = state.manual.t;
    } else {
      s.autoStart = Date.now();
    }
    s.autoTest = !s.autoTest;
    render(env());
  });
  if (state.mode === "receive") startReceiving();
  else setInterval(sendReading, CONFIG.sync.sendEveryMs);

  renderQr();
  setInterval(tick, CONFIG.tickMs / TIME_SCALE);
  setInterval(() => render(env()), 1000); // 마지막 받은 시간, 자동 테스트 온도
  render(env());

  // 확인용
  window.onsilGarden = { CONFIG, state, env, toScreenTemp, toHumIndex, autoTestTemp };
})();
