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

- 아두이노는 9600bps로 2초마다 한 줄씩 보냅니다: `{"t":27.4,"h":48.0,"sun":0}`. `sun`은 햇빛 중이면 1이에요.
- 노트북에서 `S` 한 글자를 보내면 램프가 3초 동안 가장 밝게 켜졌다가 돌아가요.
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
- **햇빛 주기:** 온실 화면의 [ 햇빛 주기 ] 버튼. 누르면 5초 동안 쉬어요.
  - 노트북(보내기)에서 누르면 램프에 바로 `S`를 보내요.
  - 휴대폰(받기)에서 누르면 `commands`에 `cmd='sun'`을 넣어요. 램프가 연결된 노트북이 Realtime으로 받아 `done_at`을 채우고 `S`를 보내요. 5초 안에 `done_at`이 안 채워지면 "램프 연결 안 됨"이 떠요.
  - 햇빛을 받는 동안(아두이노 `sun=1`, 또는 보낸 뒤 3초) 화면 위쪽에 빛이 비치고 게이지가 1.5배 빨리 차요 (`CONFIG.sun.growBoost`).
  - **가상 램프 (테스트용):** 주소 뒤에 `?test=1`을 붙여 열 때만 보여요 (`garden.html?test=1`). 아두이노가 없을 때 램프 카드 아래 "가상 램프"를 켜면, `S` 대신 옆의 작은 원이 3초 동안 가장 밝아지고 `done_at`도 채워요. 기본은 꺼짐이고, 진짜 램프를 연결하면 저절로 꺼져요.
- 화면 아래 QR은 배포 주소로 가요. 주소는 `CONFIG.qrUrl` 에서 바꿔요.

Supabase anon 역할에는 두 테이블의 select, insert 권한이 있어야 해요.

```sql
grant select, insert on public.readings   to anon;
grant select, insert on public.collection to anon;
grant update (pos_x, pos_y, pos_scale) on public.collection to anon; -- 온실 보기 배치
grant select, insert, update on public.commands to anon; -- 햇빛 주기
grant usage, select on all sequences in schema public to anon;
```

## 설정값 (`garden.js` 맨 위 `CONFIG`)

| 항목 | 기본값 |
| --- | --- |
| 화면 온도 | 27 + (실제 온도 - 24) × 5/6, 27~32°C로 자름 |
| 습도 지수 | 실제 30~70%를 0~100으로 |
| 데모 속도 (`speed.fullSeconds`) | 점수 1일 때 열대 38초, 열매 40초(온도 유지 규칙 때문에 실제 약 50초), 분재 54초. 2초 단위로 끊어 재서 실제로는 열대 40초, 분재 56초. 레몬은 갈린 뒤 단계당 8초 (`speed.stageSeconds`) |
| 데모 속도 끔 | 20배 느리게 |
| 게이지 | 점수 0.35 이상이면 참, 0.15~0.35 멈춤, 0.15 미만이면 2초에 0.005씩 줄어듦 (`speed.shrinkPerTick`) |
| 시듦 | 점수 0.35 미만 |
| 햇빛 주기 (`sun`) | 램프 3초, 버튼 쉼 5초, 받기 화면 확인 5초, 햇빛 중 게이지 1.5배 |

품종은 새싹에서 자람으로 넘어갈 때 새싹 단계 동안의 기록으로 정합니다.

| 카테고리 | 좋아하는 환경 | 품종 |
| --- | --- | --- |
| 열대 | 화면 30~32°C, 습할수록 좋음 | 평균 습도 지수 65 이상이면 몬스테라, 아니면 알로카시아 |
| 분재 | 화면 27~29°C, 습도 지수 40~60 | 평균 화면 온도 28°C 이하면 매화, 아니면 소나무 |
| 열매 | 새싹 때 화면 27~31°C, 오래 유지할수록 좋음 | 새싹 단계 평균 화면 온도가 29.5°C 이상이면 레몬, 아니면 딸기 |

단계는 새싹, 자람, 완성 3단계예요. 한 단계는 데모 속도의 절반이에요.

열매는 품종이 갈린 뒤 좋아하는 온도가 바뀌어요. 레몬은 화면 29.5~32°C, 딸기는 27~29.5°C예요. 범위는 `CONFIG.varieties` 의 `temp` 에서 바꿔요.

레몬만 새싹, 성장, 꽃, 열매, 완성 5단계예요. 단계가 많아서 성장부터는 한 단계를 50초로 짧게 둡니다 (열매 카테고리 기본은 115초).

## 그림

`images/plants/` 에 아래 이름으로 넣으면 바로 그 그림이 나옵니다. 파일이 없으면 임시 그림이 나와요.

| 단계 | 열대 | 분재 | 열매 |
| --- | --- | --- | --- |
| 1 새싹 | `sprout_3.png` | `sprout_1.png` | `sprout_2.png` |
| 2 자람, 3 완성 | `monstera_grow.png`, `monstera_done.png` | `plum_grow.png`, `plum_done.png` | 레몬: 아래 표 |
| 2 자람, 3 완성 | `alocasia_grow.png`, `alocasia_done.png` | `pine_grow.png`, `pine_done.png` | `strawberry_grow.png`, `strawberry_done.png` |

