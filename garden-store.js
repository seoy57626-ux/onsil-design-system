// 온실 컬렉션 저장소
// Supabase collection 테이블에 저장합니다. 연결이 안 되면 이 기기의 localStorage에 임시로 두었다가,
// 다음에 연결되면 자동으로 올립니다. garden.js는 아래 두 함수만 씁니다.
//
// 테이블: collection (id, species text, category text, grow_seconds int, avg_temp real, avg_hum real,
//                     score real, fruit_count int, created_at)
//   species  = 품종 키 (monstera, alocasia, plum, pine, lemon, strawberry)
//   category = 카테고리 키 (tropical, bonsai, fruit)
//   avg_temp = 키우는 동안 평균 실제 온도(°C), avg_hum = 평균 실제 습도(%)
//   score    = 키우는 동안 평균 점수(0~1). 클수록 크고 진하게 보여요
//   fruit_count = 열매 개수 (열매 카테고리가 아니면 0)
//   pos_x, pos_y = 온실 보기에서 화분 바닥 가운데 자리 (공간 너비, 높이에 대한 0~1 비율). 비어 있으면 흩어 놓아요
//   pos_scale    = 온실 보기에서 화분 크기 배율 (1이 기본)
window.OnsilStore = (() => {
  const LOCAL_KEY = "onsil.collection.pending.v1";
  const PLACE_KEY = "onsil.placement.pending.v1"; // 올리지 못한 배치 { id: {x, y, scale} }
  const TABLE = "collection";
  const db = () => window.OnsilSupabase && window.OnsilSupabase.client;

  const readLocal = () => {
    try {
      const list = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  };
  const writeLocal = (list) => localStorage.setItem(LOCAL_KEY, JSON.stringify(list));

  const toRow = (e) => ({
    species: e.variety,
    category: e.category,
    grow_seconds: Math.round(e.grownSeconds),
    avg_temp: e.avgRealTemp,
    avg_hum: e.avgHumidity,
    score: e.quality,
    fruit_count: e.fruitCount,
    ...(e.placement ? placementRow(e.placement) : {}),
  });
  const placementRow = (p) => ({ pos_x: p.x, pos_y: p.y, pos_scale: p.scale });
  const fromRow = (r) => ({
    id: r.id,
    variety: r.species,
    category: r.category,
    grownSeconds: r.grow_seconds,
    avgRealTemp: r.avg_temp,
    avgHumidity: r.avg_hum,
    quality: r.score,
    fruitCount: r.fruit_count,
    savedAt: r.created_at,
    placement: r.pos_x != null && r.pos_y != null ? { x: r.pos_x, y: r.pos_y, scale: r.pos_scale ?? 1 } : null,
    pending: false,
  });

  async function insertRow(entry) {
    const client = db();
    if (!client) throw new Error("no supabase");
    const { data, error } = await client.from(TABLE).insert(toRow(entry)).select().single();
    if (error) throw error;
    return fromRow(data);
  }

  // 임시 저장한 것을 올립니다. 하나라도 실패하면 남은 것은 그대로 둡니다.
  let flushing = null;
  function flushPending() {
    if (flushing) return flushing;
    flushing = (async () => {
      let list = readLocal();
      while (list.length) {
        const last = list[list.length - 1]; // 오래된 것부터
        await insertRow(last);
        list = readLocal().filter((x) => x.id !== last.id);
        writeLocal(list);
      }
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  // 식물 하나를 저장합니다. 돌려주는 항목의 pending이 true면 이 기기에 임시 저장된 것입니다.
  async function saveToCollection(entry) {
    try {
      const saved = await insertRow(entry);
      flushPending().catch(() => {});
      return saved;
    } catch {
      const local = {
        ...entry,
        id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        savedAt: new Date().toISOString(),
        pending: true,
      };
      writeLocal([local, ...readLocal()]);
      return local;
    }
  }

  // 읽기는 라이브러리가 여러 번 다시 시도해서 오프라인일 때 오래 걸립니다. 이 시간이 지나면 임시 저장분만 보여 줍니다.
  const READ_TIMEOUT_MS = 6000;
  const withTimeout = (promise, ms) =>
    Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

  const readPlaces = () => {
    try {
      return JSON.parse(localStorage.getItem(PLACE_KEY) || "{}") || {};
    } catch {
      return {};
    }
  };
  const writePlaces = (map) => localStorage.setItem(PLACE_KEY, JSON.stringify(map));

  async function updateRow(id, placement) {
    const client = db();
    if (!client) throw new Error("no supabase");
    const { data, error } = await client.from(TABLE).update(placementRow(placement)).eq("id", id).select("id");
    if (error) throw error;
    if (!data || !data.length) throw new Error("not updated"); // 권한이 없으면 오류 없이 0줄이 돌아옵니다
  }

  // 온실 보기의 화분 자리를 저장합니다. 올리지 못하면 이 기기에 두었다가 다음에 다시 올려요.
  async function savePlacement(item, placement) {
    if (item.pending) {
      writeLocal(readLocal().map((x) => (x.id === item.id ? { ...x, placement } : x)));
      return true;
    }
    try {
      await updateRow(item.id, placement);
      const map = readPlaces();
      if (map[item.id]) {
        delete map[item.id];
        writePlaces(map);
      }
      return true;
    } catch {
      writePlaces({ ...readPlaces(), [item.id]: placement });
      return false;
    }
  }

  async function flushPlaces() {
    const map = readPlaces();
    for (const id of Object.keys(map)) {
      try {
        await updateRow(id, map[id]);
        const now = readPlaces();
        delete now[id];
        writePlaces(now);
      } catch {}
    }
  }

  async function loadOnce() {
    try {
      await flushPending();
    } catch {}
    try {
      await flushPlaces();
    } catch {}
    try {
      const client = db();
      if (!client) throw new Error("no supabase");
      const { data, error } = await withTimeout(
        client.from(TABLE).select("*").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(200),
        READ_TIMEOUT_MS
      );
      if (error) throw error;
      // 임시 저장분은 서버 목록을 받은 뒤에 읽어야 같은 식물이 두 번 나오지 않습니다
      const pending = readLocal().map((x) => ({ ...x, pending: true }));
      // 아직 올리지 못한 배치가 있으면 그쪽이 더 최근이에요
      const places = readPlaces();
      const rows = data.map(fromRow).map((x) => (places[x.id] ? { ...x, placement: places[x.id] } : x));
      return { items: [...pending, ...rows], online: true };
    } catch {
      return { items: readLocal().map((x) => ({ ...x, pending: true })), online: false };
    }
  }

  // 모은 식물을 최근 것부터 돌려줍니다. online이 false면 임시 저장분만 있는 것입니다.
  // 여러 번 불려도 하나씩 차례로 처리합니다.
  let queue = Promise.resolve();
  function loadCollection() {
    const run = queue.then(loadOnce, loadOnce);
    queue = run.catch(() => {});
    return run;
  }

  return { saveToCollection, loadCollection, savePlacement };
})();
