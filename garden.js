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

    // 성장 속도 (데모 속도 기준, 초). 속도를 바꿀 때는 이 칸만 고치면 됩니다.
    speed: {
      demoByDefault: true, // 발표용 데모 속도로 시작합니다
      normalSlowdown: 20, // 데모 속도를 끄면 이만큼 느려집니다
      // 점수 1로 새싹부터 완성까지 걸리는 시간. 새싹, 자람, 완성 3단계라 한 단계는 이 값의 1/2입니다.
      // 점수가 0.5면 두 배가 걸립니다. 열대가 가장 빠르고 분재가 가장 느립니다.
      // 열매는 같은 온도가 이어져야 점수가 0.6에서 1로 오르므로 실제로는 이 값보다 약 10초 더 걸립니다.
      fullSeconds: { tropical: 38, fruit: 40, bonsai: 54 },
      // 단계가 많은 품종은 품종이 갈린 뒤 한 단계 시간을 따로 정합니다 (레몬: 자람, 꽃, 열매, 완성)
      stageSeconds: { lemon: 8 },
      shrinkPerTick: 0.005, // 점수가 아주 낮을 때 한 번(2초)에 줄어드는 게이지 양 (게이지 전체가 1)
    },

    // 게이지 규칙 (점수는 0~1)
    growth: {
      growFrom: 0.35, // 이 점수 이상이면 점수만큼 게이지가 찹니다
      shrinkBelow: 0.15, // 이 점수 미만이면 게이지가 조금 줄어듭니다 (그 사이는 멈춤). 줄어드는 양은 speed.shrinkPerTick
      wiltBelow: 0.35, // 이 점수 미만이면 시든 모습이 됩니다
    },

    // 같은 품종이라도 모습 차이 (키우는 동안의 평균 점수로 정합니다)
    look: {
      startQuality: 0.75,
      scale: [0.72, 1], // 작게, 크게
      saturate: [1, 1], // 점수와 상관없이 원래 색
      tone: [1, 1], // 점수와 상관없이 불투명
      fruit: [1, 6], // 열매 개수 범위
    },

    // 카테고리. 자라는 시간은 speed.fullSeconds에 있습니다
    categories: {
      tropical: {
        name: "열대",
        en: "Tropical", // 화면 제목에 쓰는 영어 이름
        speedName: "빠르게 자람",
        temp: [30, 32],
        tempFalloff: 2, // 범위에서 이만큼 벗어나면 온도 점수 0
        humFloor: 0.4, // 습도 지수 0일 때 남는 비율. 지수가 높을수록 1에 가까워집니다
        likes: ["화면 30~32°C", "습할수록 좋음"],
        pick: { by: "avgHumIndex", atLeast: 65, yes: "monstera", no: "alocasia" },
      },
      bonsai: {
        name: "분재",
        en: "Bonsai",
        speedName: "천천히 자람",
        temp: [27, 29],
        tempFalloff: 2,
        hum: [40, 60],
        humFalloff: 25,
        likes: ["화면 27~29°C", "습도 지수 40~60"],
        pick: { by: "avgScreenTemp", atMost: 28, yes: "plum", no: "pine" },
      },
      fruit: {
        name: "열매",
        en: "Fruits",
        speedName: "보통으로 자람",
        temp: [27, 31], // 새싹 단계. 품종이 갈린 뒤에는 품종의 temp를 따릅니다
        tempFalloff: 2,
        streakFullSeconds: 40, // 범위에 이만큼 머물면 보너스가 다 찹니다
        streakFloor: 0.6, // 막 범위에 들어왔을 때의 비율
        likes: ["화면 27~31°C", "오래 유지할수록 좋음"],
        // fixed가 있으면 온도와 상관없이 그 품종으로 갑니다. 딸기 그림이 생기면 fixed 줄만 지우면 예전처럼 온도로 갈립니다
        pick: { by: "avgScreenTemp", atLeast: 29.5, yes: "lemon", no: "strawberry", fixed: "lemon" },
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
            note: "꽃이 핌",
            slots: [[33, 44], [47, 36], [62, 41], [70, 53], [38, 58], [56, 55]],
          },
          {
            name: "열매",
            image: "lemon_fruit",
            base: "lemon_done",
            size: 11,
            note: "열매가 맺힘",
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
    // 컬렉션에서 화면에만 숨길 기록 id (데이터는 지우지 않음). 1: 옛 테스트 딸기, 10: 딸기(그림이 없어 숨김), 11: 화면 확인 중 저장한 테스트용 몬스테라
    hiddenIds: [1, 10, 11],

    // 실시간 (Supabase readings 테이블)
    sync: {
      sendEveryMs: 2000, // 보내기 간격
      freshMs: 10000, // 받기 모드에서 이보다 오래된 값이면 성장을 멈춥니다
      sources: { sensor: "sensor", slider: "slider", test: "test" }, // readings.source에 들어가는 글자
      autoTest: { min: 24, max: 30, halfSeconds: 60 }, // 24°C에서 30°C까지 60초 동안 오르고 60초 동안 내려옵니다
    },

    // 햇빛 주기 (Supabase commands 테이블, 아두이노에 'S' 한 글자)
    sun: {
      cmd: "sun", // commands.cmd
      serialChar: "S", // 아두이노가 받으면 3초 동안 가장 밝게 켜집니다
      lampMs: 3000, // 램프가 밝게 켜지는 시간 (아두이노와 같게)
      cooldownMs: 5000, // 한 번 누르면 이 시간 동안 버튼이 쉽니다
      ackTimeoutMs: 5000, // 받기 화면: 이 안에 done_at이 안 채워지면 "램프 연결 안 됨"
      noteMs: 3000, // 결과 문구를 보여 주는 시간
      growBoost: 1.5, // 햇빛을 받는 동안 게이지가 차는 속도 배율 (자라는 중일 때만)
      source: "receive", // 받기 화면이 넣는 commands.source
    },

    // 화면 아래 QR이 가리키는 주소
    qrUrl: "https://seoy57626-ux.github.io/onsil-design-system/garden.html",

    stages: ["새싹"], // 카테고리 공통 단계. 그다음부터는 품종 단계

    // 그림 파일. 없으면 임시 그림이 나옵니다.
    // plants-lowpoly: images/plants의 내 그림을 garden-lowpoly-extract.py로 바꾼 로우폴리 그림 (같은 크기, 같은 이름)
    // 원래 그림으로 돌리려면 "images/plants"
    images: {
      dir: "images/plants-lowpoly",
      ext: "png",
      fullMinWidth: 400, // 이보다 좁은 그림은 단계 그림이 아니라 얹는 조각 그림으로 봅니다
      sprout: { tropical: "sprout_3", bonsai: "sprout_1", fruit: "sprout_2" }, // 카테고리별 새싹
      // 파일이 없는 그림. 요청하지 않고 바로 임시 그림을 씁니다 (그림이 생기면 여기서 빼기)
      missing: ["strawberry_grow", "strawberry_done", "strawberry_fruit"],
      // 입체 로우폴리를 한 각도로 미리 그려 둔 그림 (컬렉션, 화분 고르기). 꽃과 열매 조각까지 한 장에 들어 있습니다.
      // 키우기 화면과 도감 패널은 dir의 그림을 쓰고, lowpoly3d.js가 그 위에 입체로 돌려 그립니다.
      still: "images/plants-3d",
    },

    // 점수에 따라 개수가 달라지는 열매 자리 (그림 안에서 가로 %, 세로 %)
    fruitSlots: {
      strawberry: [[29, 83], [72, 83], [33, 75], [68, 75], [42, 71], [58, 71]],
    },
  };

  // 컬렉션 상세의 식물도감 글. 섹션 순서는 GUIDE_SECTIONS를 따릅니다.
  const GUIDE_SECTIONS = [
    ["kind", "분류"],
    ["origin", "원산지"],
    ["habitat", "자생 환경"],
    ["look", "생김새"],
    ["growth", "자라는 방식"],
    ["care", "키우는 법"],
    ["story", "이야기"],
    ["note", "알아 두기"],
  ];
  const GUIDE = {
    monstera: {
      en: "MONSTERA",
      latin: "Monstera deliciosa",
      kind: "천남성과 몬스테라속",
      origin: "멕시코 남부에서 파나마까지 중앙아메리카",
      habitat: "덥고 습한 열대우림. 큰 나무에 기대어 위로 타고 오른다",
      look: "어린잎은 갈라지지 않은 하트 모양이다. 자랄수록 잎이 깃처럼 갈라지고 구멍이 생긴다. 줄기 마디에서 공중뿌리가 내려온다",
      growth: "빠르게 자란다. 공중뿌리로 나무를 붙잡고 빛이 있는 쪽으로 뻗는다",
      care: "밝은 간접광이 좋다. 겉흙이 마르면 물을 준다. 18~30°C에서 잘 자라고, 습도가 높을수록 잎이 크게 펼쳐진다",
      story: "학명 deliciosa는 '맛있는'이라는 뜻이다. 다 익은 열매는 먹을 수 있다",
      note: "잎의 구멍은 거센 바람을 흘려보내고, 아래 잎까지 빛이 닿게 돕는다고 여겨진다",
    },
    alocasia: {
      en: "ALOCASIA",
      latin: "Alocasia macrorrhizos",
      kind: "천남성과 알로카시아속",
      origin: "동남아시아에서 오스트레일리아 북동부까지",
      habitat: "따뜻하고 그늘진 숲 가장자리와 물가",
      look: "잎은 하트 모양이고 아주 크다. 자생지에서는 잎 하나가 1m를 넘기도 한다. 굵은 땅속줄기에 양분을 저장한다",
      growth: "빠르게 자란다. 새 잎이 나면 오래된 잎이 하나씩 진다",
      care: "밝은 간접광이 좋다. 흙을 촉촉하게 유지한다. 18~30°C에서 잘 자라고, 15°C 아래로 내려가면 잎을 떨군다",
      story: "잎이 코끼리 귀를 닮아 '코끼리귀'라고도 부른다",
      note: "습한 날 잎 끝에 물방울이 맺힌다. 줄기와 잎의 즙은 피부를 자극할 수 있다",
    },
    plum: {
      en: "PLUM BLOSSOM",
      short: "PLUM", // 컬렉션 원형 보기처럼 짧게 쓰는 곳
      latin: "Prunus mume",
      kind: "장미과 벚나무속",
      origin: "중국에서 왔고, 한국과 일본에서 오래 길러 왔다",
      habitat: "겨울이 뚜렷한 온대 지방",
      look: "잎보다 꽃이 먼저 핀다. 다섯 장의 흰색 또는 분홍색 꽃잎에 향이 짙다. 열매는 매실이다",
      growth: "천천히 자란다. 겨울 추위를 겪어야 봄에 꽃눈이 열린다",
      care: "햇빛이 잘 드는 곳과 물 빠짐이 좋은 흙이 좋다. 겨울에는 바깥의 찬 공기를 쐬어 준다",
      story: "매란국죽 사군자 가운데 하나다. 추위 속에 가장 먼저 피어 지조와 기다림을 상징한다",
      note: "2~4월에 피고, 매실은 6월쯤 여문다",
    },
    pine: {
      en: "PINE",
      latin: "Pinus densiflora",
      kind: "소나무과 소나무속",
      origin: "한국, 일본, 중국 동북부",
      habitat: "햇빛이 잘 드는 산비탈과 메마른 땅",
      look: "바늘잎이 두 개씩 묶여 난다. 줄기 위쪽 껍질이 붉은 갈색이다. 솔방울이 달린다",
      growth: "천천히 자란다. 사계절 내내 푸른 잎을 유지한다",
      care: "햇빛을 충분히 받아야 한다. 건조에 강해서 물은 흙이 마른 뒤에 준다",
      story: "십장생 가운데 하나다. 오래 사는 나무로 변치 않는 마음을 상징한다",
      note: "분재에서는 가지를 다듬어 긴 세월을 작은 화분 안에 표현한다",
    },
    lemon: {
      en: "LEMON",
      latin: "Citrus limon",
      kind: "운향과 귤속",
      origin: "인도 북동부와 미얀마, 중국 남부 일대로 여겨진다",
      habitat: "따뜻하고 햇빛이 많은 아열대",
      look: "잎은 늘 푸르고 윤기가 난다. 흰 꽃은 향기롭다. 가지에 가시가 있다. 초록 열매가 익으면 노랗게 변한다",
      growth: "보통 속도로 자란다. 꽃이 지고 열매가 익기까지 몇 달이 걸린다",
      care: "하루 대부분 햇빛을 받아야 한다. 겉흙이 마르면 물을 준다. 10°C 아래의 추위에 약하다",
      story: "잎을 비비면 열매처럼 상큼한 향이 난다",
      note: "따뜻하면 한 해에도 여러 번 꽃을 피운다",
    },
    strawberry: {
      en: "STRAWBERRY",
      latin: "Fragaria × ananassa",
      kind: "장미과 딸기속",
      origin: "18세기 유럽에서 북아메리카와 남아메리카의 야생 딸기가 만나 생긴 재배종",
      habitat: "선선한 들판과 숲 가장자리를 좋아하는 야생 딸기에서 왔다",
      look: "잎은 세 장씩 모여 난다. 꽃은 흰색이고 꽃잎이 다섯 장이다. 빨간 열매 겉에 작은 점이 박혀 있다",
      growth: "보통 속도로 자란다. 땅 위로 기는줄기를 뻗어 새 포기를 만든다",
      care: "햇빛이 잘 드는 곳에서 흙을 촉촉하게 유지한다. 선선한 온도에서 열매가 달다",
      story: "우리가 먹는 빨간 부분은 꽃받침이 부푼 것이다",
      note: "겉의 작은 점 하나하나가 씨앗을 품은 실제 열매다",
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
    if (e.screenT < t[0]) return "온도가 낮음";
    if (e.screenT > t[1]) return "온도가 높음";
    if (cat === "tropical" && e.hIdx < 60) return "습도가 낮음";
    if (cat === "bonsai" && e.hIdx < c.hum[0]) return "습도가 낮음";
    if (cat === "bonsai" && e.hIdx > c.hum[1]) return "습도가 높음";
    return "";
  }

  function pickVariety(pot) {
    const c = CONFIG.categories[pot.cat];
    const p = c.pick;
    const early = pot.early;
    if (p.fixed) return p.fixed;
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
    sensor: { connected: false, t: null, h: null, sun: 0, at: 0 },
    pot: null,
    view: "pick",
    mode: MODE,
    send: { on: false, autoTest: false, autoStart: 0, lastAt: 0, failed: false, busy: false },
    remote: { t: null, h: null, source: null, createdAt: 0, at: 0, status: "connecting", error: false },
    sun: { until: 0, coolUntil: 0, pendingId: null, timer: 0 }, // until: 화면 햇빛이 끝나는 때
    vlamp: { on: false, sunUntil: 0 }, // 테스트용 가상 램프. 발표 때 실수로 켜지지 않게 기본은 꺼짐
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
  // 햇빛을 받는 중: 아두이노가 sun=1을 보내는 동안, 또는 햇빛을 보낸(받은) 뒤 lampMs 동안
  const sunActive = () => (sensorFresh() && state.sensor.sun === 1) || Date.now() < state.sun.until;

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

    // 기본 단계 수에서 한 단계 시간을 나눕니다 (새싹, 자람, 완성이면 넘어가는 횟수 2)
    const defaultSteps = CONFIG.stages.length + 1;
    const S = CONFIG.speed;
    const ownStage = pot.stage >= FIRST_VARIETY_STAGE && S.stageSeconds[pot.variety];
    const stageSeconds = ownStage || S.fullSeconds[pot.cat] / defaultSteps;
    const perStage = stageSeconds * slowFactor();
    let delta = 0;
    if (score >= g.growFrom) delta = (sec / perStage) * score;
    else if (score < g.shrinkBelow) delta = -S.shrinkPerTick / slowFactor();
    if (delta > 0 && sunActive()) delta *= CONFIG.sun.growBoost; // 햇빛을 받아 조금 더 빨리 자랍니다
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
  function findImage(name, dir = CONFIG.images.dir) {
    if (!name || CONFIG.images.missing.includes(name)) return Promise.resolve(null);
    const key = `${dir}/${name}`;
    if (!imageCache.has(key)) {
      imageCache.set(
        key,
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ src: img.src, width: img.naturalWidth });
          img.onerror = () => resolve(null);
          img.src = `${dir}/${name}.${CONFIG.images.ext}`;
        })
      );
    }
    return imageCache.get(key);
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
      draw() +
      ph.pot() +
      `</svg>`
    );
  }

  const isPiece = (found) => Boolean(found) && found.width < CONFIG.images.fullMinWidth;

  // 단계 그림 한 장. 작은 조각 그림이면 바탕 그림 위에 정해진 자리마다 얹습니다.
  // still이면 미리 그린 입체 그림 한 장(조각까지 들어 있음)만 씁니다.
  async function makeLayer(spec, still) {
    const layer = document.createElement("div");
    layer.className = "plant__layer";
    layer.dataset.name = spec.image;
    if (still) {
      const found = await findImage(spec.image, CONFIG.images.still);
      if (found) {
        const img = document.createElement("img");
        img.src = found.src;
        img.alt = "";
        layer.append(img);
        return layer;
      }
    }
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
  // still: 미리 그린 입체 그림을 씁니다 (컬렉션, 화분 고르기). 아니면 평면 그림이고, 입체는 lowpoly3d.js가 따라 그립니다.
  function createPlantView(box, still = false) {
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
      const layer = await makeLayer(spec, still);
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
      setLampNote("이 브라우저는 연결 불가, 크롬 필요", true);
      return;
    }
    try {
      serial.port = await navigator.serial.requestPort();
      await serial.port.open({ baudRate: CONFIG.serial.baudRate });
    } catch (err) {
      serial.port = null;
      setLampNote(err && err.name === "NotFoundError" ? "포트 선택 안 됨" : "연결 실패, 다시 시도", true, true);
      return;
    }
    state.sensor = { connected: true, t: null, h: null, sun: 0, at: 0 };
    state.vlamp.on = false; // 진짜 램프가 연결되면 가상 램프는 끕니다
    setLampNote("연결됨, 값 대기 중");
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
    state.sensor.sun = Number(data.sun) === 1 ? 1 : 0;
    state.sensor.at = Date.now();
    setLampNote("2초마다 값 받는 중");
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
    state.sensor = { connected: false, t: null, h: null, sun: 0, at: 0 };
    if (was) setLampNote("연결 끊김, 슬라이더 값 사용", true, true);
    render(env());
  }

  if ("serial" in navigator) {
    navigator.serial.addEventListener("disconnect", (e) => {
      if (serial.port && e.target === serial.port) disconnectLamp();
    });
  }

  // 램프에 한 글자 보내기
  async function writeLamp(text) {
    if (!serial.port || !serial.port.writable) return false;
    let writer;
    try {
      writer = serial.port.writable.getWriter();
      await writer.write(new TextEncoder().encode(text));
      return true;
    } catch (err) {
      console.warn("serial write", err);
      return false;
    } finally {
      writer?.releaseLock();
    }
  }

  /* =========================================================
     7 · 화면
     ========================================================= */
  const $ = (sel) => document.querySelector(sel);
  const out = (key, text) => document.querySelectorAll(`[data-out="${key}"]`).forEach((el) => (el.textContent = text));
  // 안내 문구: 문제가 생겼을 때(alert)만 화면에 보이고, 평소에는 스크린 리더용으로만 남긴다.
  // 한 번 일어난 문제(brief)는 ALERT_MS 뒤 다시 숨긴다. 계속되는 문제는 풀릴 때까지 보인다
  const ALERT_MS = 5000;
  const noteTimers = {};
  const note = (key, text, alert, brief = false) => {
    clearTimeout(noteTimers[key]);
    const nodes = document.querySelectorAll(`[data-out="${key}"]`);
    nodes.forEach((el) => {
      el.textContent = text;
      el.classList.toggle("sr-only", !alert);
    });
    if (alert && brief) noteTimers[key] = setTimeout(() => nodes.forEach((el) => el.classList.add("sr-only")), ALERT_MS);
  };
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
    hud: $("[data-lamp-card]"),
    connect: $("[data-connect]"),
    demo: $("[data-demo]"),
    done: $("[data-done]"),
    save: $("[data-save]"),
    steps: $("[data-stage-scale]"),
    syncCard: $("[data-sync-card]"),
    send: $("[data-send]"),
    autotest: $("[data-autotest]"),
    modeLink: $("[data-mode-link]"),
    sun: $("[data-sun]"),
    vlamp: $("[data-vlamp]"),
    dial: $("[data-dial]"),
    link: $("[data-link]"),
  };
  const plantView = createPlantView($("[data-plant-box]"));
  let lampNote = "9600bps, 크롬에서 연결";
  const setLampNote = (text, alert = false, brief = false) => {
    lampNote = text;
    note("lamp-note", text, alert, brief);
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
    if (isDone(pot)) return "다 자람";
    if (pot.waiting) return state.remote.t == null ? "노트북 값 대기 중" : "새 값이 없어 멈춤";
    if (!pot.ticks) return "환경 읽는 중";
    if (pot.stage === FIRST_VARIETY_STAGE && pot.gauge < 0.1) return `${withRo(CONFIG.varieties[pot.variety].name)} 자라기 시작`;
    const spec = stageSpec(pot.cat, pot.stage, pot.variety);
    if (pot.stage > FIRST_VARIETY_STAGE && pot.gauge < 0.1 && spec.note) return spec.note;
    const hint = hintFor(pot, e);
    const s = pot.score;
    const g = CONFIG.growth;
    const base =
      s >= 0.75 ? "잘 자라는 중" : s >= g.growFrom ? "천천히 자라는 중" : s >= g.shrinkBelow ? "자라지 않음" : "시드는 중";
    return hint ? `${base}, ${hint}` : base;
  }

  // 다이얼 가운데 별: 잘 자람(채움), 느림(연하게), 멈춤(빈 테두리). 문구(noteFor)와 같은 기준입니다
  function growthState(pot) {
    if (isDone(pot)) return "good";
    if (pot.waiting || !pot.ticks) return "stop";
    const s = pot.score;
    return s >= 0.75 ? "good" : s >= CONFIG.growth.growFrom ? "slow" : "stop";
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
      out("lamp-title", "받은 값");
      out("lamp-state", sourceName);
      els.hud.dataset.lamp = e.waiting ? "off" : "on";
    } else {
      out("lamp-title", "Onsil Lamp");
      out("lamp-state", state.sensor.connected ? "연결됨" : "끊김");
      els.hud.dataset.lamp = state.sensor.connected ? "on" : "off";
    }
    els.connect.textContent = state.sensor.connected ? "연결 끊기" : "램프 연결";
    els.screen.dataset.sunlight = sunActive() ? "on" : "off";
    renderVlamp();
    els.temp.disabled = Boolean(e.fromSensor || e.auto);
    els.hum.disabled = Boolean(e.fromSensor);
    if (e.fromSensor || e.auto) els.temp.value = clamp(e.realT, CONFIG.sliders.temp.min, CONFIG.sliders.temp.max);
    if (e.fromSensor) els.hum.value = clamp(e.h, CONFIG.sliders.hum.min, CONFIG.sliders.hum.max);
    const help = e.fromSensor ? "램프 센서 값 사용 중" : "램프가 없을 때 쓰는 값";
    out("temp-help", e.auto ? "자동 테스트로 온도 움직이는 중" : help);
    renderSync(e);
    renderDial(e);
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
    out("heading", `${c.en} Pot`);
    out("plant-meta", `${c.name} ${v ? v.name : "품종 미정"}`);
    renderLikes(pot.cat, pot.variety);
    out("plant-time", clock(pot.seconds));
    out("plant-title", v ? `${v.name} ${stageName}` : stageName);
    note("plant-note", noteFor(pot, e), pot.waiting && state.remote.t != null);
    const growth = growthState(pot);
    els.dial.dataset.growth = growth;
    els.gauge.dataset.growth = growth;

    const pct = Math.floor(pot.gauge * 100);
    out("gauge-num", `${pct}%`);
    els.gauge.style.setProperty("--gauge", pot.gauge.toFixed(4));
    els.gauge.classList.toggle("is-falling", pot.falling);
    // 다 자라면 막대만 숨기고 새싹, 성장, 완성 아이콘은 남긴다
    els.gauge.toggleAttribute("data-done", done);
    els.gaugeBar.setAttribute("aria-valuenow", String(pct));

    renderSteps(names, pot.stage);

    plantView.setImage(stageSpec(pot.cat, pot.stage, pot.variety), pot.ticks > 0);
    plantView.setLook(quality(pot), pot.wilting);
    plantView.setFruits(v && v.fruit && pot.stage >= FIRST_VARIETY_STAGE ? pot.variety : null, v && v.fruit ? fruitCount(pot) : 0);

    els.done.hidden = !done;
    if (done) {
      out("done-title", v.name);
      out("done-note", `${duration(pot.seconds)} 키움. 평균 화면 ${(pot.sum.screenT / pot.ticks).toFixed(1)}°C, 습도 ${Math.round(pot.sum.h / pot.ticks)}%`);
      if (pot.savedLocal) out("done-note", "연결 안 됨, 이 기기에 임시 저장. 연결되면 자동 업로드");
      els.save.disabled = pot.saved;
      els.save.textContent = pot.saved ? (pot.savedLocal ? "임시 저장됨" : "담음") : "컬렉션에 담기";
      document.querySelectorAll("[data-after-save]").forEach((b) => (b.hidden = !pot.saved));
    }
  }

  // 성장 단계 아이콘 (24 칸 선 그림). 단계 이름(새싹, 자람 등)은 그대로 두고 아이콘만 고릅니다
  const STEP_ICON = {
    sprout:
      '<path d="M12 21V13"/><path d="M12 14C12 10.5 9.5 8.5 6 8.5C6 12 8.5 14 12 14Z"/><path d="M12 13C12 9.5 14.5 7.5 18 7.5C18 11 15.5 13 12 13Z"/>',
    grow:
      '<path d="M12 21V5"/><path d="M12 17C9 17 7 15 7 12C10 12 12 14 12 17Z"/><path d="M12 13C15 13 17 11 17 8C14 8 12 10 12 13Z"/><path d="M12 9C10 9 8.5 7.5 8.5 5.5C10.5 5.5 12 7 12 9Z"/>',
    bloom:
      '<path d="M12 21V12"/><circle cx="12" cy="7.5" r="1.6"/><circle cx="12" cy="4.2" r="1.9"/><circle cx="15.2" cy="6.6" r="1.9"/><circle cx="14" cy="10.3" r="1.9"/><circle cx="10" cy="10.3" r="1.9"/><circle cx="8.8" cy="6.6" r="1.9"/>',
    fruit: '<circle cx="12" cy="14.5" r="6"/><path d="M12 8.5V6"/><path d="M12 6.5C12 4.5 13.8 3 16.5 3C16.5 5 14.7 6.5 12 6.5Z"/>',
    done:
      '<path d="M7 15H17L15.8 21H8.2Z"/><path d="M12 15V8"/><path d="M12 11C9.5 11 8 9.5 8 7C10.5 7 12 8.5 12 11Z"/><path d="M12 10C14.5 10 16 8.5 16 6C13.5 6 12 7.5 12 10Z"/>',
  };
  const STEP_KIND = { 새싹: "sprout", 자람: "grow", 성장: "grow", 꽃: "bloom", 열매: "fruit", 완성: "done" };

  // 성장 단계 아이콘. 레몬처럼 단계가 많은 품종이면 아이콘이 늘어납니다. 지금 단계만 진하게
  function renderSteps(names, current) {
    const ol = els.steps;
    if (ol.dataset.names !== names.join("|")) {
      ol.dataset.names = names.join("|");
      ol.innerHTML = "";
      names.forEach((name) => {
        const li = document.createElement("li");
        li.className = "stage-icons__item";
        li.title = name;
        li.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${STEP_ICON[STEP_KIND[name] || "grow"]}</svg><span class="sr-only"></span>`;
        li.lastChild.textContent = name;
        ol.append(li);
      });
    }
    [...ol.children].forEach((li, i) => {
      if (i + 1 === current) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
  }

  /* ---------- 환경 다이얼 ----------
     바깥 링 화면 온도(27~32°C), 안쪽 링 습도 지수(0~100). 링은 아래가 트인 270도.
     좋아하는 범위는 노란 띠, 지금 값은 링 위의 별. 값을 보여 주기만 하고 점수 계산은 하지 않습니다 */
  const DIAL = { start: -135, span: 270 }; // 12시에서 시계 방향 각도
  const dialAngle = (q) => DIAL.start + DIAL.span * clamp(q, 0, 1);
  const tempQ = (t) => (t - CONFIG.temp.screenMin) / (CONFIG.temp.screenMax - CONFIG.temp.screenMin);
  const dialBand = (key) => els.dial.querySelector(`[data-dial-band="${key}"]`);
  const dialMark = (key) => els.dial.querySelector(`[data-dial-mark="${key}"]`);

  // 좋아하는 범위. 점수 규칙(SCORE, hintFor)과 같은 범위입니다.
  // 습도: 분재는 hum 범위, 열대는 습할수록 좋음(지수 60 미만이면 "습도가 낮음"), 열매는 습도와 상관없음
  function likedRanges(cat, variety) {
    const c = CONFIG.categories[cat];
    const v = variety && CONFIG.varieties[variety];
    return { temp: (v && v.temp) || c.temp, hum: c.hum || (cat === "tropical" ? [60, 100] : [0, 100]) };
  }

  // 링 위 띠: lo~hi (0~1). 원은 pathLength 360, CSS로 12시에서 시작하게 돌려 둡니다
  function setBand(el, lo, hi) {
    const a = (dialAngle(lo) + 360) % 360;
    const len = DIAL.span * (clamp(hi, 0, 1) - clamp(lo, 0, 1));
    el.style.strokeDasharray = `${len} ${360 - len}`;
    el.style.strokeDashoffset = String(-a);
  }

  function renderDial(e) {
    els.dial.toggleAttribute("data-missing", Boolean(e.missing));
    dialMark("temp").style.transform = `rotate(${dialAngle(tempQ(e.screenT)).toFixed(2)}deg)`;
    dialMark("hum").style.transform = `rotate(${dialAngle(e.hIdx / 100).toFixed(2)}deg)`;
    const pot = state.pot;
    const L = pot && likedRanges(pot.cat, pot.variety);
    const now = e.missing ? "받은 값 없음" : `화면 ${e.screenT.toFixed(1)}°C, 습도 지수 ${Math.round(e.hIdx)}`;
    out("dial-sr", L ? `${now}. 좋아하는 범위 화면 ${L.temp[0]}~${L.temp[1]}°C, 습도 지수 ${L.hum[0]}~${L.hum[1]}` : now);
  }

  // 품종이 갈려서 좋아하는 범위가 바뀌면 다시 그립니다
  function renderLikes(cat, variety) {
    const key = `${cat}/${variety || ""}`;
    if (els.dial.dataset.likes === key) return;
    els.dial.dataset.likes = key;
    const L = likedRanges(cat, variety);
    setBand(dialBand("temp"), tempQ(L.temp[0]), tempQ(L.temp[1]));
    setBand(dialBand("hum"), L.hum[0] / 100, L.hum[1] / 100);
  }

  /* ---------- 화면 전환 ---------- */
  function show(view) {
    if (view === "garden" && !state.pot) view = "pick";
    state.view = view;
    document.querySelectorAll("[data-view]").forEach((el) => (el.hidden = el.dataset.view !== view));
    // 위 메뉴에서 지금 화면을 굵게 (화분 고르기도 온실에 속함)
    const navKey = view === "collection" ? "collection" : "garden";
    document.querySelectorAll(".garden__nav [data-go]").forEach((b) => {
      if (b.dataset.go === navKey) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    window.scrollTo({ top: 0 });
    if (view === "collection") return renderCollection();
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
    if (pot && !isDone(pot) && pot.ticks > 0 && !confirm("키우던 화분을 두고 새로 고른다.")) return;
    if (pot && isDone(pot) && !pot.saved && !confirm("아직 컬렉션에 담지 않았다. 두고 새로 고른다.")) return;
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
      out("done-note", "저장 실패, 다시 시도");
    }
    render(env());
  }

  let collectionToken = 0;
  async function renderCollection() {
    const my = ++collectionToken;
    out("collection-lead", "불러오는 중");
    const loaded = await window.OnsilStore.loadCollection();
    const online = loaded.online;
    // 지금 없는 옛 품종(토마토 등) 기록은 지우지 않고 화면에서만 뺍니다
    const items = loaded.items.filter((item) => CONFIG.varieties[item.variety] && !CONFIG.hiddenIds.includes(item.id));
    if (my !== collectionToken) return null; // 더 나중에 연 화면이 있으면 그쪽을 씁니다
    const offline = online ? "" : " (연결 안 됨, 이 기기에 임시 저장된 것만 표시)";
    out("collection-lead", (items.length ? `${items.length}개 모음` : "아직 모은 식물 없음. 화분을 끝까지 키우면 여기에 담긴다.") + offline);
    renderGreenhouse(items);
    renderRing(items);
    return items;
  }

  /* ---------- 컬렉션 보기 전환 (배치, 원형). 처음엔 원형 ---------- */
  const VIEW_KEY = "onsil.collectionView";
  const greenhouse = document.querySelector("[data-greenhouse]");
  const space = document.querySelector("[data-greenhouse-space]");
  const viewButtons = document.querySelectorAll("[data-collection-view]");

  const ringBox = document.querySelector("[data-ring]");
  function setCollectionView(name) {
    if (!["greenhouse", "ring"].includes(name) || (name === "ring" && !ringBox)) name = ringBox ? "ring" : "greenhouse";
    greenhouse.hidden = name !== "greenhouse";
    if (ringBox) ringBox.hidden = name !== "ring";
    viewButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.collectionView === name)));
    if (name === "ring") layoutRing();
    try {
      localStorage.setItem(VIEW_KEY, name);
    } catch {}
  }
  viewButtons.forEach((b) => b.addEventListener("click", () => setCollectionView(b.dataset.collectionView)));

  /* ---------- 온실 보기: 하얀 공간에 화분을 직접 놓기 ----------
     자리(x, y)는 화분 바닥 가운데를 공간 너비, 높이에 대한 비율로 둡니다. 그래서 화면 크기가 달라도 배치가 같아요. */
  const GH = {
    potWidth: 0.13, // 크기 배율 1일 때 화분 너비 (공간 너비 대비)
    scaleRange: [0.5, 2.2],
    foot: 0.95, // 그림 속 화분 바닥 (세로 95%)
    longPressMs: 450, // 이만큼 누르고 있으면 크기 조절
    moveTolerance: 6, // px. 이보다 덜 움직이면 짧게 누른 것으로 봅니다
    keyStep: 0.01,
  };
  let pots = [];

  const spaceRatio = () => {
    const r = space.getBoundingClientRect();
    return r.height ? r.width / r.height : 1.6;
  };
  const potWidth = (p) => GH.potWidth * p.place.scale;

  function clampPlace(p) {
    const w = potWidth(p);
    p.place.scale = clamp(p.place.scale, ...GH.scaleRange);
    p.place.x = clamp(p.place.x, w / 2, 1 - w / 2);
    p.place.y = clamp(p.place.y, Math.min(1, GH.foot * w * spaceRatio()), 1);
  }

  // 아래쪽(y가 큰) 화분일수록 앞에 보입니다
  function applyPlace(p) {
    const { x, y } = p.place;
    p.el.style.left = `${(x * 100).toFixed(3)}%`;
    p.el.style.top = `${(y * 100).toFixed(3)}%`;
    p.el.style.width = `${(potWidth(p) * 100).toFixed(3)}%`;
    p.el.style.zIndex = String(1 + Math.round(y * 1000));
  }

  // 다른 화분과 겹치지 않는 자리를 찾아 흩어 놓습니다. 끝까지 못 찾으면 가장 덜 겹치는 자리에 둡니다.
  function scatter(targets) {
    const R = spaceRatio();
    const boxOf = (p) => {
      const w = potWidth(p);
      return { l: p.place.x - w * 0.42, r: p.place.x + w * 0.42, t: p.place.y - w * R * 0.92, b: p.place.y };
    };
    const placed = pots.filter((p) => !targets.includes(p));
    const order = [...targets].sort(() => Math.random() - 0.5);
    for (const p of order) {
      let best = null;
      let bestGap = -Infinity;
      for (let k = 0; k < 300; k++) {
        const w = potWidth(p);
        const top = Math.min(0.99, GH.foot * w * R);
        p.place.x = w / 2 + Math.random() * (1 - w);
        p.place.y = top + Math.random() * (1 - top);
        const b = boxOf(p);
        let gap = 1;
        for (const q of placed) {
          const c = boxOf(q);
          gap = Math.min(gap, Math.max(c.l - b.r, b.l - c.r, c.t - b.b, b.t - c.b));
        }
        if (gap > bestGap) {
          bestGap = gap;
          best = { ...p.place };
        }
        if (gap > 0.03) break;
      }
      p.place = best;
      clampPlace(p);
      applyPlace(p);
      placed.push(p);
    }
  }

  function greenhouseStatus(text) {
    out("greenhouse-status", text);
  }

  async function persist(list) {
    greenhouseStatus("저장 중");
    const results = await Promise.all(list.map((p) => window.OnsilStore.savePlacement(p.item, { ...p.place })));
    list.forEach((p) => (p.item.placement = { ...p.place }));
    greenhouseStatus(results.every(Boolean) ? "배치 저장됨" : "연결 안 됨, 이 기기에 보관. 다음에 다시 업로드");
  }

  function makePot(item, index) {
    const el = document.createElement("div");
    el.className = "greenhouse__pot";
    el.setAttribute("role", "button");
    el.tabIndex = 0;
    el.setAttribute("aria-label", speciesName(item));
    el.dataset.variety = item.variety || ""; // 엽서 우표에 쓰는 이름 (postcard.js)
    el.dataset.en = speciesEn(item, true);
    el.innerHTML = '<div class="plant-box"></div><span class="greenhouse__handle" aria-hidden="true"></span>';
    const p = { item, index, el, place: item.placement ? { ...item.placement } : { x: 0.5, y: 1, scale: 1 } };
    showFinalPlant(el.querySelector(".plant-box"), item, true);
    bindPot(p);
    return p;
  }

  // 그림의 투명한 곳은 누를 수 없게, 칠해진 곳을 누른 화분만 잡습니다 (앞에 있는 화분부터 봅니다)
  const alphaCache = new Map();
  function alphaMap(img) {
    if (!img.complete || !img.naturalWidth) return null;
    let m = alphaCache.get(img.src);
    if (!m) {
      const n = 96;
      const c = document.createElement("canvas");
      c.width = c.height = n;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, n, n);
      m = { n, data: ctx.getImageData(0, 0, n, n).data };
      alphaCache.set(img.src, m);
    }
    return m;
  }
  function paintedAt(p, x, y) {
    const imgs = p.el.querySelectorAll(".plant-box img");
    if (!imgs.length) {
      // 임시 그림: 가운데 부분을 누를 수 있게 합니다
      const r = p.el.getBoundingClientRect();
      const u = (x - r.left) / r.width;
      const v = (y - r.top) / r.height;
      return u > 0.25 && u < 0.75 && v > 0.3 && v < 0.97;
    }
    for (const img of imgs) {
      const r = img.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const m = alphaMap(img);
      if (!m) return true;
      const cx = Math.floor(((x - r.left) / r.width) * m.n);
      const cy = Math.floor(((y - r.top) / r.height) * m.n);
      // 가는 줄기도 잡히게 둘레 한 칸까지 봅니다
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const px = clamp(cx + i, 0, m.n - 1);
          const py = clamp(cy + j, 0, m.n - 1);
          if (m.data[(py * m.n + px) * 4 + 3] > 40) return true;
        }
    }
    return false;
  }
  const potAt = (x, y) =>
    [...pots].sort((a, b) => b.place.y - a.place.y).find((p) => paintedAt(p, x, y)) || null;

  let gesture = null; // { p, x, y, place, W, H, mode, timer, id }
  space.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || gesture) return;
    const p = potAt(e.clientX, e.clientY);
    if (!p) return;
    e.preventDefault();
    space.setPointerCapture(e.pointerId);
    const r = space.getBoundingClientRect();
    gesture = { p, id: e.pointerId, x: e.clientX, y: e.clientY, place: { ...p.place }, W: r.width, H: r.height, mode: null };
    gesture.timer = setTimeout(() => {
      if (!gesture || gesture.mode) return;
      gesture.mode = "resize";
      p.el.classList.add("is-resizing");
    }, GH.longPressMs);
  });
  space.addEventListener("pointermove", (e) => {
    if (!gesture) {
      if (e.pointerType === "mouse") space.style.cursor = potAt(e.clientX, e.clientY) ? "grab" : "";
      return;
    }
    if (e.pointerId !== gesture.id) return;
    const g = gesture;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.mode) {
      if (Math.hypot(dx, dy) < GH.moveTolerance) return;
      clearTimeout(g.timer);
      g.mode = "drag";
      g.p.el.classList.add("is-dragging");
      space.style.cursor = "grabbing";
    }
    g.p.place = { ...g.place };
    if (g.mode === "drag") {
      g.p.place.x += dx / g.W;
      g.p.place.y += dy / g.H;
    } else {
      // 손잡이는 오른쪽 위 모서리. 오른쪽 위로 끌면 커지고 왼쪽 아래로 끌면 작아집니다. 바닥 자리는 그대로예요.
      const w0 = GH.potWidth * g.place.scale * g.W;
      g.p.place.scale = (g.place.scale * (w0 + (dx - dy) / 2)) / w0;
    }
    clampPlace(g.p);
    applyPlace(g.p);
  });
  function endGesture(e, cancelled) {
    if (!gesture || (e && e.pointerId !== gesture.id)) return;
    const g = gesture;
    gesture = null;
    clearTimeout(g.timer);
    g.p.el.classList.remove("is-dragging", "is-resizing");
    space.style.cursor = "";
    const changed = JSON.stringify(g.place) !== JSON.stringify(g.p.place);
    if (changed) persist([g.p]);
    // 옮기지도, 길게 누르지도 않았으면 도감을 엽니다
    else if (!g.mode && !cancelled) openSpecimen(g.p.item, g.p.index);
  }
  space.addEventListener("pointerup", (e) => endGesture(e, false));
  space.addEventListener("pointercancel", (e) => endGesture(e, true));
  space.addEventListener("contextmenu", (e) => e.preventDefault());
  // 손가락으로 화분을 잡으면 화면이 스크롤되지 않게 합니다. 빈 곳을 밀면 그대로 스크롤돼요.
  space.addEventListener(
    "touchstart",
    (e) => {
      const t = e.touches[0];
      if (t && potAt(t.clientX, t.clientY)) e.preventDefault();
    },
    { passive: false }
  );

  function bindPot(p) {
    const el = p.el;
    // 키보드: 방향키로 옮기고 +, - 로 크기를 바꿉니다
    let saveTimer = 0;
    el.addEventListener("keydown", (e) => {
      const step = GH.keyStep * (e.shiftKey ? 5 : 1);
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openSpecimen(p.item, p.index);
        return;
      }
      if (moves[e.key]) {
        p.place.x += moves[e.key][0];
        p.place.y += moves[e.key][1];
      } else if (e.key === "+" || e.key === "=") p.place.scale *= 1.08;
      else if (e.key === "-") p.place.scale /= 1.08;
      else return;
      e.preventDefault();
      clampPlace(p);
      applyPlace(p);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => persist([p]), 500);
    });
  }

  function renderGreenhouse(items) {
    space.replaceChildren();
    pots = items.map((item, i) => makePot(item, items.length - i));
    pots.forEach((p) => space.append(p.el));
    pots.forEach((p) => {
      clampPlace(p);
      applyPlace(p);
    });
    greenhouseStatus("");
    // 처음 보는 화분은 빈자리에 흩어 놓고 그 자리를 저장합니다
    const fresh = pots.filter((p) => !p.item.placement);
    if (fresh.length && !greenhouse.hidden) {
      scatter(fresh);
      persist(fresh);
    } else if (fresh.length) {
      pendingScatter = fresh;
    }
  }
  // 온실 보기가 숨겨진 동안에는 공간 크기를 몰라서, 처음 열 때 흩어 놓습니다
  let pendingScatter = null;
  viewButtons.forEach((b) =>
    b.addEventListener("click", () => {
      if (!greenhouse.hidden && pendingScatter) {
        const list = pendingScatter.filter((p) => pots.includes(p));
        pendingScatter = null;
        scatter(list);
        persist(list);
      }
    })
  );

  document.querySelector("[data-greenhouse-scatter]").addEventListener("click", () => {
    scatter(pots);
    persist(pots);
  });

  /* ---------- 원형 보기: 원통에 둘러 놓고 돌려 보기 ----------
     각도는 도(deg). angle이 k * step이면 k번째 화분이 정면에 옵니다.
     움직임은 목표 각도(target)를 현재 각도(cur)가 따라가는 방식이고, 놓으면 가장 가까운 화분에 맞춥니다. */
  const RING = {
    tilt: -6, // 위에서 살짝 내려다보는 각도
    gapRatio: 1.35, // 화분 사이 여유 (화분 너비 대비)
    follow: 7, // 따라가는 빠르기 (초당)
    fling: 220, // 놓을 때 속도(px/ms)에 곱해 더 도는 시간(ms)
    maxSpeed: 1.5, // px/ms. 놓을 때 속도 상한 (한 번에 너무 많이 돌지 않게)
    moveTolerance: 6, // px. 이보다 덜 움직이면 누른 것으로 봅니다
    focus: 1.6, // 정면 화분 배율. 무대 높이, 너비에 안 들어가면 들어가는 만큼만 키웁니다
  };
  const ringReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ringStage = document.querySelector("[data-ring-stage]");
  const ringDrum = document.querySelector("[data-ring-drum]");
  let ringPots = [];
  let ringStep = 360;
  let ringRadius = 0;
  let ringCur = 0;
  let ringTarget = 0;
  let ringFrame = 0;
  let ringLast = 0;
  let ringFront = -1;
  let ringFocus = 1; // 이번 크기에서 실제로 쓰는 정면 배율

  const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
  const frontIndex = (angle) => {
    const n = ringPots.length;
    return n ? ((Math.round(angle / ringStep) % n) + n) % n : -1;
  };

  function renderRing(items) {
    if (!ringDrum) return; // 원형 보기가 없는 화면(로우폴리 시험판 등)
    ringDrum.replaceChildren();
    ringPots = items.map((item, i) => {
      const li = document.createElement("li");
      li.className = "ring__pot";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ring__btn";
      btn.setAttribute("aria-label", speciesName(item));
      btn.innerHTML = '<div class="plant-box"></div>';
      li.append(btn);
      ringDrum.append(li);
      showFinalPlant(btn.querySelector(".plant-box"), item, true);
      const pot = { item, index: items.length - i, li, btn };
      btn.addEventListener("click", () => {
        if (ringDragged) return;
        openSpecimen(item, pot.index);
      });
      // 키보드로 옮겨 온 화분은 정면으로 돌립니다
      btn.addEventListener("focus", () => ringGo(i));
      return pot;
    });
    ringCur = ringTarget = 0;
    ringFront = -1;
    layoutRing();
  }

  // 화분 너비로 반지름을 정합니다. 보기가 숨겨져 있으면 크기를 몰라서 보일 때 다시 부릅니다.
  function layoutRing() {
    const n = ringPots.length;
    if (!n || !ringBox || ringBox.hidden) return;
    const w = ringPots[0].li.offsetWidth;
    ringStep = 360 / n;
    ringRadius = n < 3 ? w * 0.6 * (n - 1) : (w * RING.gapRatio) / 2 / Math.tan(Math.PI / n);
    // 커진 화분이 무대 위, 옆으로 잘리지 않을 만큼만 키웁니다 (화분은 바닥 가운데를 기준으로 커짐)
    const margin = parseFloat(getComputedStyle(ringStage).getPropertyValue("--space-lg")) || 16;
    const roomH = ringStage.clientHeight - (parseFloat(getComputedStyle(ringDrum).bottom) || 0) - margin;
    const roomW = ringStage.clientWidth - 2 * margin;
    ringFocus = clamp(Math.min(RING.focus, roomH / w, roomW / w), 1, RING.focus);
    // 돌리는 동안 어느 순간에도 커진 화분이 옆 화분과 겹치지 않게, 모자라면 원을 넓힙니다
    if (ringFocus > 1 && n > 2) {
      let lo = ringRadius,
        hi = ringRadius * 4;
      if (!ringClear(ringRadius, w)) {
        for (let i = 0; i < 20; i++) {
          const mid = (lo + hi) / 2;
          if (ringClear(mid, w)) hi = mid;
          else lo = mid;
        }
        ringRadius = hi;
      }
    }
    drawRing();
  }

  // 정면에서 한 칸(ringStep) 안쪽일 때만 커지고, 멀어질수록 부드럽게 원래 크기로 (코사인 곡선)
  function ringScaleAt(rel) {
    const a = Math.abs(wrapDeg(rel)) / ringStep;
    return a >= 1 ? 1 : 1 + (ringFocus - 1) * (0.5 + 0.5 * Math.cos(Math.PI * a));
  }
  // 반지름 r에서, 한 칸 사이 어느 각도로 돌아 있어도 보이는 이웃끼리 화면 가로로 겹치지 않는지
  function ringClear(r, w) {
    for (let t = 0; t <= 1.0001; t += 0.05) {
      let prev = null;
      for (let k = -3; k <= 3; k++) {
        const rel = (k - t) * ringStep;
        if (Math.cos((rel * Math.PI) / 180) < 0.05) continue;
        const cur = { x: r * Math.sin((rel * Math.PI) / 180), hw: (w / 2) * ringScaleAt(rel) };
        if (prev && cur.x - prev.x < cur.hw + prev.hw) return false;
        prev = cur;
      }
    }
    return true;
  }

  function drawRing() {
    // 기울이면 정면 화분이 반지름 * sin(기울기)만큼 내려가니, 그만큼 올려 정면 화분 바닥을 무대 바닥선에 둡니다
    const lift = ringRadius * Math.sin((RING.tilt * Math.PI) / 180);
    ringDrum.style.transform = `translateY(${lift.toFixed(1)}px) translateZ(${(-ringRadius).toFixed(1)}px) rotateX(${RING.tilt}deg) rotateY(${(-ringCur).toFixed(3)}deg)`;
    // 화분은 원 위 자기 자리에 서서 늘 정면(보는 사람)을 봅니다.
    // 정면에서 멀어질수록 흐리게, 뒤쪽 절반은 누를 수 없게
    ringPots.forEach((p, i) => {
      const rel = wrapDeg(i * ringStep - ringCur);
      p.li.style.transform = `rotateY(${(i * ringStep).toFixed(3)}deg) translateZ(${ringRadius.toFixed(1)}px) rotateY(${(-rel).toFixed(3)}deg) rotateX(${-RING.tilt}deg)`;
      const c = Math.cos((rel * Math.PI) / 180);
      const back = c < 0.05;
      p.li.style.opacity = back ? "0" : Math.min(1, 0.25 + c).toFixed(3);
      p.li.style.visibility = back ? "hidden" : "";
      p.li.inert = back;
    });
    const k = frontIndex(ringCur);
    // 정면 화분 키우기. 모션 줄이기면 크기가 이어지며 변하지 않고 정면 하나만 큰 상태
    ringPots.forEach((p, i) => {
      const s = ringReduce.matches ? (i === k ? ringFocus : 1) : ringScaleAt(i * ringStep - ringCur);
      p.li.style.setProperty("--ring-s", s.toFixed(4));
    });
    if (k !== ringFront) {
      ringFront = k;
      setRingName(k < 0 ? null : ringPots[k].item);
    }
  }

  function ringTick(now) {
    const dt = Math.min(0.1, (now - ringLast) / 1000);
    ringLast = now;
    ringCur += (ringTarget - ringCur) * Math.min(1, dt * RING.follow);
    const done = Math.abs(ringTarget - ringCur) < 0.01;
    if (done) ringCur = ringTarget;
    drawRing();
    if (done || ringDragging) {
      ringFrame = 0;
      ringDrum.classList.toggle("is-moving", ringDragging);
      return;
    }
    ringFrame = requestAnimationFrame(ringTick);
  }
  function ringAnimate() {
    if (ringReduce.matches) {
      // 모션 줄이기: 따라가는 움직임 없이 바로 그 자리로
      ringCur = ringTarget;
      drawRing();
      return;
    }
    ringDrum.classList.add("is-moving");
    if (!ringFrame) {
      ringLast = performance.now();
      ringFrame = requestAnimationFrame(ringTick);
    }
  }
  // k번째 화분을 정면으로. 지금 각도에서 가장 가까운 쪽으로 돕니다.
  function ringGo(k) {
    if (!ringPots.length) return;
    ringTarget = ringCur + wrapDeg(k * ringStep - ringCur);
    ringAnimate();
  }
  const ringSnap = (deg) => Math.round(deg / ringStep) * ringStep;

  document.querySelectorAll("[data-ring-step]").forEach((b) =>
    b.addEventListener("click", () => {
      if (!ringPots.length) return;
      ringTarget = ringSnap(ringTarget) + Number(b.dataset.ringStep) * ringStep;
      ringAnimate();
    })
  );

  // 끌기: 화분 하나 너비만큼 끌면 한 칸 돕니다
  let ringDragging = false;
  let ringDragged = false;
  let ringDrag = null;
  ringStage?.addEventListener("pointerdown", (e) => {
    if (!ringPots.length || (e.pointerType === "mouse" && e.button !== 0)) return;
    ringDrag = { x: e.clientX, start: ringCur, id: e.pointerId, lastX: e.clientX, lastT: e.timeStamp, v: 0 };
    ringDragged = false;
  });
  ringStage?.addEventListener("pointermove", (e) => {
    if (!ringDrag || e.pointerId !== ringDrag.id) return;
    const dx = e.clientX - ringDrag.x;
    if (!ringDragging) {
      if (Math.abs(dx) < RING.moveTolerance) return;
      ringDragging = ringDragged = true;
      ringStage.setPointerCapture(e.pointerId);
      ringStage.classList.add("is-drag");
      ringDrum.classList.add("is-moving");
    }
    const degPerPx = ringStep / (ringPots[0].li.offsetWidth * RING.gapRatio);
    // 놓을 때 쓸 속도는 최근 움직임을 부드럽게 섞어 둡니다
    const dt = Math.max(8, e.timeStamp - ringDrag.lastT);
    const v = clamp((e.clientX - ringDrag.lastX) / dt, -RING.maxSpeed, RING.maxSpeed);
    ringDrag.v = ringDrag.v * 0.6 + v * 0.4;
    ringDrag.lastX = e.clientX;
    ringDrag.lastT = e.timeStamp;
    ringCur = ringTarget = ringDrag.start - dx * degPerPx;
    drawRing();
  });
  function ringRelease(e) {
    if (!ringDrag || e.pointerId !== ringDrag.id) return;
    if (ringDragging) {
      const degPerPx = ringStep / (ringPots[0].li.offsetWidth * RING.gapRatio);
      // 놓을 때의 속도만큼 조금 더 돌고, 가장 가까운 화분에 멈춥니다
      const fling = ringReduce.matches ? 0 : ringDrag.v * RING.fling * degPerPx;
      ringTarget = ringSnap(ringCur - fling);
      ringDragging = false;
      ringStage.classList.remove("is-drag");
      ringAnimate();
      // 끌고 난 직후의 click은 도감을 열지 않습니다
      setTimeout(() => (ringDragged = false), 0);
    }
    ringDrag = null;
  }
  ringStage?.addEventListener("pointerup", ringRelease);
  ringStage?.addEventListener("pointercancel", ringRelease);

  // 가로 휠(트랙패드)로 돌리기. 세로 휠은 페이지 스크롤에 둡니다.
  let ringWheelTimer = 0;
  ringStage?.addEventListener(
    "wheel",
    (e) => {
      if (!ringPots.length || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const degPerPx = ringStep / (ringPots[0].li.offsetWidth * RING.gapRatio);
      ringTarget += e.deltaX * degPerPx;
      ringAnimate();
      clearTimeout(ringWheelTimer);
      ringWheelTimer = setTimeout(() => {
        ringTarget = ringSnap(ringTarget);
        ringAnimate();
      }, 160);
    },
    { passive: false }
  );

  // 방향키: 이웃 화분으로 포커스를 옮기면 focus 처리에서 정면으로 돕니다
  ringStage?.addEventListener("keydown", (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d || !ringPots.length) return;
    e.preventDefault();
    const n = ringPots.length;
    const k = (((frontIndex(ringTarget) + d) % n) + n) % n;
    ringPots[k].btn.focus({ preventScroll: true });
  });

  if (ringStage && window.ResizeObserver) new ResizeObserver(() => layoutRing()).observe(ringStage);

  try {
    setCollectionView(localStorage.getItem(VIEW_KEY) || "ring");
  } catch {}

  // 영어 이름(첫 글자만 대문자). 원형 보기는 짧은 이름을 쓴다
  const speciesEn = (item, short = false) => {
    const g = GUIDE[item.variety];
    const raw = g ? (short && g.short) || g.en : "";
    return raw ? raw.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()) : "";
  };
  // 원형 보기 정면 화분 이름: 영어로 보이고, 스크린 리더용 한글 이름은 숨겨서 붙인다
  function setRingName(item) {
    document.querySelectorAll('[data-out="ring-name"]').forEach((el) => {
      el.textContent = "";
      el.removeAttribute("lang");
      if (!item) return;
      const en = speciesEn(item, true);
      if (!en) {
        el.textContent = speciesName(item);
        return;
      }
      const name = document.createElement("span");
      name.lang = "en";
      name.textContent = en;
      const ko = document.createElement("span");
      ko.className = "sr-only";
      ko.textContent = ` ${speciesName(item)}`;
      el.append(name, ko);
    });
  }
  const speciesName = (item) => {
    const v = CONFIG.varieties[item.variety];
    return v ? v.name : CONFIG.retired[item.variety] || item.variety || "이름 없음";
  };
  // 점수와 열매 개수가 없는 옛 기록은 가장 건강한 모습으로 보여 줍니다
  const itemQuality = (item) => (item.quality !== null && Number.isFinite(Number(item.quality)) ? clamp(Number(item.quality), 0, 1) : null);

  function showFinalPlant(box, item, still = false) {
    const v = CONFIG.varieties[item.variety];
    const view = createPlantView(box, still);
    const finalSpec = v ? varietyStages(item.variety).slice(-1)[0] : { image: `${item.variety}_done` };
    view.setImage(finalSpec, false);
    view.setLook(itemQuality(item) ?? 1, false);
    if (v && v.fruit) view.setFruits(item.variety, item.fruitCount ?? CONFIG.look.fruit[1]);
  }

  /* ---------- 컬렉션 상세 (식물도감) ---------- */
  const specimen = document.querySelector("[data-specimen]");
  const specimenOut = (key, text) => (specimen.querySelector(`[data-specimen-out="${key}"]`).textContent = text);

  function specimenSection(label, rows) {
    const sec = document.createElement("section");
    sec.className = "specimen__section";
    const h = document.createElement("h3");
    h.className = "specimen__label t-caption";
    h.textContent = label;
    sec.append(h);
    if (typeof rows === "string") {
      const p = document.createElement("p");
      p.className = "t-body-kr";
      p.textContent = rows;
      sec.append(p);
    } else {
      const dl = document.createElement("dl");
      dl.className = "specimen__rows t-body-s";
      rows.forEach(([k, val]) => {
        const dt = document.createElement("dt");
        dt.className = "muted";
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = val;
        dl.append(dt, dd);
      });
      sec.append(dl);
    }
    return sec;
  }

  function openSpecimen(item, index) {
    const guide = GUIDE[item.variety];
    const nameEl = specimen.querySelector('[data-specimen-out="name"]');
    const en = guide && guide.en ? guide.en.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()) : "";
    if (en) {
      nameEl.lang = "en";
      nameEl.textContent = en;
      const ko = document.createElement("span");
      ko.className = "sr-only";
      ko.textContent = ` ${speciesName(item)}`;
      nameEl.append(ko);
    } else {
      nameEl.removeAttribute("lang");
      nameEl.textContent = speciesName(item);
    }
    specimenOut("latin", guide ? guide.latin : "");

    const box = specimen.querySelector("[data-specimen-sections]");
    box.innerHTML = "";
    if (guide) GUIDE_SECTIONS.forEach(([key, label]) => box.append(specimenSection(label, guide[key])));

    const t = Number(item.avgRealTemp);
    const hum = item.avgHumidity != null ? Number(item.avgHumidity) : NaN;
    const q = itemQuality(item);
    // 딸기는 점수로 정한 개수, 레몬은 완성 단계에 얹는 개수(점수와 상관없음)입니다
    const v = CONFIG.varieties[item.variety];
    const last = v && v.stages ? v.stages[v.stages.length - 1] : null;
    const fruits = v && v.fruit ? item.fruitCount ?? CONFIG.look.fruit[1] : last && last.piece ? last.slots.length : item.fruitCount || 0;
    const record = [
      ["날짜", item.savedAt ? new Date(item.savedAt).toLocaleDateString("ko-KR") : "기록 없음"],
      ["키운 시간", duration(item.grownSeconds || 0)],
      ["평균 온도", Number.isFinite(t) ? `${t.toFixed(1)}°C (화면 ${toScreenTemp(t).toFixed(1)}°C)` : "기록 없음"],
      ["평균 습도", Number.isFinite(hum) ? `${Math.round(hum)}%` : "기록 없음"],
      ["점수", q != null ? `${q.toFixed(2)} / 1.00` : "기록 없음"],
      ["열매 개수", fruits ? `${fruits}개` : "없음"],
    ];
    if (item.pending) record.push(["저장", "이 기기에 임시 저장"]);
    // 첫 화면 목록에서 품종만 골라 연 경우(아직 키운 기록 없음)는 기록 칸을 뺍니다
    if (!item.unsaved) box.append(specimenSection("키운 기록", record));

    showFinalPlant(specimen.querySelector("[data-specimen-plant]"), item);
    specimen.querySelector(".specimen__scroll").scrollTop = 0;
    if (!specimen.open) specimen.showModal();
  }

  specimen.querySelector("[data-specimen-close]").addEventListener("click", () => specimen.close());
  // 패널 바깥(어두운 배경)을 누르면 닫습니다
  specimen.addEventListener("click", (ev) => {
    if (ev.target === specimen) specimen.close();
  });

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
      // 브라우저가 오프라인이면 Supabase가 끊김을 알리기 전이라도 끊긴 것으로 본다
      const live = r.status === "live" && navigator.onLine;
      els.syncCard.dataset.sync = live ? "on" : "off";
      out("sync-title", "실시간 받기");
      out("sync-state", r.error ? "읽기 실패" : live ? "실시간 연결됨" : r.status === "connecting" ? "연결 중" : "끊김");
      out("sync-label-1", "마지막 받음");
      out("sync-value-1", r.t == null ? "없음" : `${timeOf(r.at)} ${ago(r.at)}`);
      out("sync-label-2", "보낸 곳");
      out("sync-value-2", r.source ? SOURCE_NAME[r.source] || r.source : "없음");
      out(
        "sync-note",
        r.error ? "Supabase 읽기 실패" : !live ? "다시 연결 중" : e.waiting ? "노트북 값 대기 중" : "노트북 값으로 자라는 중"
      );
      // 받기 모드: 다이얼 아래 작은 표시로 노트북 연결 상태와 마지막 받은 시간
      // 실시간 연결이 끊기면 인터넷 끊김, 마지막 값이 freshMs(10초) 안이면 연결됨, 넘으면 값 없음
      const fresh = r.t != null && Date.now() - r.at <= CONFIG.sync.freshMs;
      const d = new Date(r.at);
      els.link.dataset.on = live && fresh ? "on" : "off";
      out(
        "link-state",
        !live
          ? "인터넷 연결 끊김"
          : fresh
            ? "노트북 연결됨"
            : r.t == null
              ? "노트북 값 없음"
              : `노트북 값 없음 (마지막 받음 ${pad2(d.getHours())}:${pad2(d.getMinutes())})`
      );
    } else {
      const s = state.send;
      els.syncCard.dataset.sync = s.on && !s.failed ? "on" : "off";
      out("sync-title", "실시간 보내기");
      out("sync-state", s.on ? (s.failed ? "보내기 실패" : "보내는 중") : "꺼짐");
      out("sync-label-1", "보내는 값");
      out("sync-value-1", `${SOURCE_NAME[e.source]} ${e.realT.toFixed(1)}°C`);
      out("sync-label-2", "마지막 보냄");
      out("sync-value-2", s.lastAt ? `${timeOf(s.lastAt)} ${ago(s.lastAt)}` : "없음");
      note(
        "sync-note",
        s.failed ? "보내기 실패, 인터넷과 테이블 권한 확인 필요" : s.on ? "2초마다 Supabase로 보내는 중" : "켜면 2초마다 Supabase로 보냄",
        s.on && s.failed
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
    window.addEventListener("offline", () => renderSync(env()));
    window.addEventListener("online", () => {
      renderSync(env());
      fetchLatest();
    });
  }

  /* ---------- 햇빛 주기 ----------
     노트북(보내기): 누르면 램프에 바로 'S'. commands에 새 'sun'이 오면 'S'를 보내고 done_at을 채웁니다.
     휴대폰(받기): 누르면 commands에 cmd='sun'을 넣고, done_at이 채워지는지 5초 동안 봅니다.
     진짜 램프가 없고 가상 램프가 켜져 있으면 'S' 대신 화면의 작은 램프가 3초 동안 가장 밝아집니다. */
  const SUN_IDLE = "램프가 3초 동안 가장 밝게 켜진다";
  let sunNoteTimer = 0;
  const SUN_ALERTS = ["보내기 실패", "램프 연결 안 됨"];
  function setSunNote(text, keep) {
    note("sun-note", text, SUN_ALERTS.includes(text));
    clearTimeout(sunNoteTimer);
    if (!keep) sunNoteTimer = setTimeout(() => note("sun-note", SUN_IDLE, false), CONFIG.sun.noteMs);
  }

  // 화면에 햇빛을 lampMs 동안 비춥니다 (게이지도 그동안 조금 더 빨리 참)
  function shine() {
    state.sun.until = Date.now() + CONFIG.sun.lampMs;
    render(env());
    setTimeout(() => render(env()), CONFIG.sun.lampMs + 50);
  }

  function renderVlamp() {
    const box = els.vlamp && els.vlamp.parentElement;
    if (!box) return;
    const v = state.vlamp;
    const lit = v.on && Date.now() < v.sunUntil;
    box.dataset.state = lit ? "sun" : v.on ? "on" : "off";
    els.vlamp.setAttribute("aria-pressed", String(v.on));
    out("vlamp-state", state.sensor.connected ? "진짜 램프 사용 중" : lit ? "가장 밝게" : v.on ? "켜짐" : "꺼짐");
  }

  const lampReady = () => Boolean(serial.port) || state.vlamp.on;

  // 노트북에 연결된 램프(진짜 또는 가상)에 햇빛. 보냈으면 true
  async function lampSun() {
    if (serial.port) {
      if (!(await writeLamp(CONFIG.sun.serialChar))) return false;
    } else if (state.vlamp.on) {
      state.vlamp.sunUntil = Date.now() + CONFIG.sun.lampMs;
    } else {
      return false;
    }
    shine();
    return true;
  }

  function startCooldown() {
    state.sun.coolUntil = Date.now() + CONFIG.sun.cooldownMs;
    els.sun.disabled = true;
    setTimeout(() => {
      els.sun.disabled = false;
    }, CONFIG.sun.cooldownMs);
  }

  async function giveSun() {
    if (Date.now() < state.sun.coolUntil) return;
    startCooldown();
    if (state.mode === "send") {
      setSunNote((await lampSun()) ? "램프에 햇빛 전달됨" : "램프 연결 안 됨");
      return;
    }
    // 받기: commands에 넣고 노트북이 done_at을 채우기를 기다립니다
    if (!db()) return setSunNote("보내기 실패");
    setSunNote("햇빛 보내는 중", true);
    try {
      const { data, error } = await db()
        .from("commands")
        .insert({ cmd: CONFIG.sun.cmd, source: CONFIG.sun.source })
        .select("id")
        .single();
      if (error) throw error;
      state.sun.pendingId = data.id;
    } catch (err) {
      console.warn("commands insert", err);
      return setSunNote("보내기 실패");
    }
    clearTimeout(state.sun.timer);
    state.sun.timer = setTimeout(checkSunAck, CONFIG.sun.ackTimeoutMs);
  }

  // 5초가 지나면 실시간을 놓쳤을 수도 있으니 한 번 더 읽어 봅니다
  async function checkSunAck() {
    const id = state.sun.pendingId;
    if (id == null) return;
    state.sun.pendingId = null;
    try {
      const { data } = await db().from("commands").select("done_at").eq("id", id).single();
      if (data && data.done_at) return setSunNote("램프에 햇빛 전달됨");
    } catch {}
    setSunNote("램프 연결 안 됨");
  }

  // 받기: done_at이 채워진 줄 (누가 눌렀든 화면에 햇빛)
  function onSunDone(row) {
    if (row.cmd !== CONFIG.sun.cmd || !row.done_at) return;
    if (row.id === state.sun.pendingId) {
      state.sun.pendingId = null;
      clearTimeout(state.sun.timer);
      setSunNote("램프에 햇빛 전달됨");
    }
    shine();
  }

  // 보내기(램프 노트북): 새 'sun'을 받으면 먼저 done_at을 채워 내 것으로 하고 램프에 보냅니다.
  // 램프가 없으면 그대로 두어 받기 화면이 "램프 연결 안 됨"을 보게 합니다
  async function onSunCommand(row) {
    if (row.cmd !== CONFIG.sun.cmd || row.done_at || !lampReady()) return;
    try {
      const { data, error } = await db()
        .from("commands")
        .update({ done_at: new Date().toISOString() })
        .eq("id", row.id)
        .is("done_at", null)
        .select("id");
      if (error) throw error;
      if (!data || !data.length) return; // 다른 노트북이 먼저 받음
    } catch (err) {
      console.warn("commands update", err);
      return;
    }
    // 이미 햇빛 중이면 다시 보내지 않습니다 (연타 방지)
    if (Date.now() < state.sun.until) return setSunNote("다른 화면에서 햇빛 받음");
    setSunNote((await lampSun()) ? "다른 화면에서 햇빛 받음" : "램프 연결 안 됨");
  }

  function listenCommands() {
    if (!db()) return;
    const ch = db().channel("onsil-commands");
    if (state.mode === "send") {
      ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "commands" }, (p) => onSunCommand(p.new));
    } else {
      ch.on("postgres_changes", { event: "UPDATE", schema: "public", table: "commands" }, (p) => onSunDone(p.new));
    }
    ch.subscribe();
  }

  /* ---------- QR ---------- */
  function renderQr() {
    const box = $("[data-qr]");
    const link = $("[data-qr-link]");
    if (!box || !link) return;
    link.href = CONFIG.qrUrl;
    link.textContent = "";
    CONFIG.qrUrl
      .replace(/^https:\/\//, "")
      .split("/")
      .forEach((part, i) => {
        if (i) link.append("/", document.createElement("wbr"));
        link.append(part);
      });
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
      const view = createPlantView(box, true);
      view.setImage(stageSpec(box.dataset.preview, 1), false);
    });
  }

  // 화분 고르기: 마우스가 없는 기기(휴대폰, 태블릿)는 칸이 화면에 들어오면 한 번 이름이 올라가고 설명이 드러난다.
  // 마우스가 있으면 CSS의 :hover와 :focus-visible이 같은 일을 한다.
  function pickReveal() {
    const cols = document.querySelectorAll(".pick__btn");
    if (!cols.length || matchMedia("(hover: hover) and (pointer: fine)").matches || !window.IntersectionObserver) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }),
      { threshold: 0.6 }
    );
    cols.forEach((b) => io.observe(b));
  }

  setupSliders();
  previews();
  pickReveal();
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
  if (HAS_SERIAL) setLampNote(lampNote);
  else setLampNote("이 브라우저는 연결 불가, 크롬 필요", true);

  // 보내기 / 받기
  $(".garden").dataset.mode = state.mode;
  if (HAS_SERIAL) {
    els.modeLink.hidden = false;
    if (state.mode === "send") {
      els.modeLink.href = "garden.html?mode=receive";
      els.modeLink.target = "_blank";
      els.modeLink.textContent = "받기 모드로 열기";
    } else {
      els.modeLink.href = "garden.html";
      els.modeLink.textContent = "보내기 모드로 열기";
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
  // 가상 램프는 주소에 ?test=1 이 있을 때만 보입니다 (전시, 채점 화면에서는 숨김)
  const TEST = PARAMS.get("test") === "1";
  document.querySelectorAll("[data-test-only]").forEach((el) => (el.hidden = !TEST));
  els.sun.addEventListener("click", giveSun);
  els.vlamp.addEventListener("click", () => {
    if (!TEST || state.sensor.connected) return renderVlamp(); // 진짜 램프가 있으면 켜지 않습니다
    state.vlamp.on = !state.vlamp.on;
    state.vlamp.sunUntil = 0;
    renderVlamp();
  });
  listenCommands();
  if (state.mode === "receive") startReceiving();
  else setInterval(sendReading, CONFIG.sync.sendEveryMs);

  renderQr();
  setInterval(tick, CONFIG.tickMs / TIME_SCALE);
  setInterval(() => render(env()), 1000); // 마지막 받은 시간, 자동 테스트 온도
  render(env());

  // 첫 화면 화분 목록에서 왔을 때: ?specimen=monstera → 컬렉션을 열고 그 품종 도감을 엽니다.
  // 모은 것이 있으면 가장 최근 것, 없으면 품종 설명만 보여 줍니다.
  const wantSpecimen = PARAMS.get("specimen");
  if (wantSpecimen && CONFIG.varieties[wantSpecimen]) {
    history.replaceState(null, "", location.pathname);
    Promise.resolve(show("collection")).then((items) => {
      if (!items) return;
      const i = items.findIndex((it) => it.variety === wantSpecimen);
      if (i >= 0) openSpecimen(items[i], items.length - i);
      else openSpecimen({ variety: wantSpecimen, category: CONFIG.varieties[wantSpecimen].category, unsaved: true }, 0);
    });
  }

  // 확인용
  window.onsilGarden = { CONFIG, state, env, toScreenTemp, toHumIndex, autoTestTemp, sunActive, createPlantView, varietyStages };
})();
