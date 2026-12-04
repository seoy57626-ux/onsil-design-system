# 온실 (溫室)

공간의 온도에 따라 화면 속 식물이 자라는 조명.

| 파일 | 내용 |
| --- | --- |
| `index.html` | 컨셉 페이지 |
| `garden.html` | 온실 화면 (화분 고르기, 키우기, 컬렉션) |
| `garden.js` | 온실 화면 동작. 맨 위 `CONFIG`에 숫자를 모아 두었어요 |
| `garden-store.js` | 컬렉션 저장. Supabase, 안 되면 localStorage에 임시 저장 |
| `garden-supabase.js` | Supabase 주소와 publishable 키 |
| `garden.css` | 온실 화면 배치. `style.css` 토큰만 씁니다 |

## 실행

Web Serial은 `localhost`나 `https`에서만 됩니다. 크롬으로 여세요.

```sh
python3 -m http.server 8000
# http://localhost:8000/garden.html
```

확인용으로 `garden.html?fast=20`처럼 열면 2초 한 번을 0.1초마다 돌립니다. 성장 규칙은 그대로예요.

## 램프 연결

- 아두이노는 9600bps로 2초마다 한 줄씩 보냅니다: `{"t":27.4,"h":48.0}`
- "램프 연결"을 누르고 포트를 고르면 센서값이 슬라이더보다 우선합니다.
- 6초 넘게 값이 안 오면 슬라이더 값으로 돌아갑니다.

## 노트북과 휴대폰 (Supabase 실시간)

- **보내기 모드 (노트북, 크롬):** "온도 보내기"를 켜면 2초마다 `readings`에 넣어요. source는 램프가 연결돼 있으면 `sensor`, 아니면 `slider`, 자동 테스트 중이면 `test`예요.
- **자동 테스트:** 아두이노 없이 실제 온도를 24°C에서 30°C까지 60초 동안 올리고 60초 동안 내리기를 반복해요.
- **받기 모드:** Web Serial이 없는 브라우저(휴대폰)는 자동으로 받기 모드예요. 노트북에서는 `garden.html?mode=receive` 로 열어요.
  - 처음 열면 가장 최근 값 1개를 불러오고, 그 뒤로는 Realtime으로 새 값을 받아요.
  - 받은 값이 10초 넘게 안 들어오면 성장을 멈춰요.
  - 화분은 기기마다 따로 골라서 키워요.
- **컬렉션:** `collection` 테이블에 저장해요. 연결이 안 되면 이 기기에 임시 저장했다가, 다음에 컬렉션을 열 때 자동으로 올려요.
- 화면 아래 QR은 배포 주소로 가요. 주소는 `CONFIG.qrUrl` 에서 바꿔요.

Supabase anon 역할에는 두 테이블의 select, insert 권한이 있어야 해요.

```sql
grant select, insert on public.readings   to anon;
grant select, insert on public.collection to anon;
grant usage, select on all sequences in schema public to anon;
```

## 설정값 (`garden.js` 맨 위 `CONFIG`)

| 항목 | 기본값 |
| --- | --- |
| 화면 온도 | 27 + (실제 온도 - 24) × 5/6, 27~32°C로 자름 |
| 습도 지수 | 실제 30~70%를 0~100으로 |
| 데모 속도 | 점수 1일 때 열대 150초, 열매 210초, 분재 270초 |
| 데모 속도 끔 | 20배 느리게 |
| 게이지 | 점수 0.35 이상이면 참, 0.15~0.35 멈춤, 0.15 미만 조금 줄어듦 |
| 시듦 | 점수 0.35 미만 |

품종은 3단계로 넘어갈 때 1~2단계 기록으로 정합니다.

| 카테고리 | 좋아하는 환경 | 품종 |
| --- | --- | --- |
| 열대 | 화면 30~32°C, 습할수록 좋음 | 평균 습도 지수 65 이상이면 몬스테라, 아니면 알로카시아 |
| 분재 | 화면 27~29°C, 습도 지수 40~60 | 평균 화면 온도 28°C 이하면 단풍, 아니면 소나무 |
| 열매 | 화면 29~31°C를 오래 유지 | 범위에 연속으로 머문 가장 긴 시간이 60초 이상이면 토마토, 아니면 딸기 |

## 그림

`images/plants/` 에 아래 이름으로 넣으면 바로 그 그림이 나옵니다. 파일이 없으면 임시 그림이 나와요.

```
sprout.png

tropical_young.png
bonsai_young.png
fruit_young.png

monstera_grow.png     monstera_done.png
alocasia_grow.png     alocasia_done.png
maple_grow.png        maple_done.png
pine_grow.png         pine_done.png
tomato_grow.png       tomato_done.png
strawberry_grow.png   strawberry_done.png
```

### 크기 규칙

- PNG, 투명 배경
- 800 × 800 px 정사각형 (화면에서 최대 400px 안팎으로 보여서 2배로 그려요)
- 모든 그림에서 화분을 같은 자리, 같은 크기로 그려 주세요. 단계가 바뀔 때 겹쳐서 자라나므로 화분이 움직이면 어색해요.
  - 화분 가로 가운데, 너비 약 290px (x 256~544)
  - 화분 윗면 y 600, 바닥 y 760 (아래 여백 40px)
- 식물은 화분 위 y 64~600 안에 그려 주세요.
- 자라는 효과와 시드는 기울기는 화분 바닥 가운데(가로 50%, 세로 95%)를 기준으로 움직여요.
- 크고 진하게, 작고 흐리게는 코드가 바꿉니다. 그림은 가장 건강한 모습으로 그려 주세요.

### 열매

- `tomato_*`, `strawberry_*` 그림에는 열매를 그리지 마세요. 점수에 따라 1~6개를 코드가 얹습니다.
- 열매 그림을 따로 쓰려면 `tomato_fruit.png`, `strawberry_fruit.png` 를 128 × 128 px 투명 PNG로 넣으세요. 없으면 동그라미가 나와요.
- 열매 자리는 `CONFIG.fruitSlots` 에서 가로 %, 세로 %로 바꿉니다.

## 컬렉션 저장

`garden-store.js` 의 `saveToCollection(entry)` 와 `loadCollection()` 두 함수가 저장과 불러오기를 맡아요.

| 열 | 값 |
| --- | --- |
| species | 품종 키 (monstera, alocasia, maple, pine, tomato, strawberry) |
| category | 카테고리 키 (tropical, bonsai, fruit) |
| grow_seconds | 키운 시간(초) |
| avg_temp, avg_hum | 평균 실제 온도(°C), 평균 실제 습도(%) |
| score | 평균 점수 0~1. 컬렉션에서 크기와 진하기로 보여요 |
| fruit_count | 열매 개수 |
