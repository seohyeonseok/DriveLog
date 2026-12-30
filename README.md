# DriveLog

자동차 주행을 기록하고, 기록을 사진에 얹어 SNS용 이미지로 만드는 iOS / Android 앱.

- **주행 기록**: 경로, 거리, 주행·정차 시간, 평균·최고 속도. 화면을 꺼도 계속 기록한다.
- **시각화**: 속도별 색으로 그린 경로, 시간별 속도 그래프, 이번 달 합계
- **공유 카드**: 촬영하거나 고른 사진에 지표와 경로를 합성 (비율 3종, 레이아웃 3종, 지표 선택)

데이터는 모두 기기 안(SQLite)에만 저장하며 서버는 없다.

## 실행

백그라운드 위치 수집 때문에 Expo Go가 아닌 개발 빌드가 필요하다.

```sh
npm install
npm run ios -- --device      # macOS + Xcode
npm run android -- --device  # Android Studio (SDK)
```

로컬 빌드 환경이 없으면 Expo 계정으로 클라우드 빌드할 수 있다: `npx eas-cli@latest build --profile development`

## 검사

```sh
npm run typecheck && npm run lint && npm test
```

## 구조

| 위치 | 역할 |
| --- | --- |
| `index.ts` | 진입점. 위치 태스크를 라우트보다 먼저 등록 |
| `src/lib/tracking.ts` | 기록 시작·재개·종료, 백그라운드 위치 태스크 |
| `src/lib/metrics.ts` | GPS 필터링과 지표 집계 (순수 함수, 테스트 대상) |
| `src/lib/route.ts` | 경로 투영과 속도 구간 (순수 함수, 테스트 대상) |
| `src/lib/db.ts` | SQLite 스키마, 마이그레이션, 조회 |
| `src/components/ShareCard.tsx` | 공유 카드. 미리보기를 그대로 1080px 폭 이미지로 캡처 |
| `src/app/` | 화면 (Expo Router): 목록, 기록, 상세, 공유 |

위치 태스크는 DB에 쓰기만 하고 화면은 DB를 읽기만 한다. 그래서 앱이 강제 종료돼도 그때까지의 기록이 남고, 다시 열면 이어서 기록할 수 있다.

## 출시 전에 정할 것

- 앱 ID `com.drivelog.app`은 임시값이다. 스토어에 한 번 올리면 바꿀 수 없다.
- `assets/`의 아이콘은 Expo 기본 이미지다.
- 경로는 배경 지도 없이 선으로만 그린다.