새싹 번호와 카테고리 짝은 `garden.js`의 `CONFIG.images.sprout` 에서 바꿔요.

### 레몬

| 단계 | 파일 | 지금 그리는 방법 |
| --- | --- | --- |
| 2 성장 | `lemon_grow.png` | 그대로 |
| 3 꽃 | `lemon_flower.png` (128px 조각) | `lemon_grow` 위에 꽃 6송이 |
| 4 열매 | `lemon_fruit.png` (128px 조각) | `lemon_done` 위에 레몬 3개 |
| 5 완성 | `lemon_done.png` + `lemon_fruit.png` | `lemon_done` 위에 레몬 5개 |

- 단계 그림이 400px보다 작으면 조각 그림으로 보고 나무 그림 위에 얹어요. 자리와 크기는 `CONFIG.varieties.lemon.stages` 의 `slots`, `size` 에서 바꿔요.
- `lemon_flower.png`, `lemon_fruit.png` 를 800 × 800 단계 그림으로 다시 그려 넣으면 그 그림이 그대로 나와요. 그때 `lemon_done.png` 에 레몬을 그려 넣으면 완성 단계에도 조각을 얹지 않아요 (`lemon_fruit.png` 가 800px이면 얹지 않음).
- 레몬 개수는 단계로만 정해지고, 점수는 크기와 진하기에만 반영돼요.

### 크기 규칙

- PNG, 투명 배경
- 800 × 800 px 정사각형 (화면에서 최대 400px 안팎으로 보여서 2배로 그려요)
- 모든 그림에 화분을 같이 그려요. 같은 카테고리 안에서는 화분 자리와 크기가 같아야 해요. 단계가 바뀔 때 겹쳐서 자라나므로 화분이 움직이면 어색해요.
  - 화분 가로 가운데, 바닥 y 760 안팎 (아래 여백 40px)
  - 지금 그림의 화분: 열대 x 280~514, 분재 x 223~572, 열매 x 309~489
- 식물은 화분 위 y 64~600 안에 그려 주세요.
- 자라는 효과와 시드는 기울기는 화분 바닥 가운데(가로 50%, 세로 95%)를 기준으로 움직여요.
- 크고 진하게, 작고 흐리게는 코드가 바꿉니다. 그림은 가장 건강한 모습으로 그려 주세요.
- 조각 그림(레몬 꽃, 레몬 열매, 딸기 열매)은 128 × 128 px 투명 PNG예요.

### 딸기 열매

- `strawberry_*` 그림에는 열매를 그리지 마세요. 점수에 따라 1~6개를 코드가 얹습니다.
- 열매 그림을 따로 쓰려면 `strawberry_fruit.png` 를 128 × 128 px로 넣으세요. 없으면 동그라미가 나와요.
- 열매 자리는 `CONFIG.fruitSlots` 에서 가로 %, 세로 %로 바꿉니다.

### 아직 없는 그림

`strawberry_grow.png`, `strawberry_done.png`

## 컬렉션 저장

`garden-store.js` 의 `saveToCollection(entry)` 와 `loadCollection()` 두 함수가 저장과 불러오기를 맡아요.

| 열 | 값 |
| --- | --- |
| species | 품종 키 (monstera, alocasia, plum, pine, lemon, strawberry). 예전 기록의 maple, tomato는 이름만 보여요 |
| category | 카테고리 키 (tropical, bonsai, fruit) |
| grow_seconds | 키운 시간(초) |
| avg_temp, avg_hum | 평균 실제 온도(°C), 평균 실제 습도(%) |
| score | 평균 점수 0~1. 컬렉션에서 크기와 진하기로 보여요 |
| fruit_count | 열매 개수 |
| pos_x, pos_y, pos_scale | 배치 보기의 자리와 크기 |

컬렉션은 위의 [ 카드 ] [ 배치 ] 로 보기를 바꿔요. 지금 없는 옛 품종(토마토 등) 기록은 지우지 않고 화면에서만 빼요.

- **배치 보기:** 하얀 공간에 모은 화분(완성 그림)을 직접 놓아요. 처음 보는 화분은 빈자리에 흩어 놓아요.
  - 끌면 옮겨지고, 길게 누른 채 움직이면 크기가 바뀌어요 (오른쪽 위로 키우고, 왼쪽 아래로 줄여요). 짧게 누르면 도감이 열려요.
  - 아래쪽에 있는 화분이 앞에 보여요. 그림의 투명한 곳은 누를 수 없어서 뒤에 있는 화분도 잡을 수 있어요.
  - 키보드: 방향키로 옮기고 (Shift는 5배), `+` `-` 로 크기를 바꿔요.
  - 배치는 `collection` 의 `pos_x`, `pos_y` (화분 바닥 가운데, 공간 너비와 높이에 대한 0~1 비율), `pos_scale` 에 저장해요. 공간은 8:5 비율이라 화면이 달라도 같은 배치가 나와요. 좁은 화면에서는 옆으로 스크롤해요.
  - 저장이 안 되면 이 기기에 두었다가 다음에 컬렉션을 열 때 다시 올려요.

카드나 화분을 누르면 식물도감 패널이 열려요. 도감 글은 `garden.js`의 `GUIDE`에서 고쳐요. 섹션 순서는 `GUIDE_SECTIONS`예요.
