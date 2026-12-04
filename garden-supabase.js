// Supabase 연결 정보
// publishable(anon) 키는 브라우저에 공개되는 키예요. 무엇을 읽고 쓸 수 있는지는 Supabase의 테이블 권한과 정책이 정합니다.
window.OnsilSupabase = (() => {
  const SUPABASE_URL = "https://mgyjcljhwptbwddzkdgg.supabase.co";
  const SUPABASE_KEY = "sb_publishable_D123m9FbUryK2YC89PKHKw_kVPRPEVL";

  // CDN이 안 열리면 client는 null이고, 화면은 연결 없이 동작합니다.
  const client = window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } })
    : null;

  return { client };
})();
