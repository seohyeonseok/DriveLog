# DriveLog

자동차 주행을 기록하고, 기록을 사진에 얹어 SNS용 이미지로 만드는 iOS / Android 앱.

- **주행 기록**: 경로, 거리, 주행·정차 시간, 평균·최고 속도. 화면을 끄거나 내비게이션 같은 다른 앱을 써도 계속 기록한다.
- **드라이빙 지표**: 0–100km/h(0–60mph), 최대 가속·감속·코너링 g, 코너 수, 가장 빠른 1km(1마일), 최장 논스톱, 정차 횟수, 오른 높이, 고도 차
- **시각화**: 지도 위에 속도별 색으로 그린 경로 (iOS는 Apple 지도, Android는 Google 지도), 시간별 속도 그래프, 이번 달 합계
- **공유 카드**: 촬영하거나 고른 사진에 지표와 경로를 합성 (비율 3종, 감성 프리셋과 자유 배치 포함 레이아웃, 지표 선택). 배경을 투명으로 바꾸면 사진 위에 올리는 스티커(투명 PNG)가 되고, 인스타그램 스토리로 바로 보낼 수 있다. 경로는 기본으로 선만 그리고, 옵션으로 경로 뒤에 옅은 지도를 깔 수 있다(기본 꺼짐)

한국어와 영어를 지원하며, 단위(km/마일)와 날짜·시간 표기는 기기의 지역 설정을 따른다.

데이터는 모두 기기 안(SQLite)에만 저장하며 서버는 없다.

## 실행

맥에서 직접 빌드한다. 지도와 백그라운드 위치 수집 때문에 Expo Go에서는 실행할 수 없다.

준비물: Node 22 이상, Xcode와 CocoaPods(iOS), Android Studio와 JDK 17(Android)

```sh
npm install
npm run ios -- --device
npm run android -- --device
```

iPhone에 처음 설치할 때는 `ios/`의 `.xcworkspace`를 Xcode로 열어 Signing & Capabilities에서 자신의 팀을 고른다.

`ios/`와 `android/`는 첫 실행 때 `app.json`과 `app.config.js`로부터 생성된다. 이미 생성된 뒤에 앱 ID, 권한 문구, 지도 키, 지원 언어 같은 네이티브 설정을 바꿨다면 다시 만들어야 반영된다.

```sh
npx expo prebuild --clean
```

## Android Google 지도 키

키가 없어도 앱은 동작한다. 이때 Android 상세 화면에는 지도 대신 경로 선만, 홈 화면에는 실제 지도 대신 그림으로 그린 3D 도시가 나온다. iOS는 Apple 지도라 키가 필요 없다.

1. [Google Cloud Console](https://console.cloud.google.com/apis)에서 프로젝트를 만들고 결제 계정을 연결한다. 요금은 [Google Maps Platform 가격표](https://mapsplatform.google.com/pricing/)에서 확인한다.
2. API 라이브러리에서 **Maps SDK for Android**를 사용 설정한다.
3. 앱 서명의 SHA-1 지문을 확인한다. 개발용은 `npx expo prebuild --platform android`로 `android/`를 만든 뒤 아래 명령으로 볼 수 있다.

   ```sh
   keytool -list -v -keystore android/app/debug.keystore -alias androiddebugkey -storepass android
   ```

4. [사용자 인증 정보](https://console.cloud.google.com/apis/credentials)에서 **API 키**를 만들고 제한을 건다.
   - 애플리케이션 제한: **Android 앱** → 패키지 이름 `com.seohyeonseok.drivelog`와 3번의 SHA-1
   - API 제한: **Maps SDK for Android**만
5. `.env.example`을 `.env.local`로 복사하고 키를 넣는다. `.env.local`은 커밋되지 않는다.
6. `npx expo prebuild --platform android --clean` 후 `npm run android`로 다시 빌드한다.

Play 스토어에 올린 뒤에는 Google이 앱에 다시 서명하므로, Play Console의 앱 무결성 메뉴에 있는 **앱 서명 키**의 SHA-1도 4번 제한에 추가해야 한다. 빠뜨리면 스토어에서 받은 앱에서만 지도가 비어 보인다.

개발용 debug 키는 React Native 프로젝트가 공통으로 쓰는 공개된 키다. 출시용 API 키는 앱 서명 키의 SHA-1만 허용해 따로 만드는 편이 안전하다.

## 리캡 영상

고른 기간이나 기록의 주행을 15초(기록 1~2회면 13초) 세로 영상으로 만든다. 카메라가 그리는 중인 경로를 따라가며 확대·축소하고, 출발·도착 부근은 투명하게 흐린다. 영상은 기기 안에서 만들고, 앨범에 저장하지 않으면 캐시에서 지운다.

지도 배경은 [OpenFreeMap](https://openfreemap.org/)의 벡터 타일(OpenStreetMap 데이터)을 받아 직접 그린다. 키가 필요 없고 영상에 써도 되지만 출처 표시를 지우면 안 된다. Google·Apple 지도는 영상으로 내보낼 수 없어 쓰지 않는다. 지도를 끄면 타일을 받지 않고 격자 배경으로 만든다. 지도를 받지 못해도 격자로 만들고 화면에 알린다.

홈 카드, 기록 목록의 `선택`, 기록 상세에서 들어간다. 어디서 들어와도 같은 화면에서 이번 달·지난달·직접 고른 기간·직접 고른 기록 중 무엇으로 만들지 먼저 정하고(`recap?period=lastMonth`, `recap?drives=1,2`), 그다음 꾸민다. 기록을 직접 고르면 고르지 않은 기록도 먼저 달렸다면 처음 간 길에서 뺀다.

스타일(담백·기본 감성·화려), 색상, 이펙트, 문구를 꾸밀 수 있다. 미리보기는 영상을 만들지 않고 화면에 바로 그리며, 저장할 영상과 같은 그리기 코드(`recapScene.ts`)를 쓴다. 영상은 저장하거나 공유할 때 만든다. 꾸민 값은 다음 리캡에도 이어지고, 제목·코멘트·무엇으로 만들지(기간·고른 기록)는 이어지지 않는다.

만드는 데 걸린 시간과 파일 크기, 미리보기 속도를 화면에서 보려면 `EXPO_PUBLIC_RECAP_TIMING=1`을 주고 빌드한다.

## 인스타그램 스토리 공유

스토리로 바로 보내려면 Meta 앱 ID(숫자)가 필요하다. [Meta 개발자 사이트](https://developers.facebook.com/apps/creation/)에서 앱을 만들고 `.env.local`의 `META_APP_ID`에 넣은 뒤 `npx expo prebuild --clean`부터 다시 빌드한다. 앱 시크릿은 쓰지 않으므로 어디에도 넣지 않는다.

앱 ID가 없거나 인스타그램이 없으면 일반 공유 메뉴가 열린다. 시뮬레이터에는 인스타그램이 없어 스토리 화면은 실제 휴대폰에서만 확인할 수 있다.

## 언어 추가

예를 들어 일본어(`ja`)를 추가하려면:

1. `src/locales/en.json`을 `ja.json`으로 복사해 번역한다. `%{max}` 같은 치환자는 그대로 둔다.
2. `src/locales/native/en.json`을 `ja.json`으로 복사해 번역한다. (iOS 권한 요청 문구)
3. `src/locales/index.ts`에 `ja`를 등록한다.
4. `npm test`로 빠진 문구가 없는지 확인하고 `npx expo prebuild --clean` 후 다시 빌드한다.

지역별 번역은 `pt-BR`, `zh-Hant`처럼 이름 붙인다. 지원하지 않는 언어의 기기에는 영어로 표시한다.

언어는 기기의 언어 설정을 따른다. iOS는 설정 > 앱 > DriveLog, Android 13 이상은 앱 정보의 언어에서 앱만 따로 바꿀 수도 있다.

- 화면의 글자는 React Native의 `Text` 대신 `src/components/Text.tsx`를 쓴다. 태국어처럼 위아래로 부호가 붙는 글자가 잘리지 않게 줄 높이를 맞춘다. 그런 언어를 추가하면 `src/lib/locale.ts`의 `TALL`에, 아랍어처럼 이어 쓰는 언어는 `JOINED`에 넣는다.
- 리캡 영상은 Pretendard에 없는 글자를 기기 글꼴로 그린다.
- App Store 소개 글은 `store/app-store/listing.json`에 언어별로 있다.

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
| `src/lib/insights.ts` | GPS 좌표로 드라이빙 지표 계산 (순수 함수, 테스트 대상) |
| `src/lib/driveMetrics.ts` | 상세 화면과 공유 카드에 나오는 지표의 이름과 표기 |
| `src/lib/route.ts` | 경로 투영과 속도 구간 (순수 함수, 테스트 대상) |
| `src/lib/db.ts` | SQLite 스키마, 마이그레이션, 조회 |
| `src/lib/i18n.ts` | 번역(`t`)과 지역별 표기(`fmt`) |
| `src/locales/` | 언어별 문구. `native/`는 권한 요청 문구 |
| `src/components/LiveMap.tsx` | 기록 화면 지도. 진행 방향을 위로 두고 현재 위치를 따라간다 |
| `src/components/RouteMap.tsx` | 상세 화면 지도. 지도를 못 쓰면 경로 선으로 대체 |
| `src/components/HomeMap.tsx` | 홈 배경의 3D 지도. 현재 위치를, 모르면 마지막 도착점을 보여준다 |
| `src/components/CityBackdrop.tsx` | 홈 지도를 못 쓸 때(지도 키나 보여줄 위치가 없을 때) 대신 나오는 그림 도시. 도형 계산은 `src/lib/city.ts` |
| `src/components/ShareCard.tsx` | 공유 카드. 미리보기를 그대로 1080px 폭 이미지로 캡처 |
| `src/lib/recap.ts` | 리캡 영상의 시간 배분, 처음 간 길, 흐림 계산 |
| `src/lib/recapCamera.ts` | 리캡 영상의 장면 나누기와 카메라 움직임 |
| `src/lib/recapMap.ts`, `recapTiles.ts` | 리캡 지도의 타일 고르기·읽기, 내려받기 |
| `src/lib/recapStyle.ts` | 리캡 꾸미기의 선택지, 프리셋, 색 |
| `src/lib/recapScene.ts` | 리캡의 한 장면 그리기 (미리보기와 영상이 함께 사용) |
| `src/lib/recapVideo.ts` | 리캡 영상을 mp4로 저장 |
| `src/lib/instagramStory.ts` | 카드나 투명 스티커를 인스타그램 스토리로 보내기 |
| `src/app/` | 화면 (Expo Router): 목록, 기록, 상세, 공유 |

위치 태스크는 DB에 쓰기만 하고 화면은 DB를 읽기만 한다. 그래서 앱이 강제 종료돼도 그때까지의 기록이 남고, 다시 열면 이어서 기록할 수 있다.

## 드라이빙 지표의 한계

가속도계 없이 약 1초 간격의 GPS 속도·위치·고도로 계산한다. 폰을 어떻게 놓아도 값이 같고 지난 기록에도 계산되지만, 참고용이다.

| 지표 | 계산 | 한계 |
| --- | --- | --- |
| 0–100km/h | 정지(1m/s 미만)에서 목표 속도까지. 30초를 넘으면 기록으로 보지 않음 | 약 ±0.5–1초 |
| 최대 가속·감속 | 앞뒤 1초의 속도 변화 | 1–2초보다 짧은 급가속·급제동은 작게 나온다 |
| 최대 코너링 | 앞뒤 2초의 방향 변화 × 속도 | 짧은 코너는 작게, GPS가 많이 흔들리는 도심에서는 직선에서도 0.1–0.2g가 나올 수 있다 |
| 코너 수 | 한 방향으로 45도 이상 이어서 꺾인 곳 | 교차로 회전도 센다 |
| 오른 높이·고도 차 | 평균 낸 고도. 10m 이상 올라야 더함 | 평지를 오래 달려도 수십 m가 나올 수 있다. 터널에서는 잴 수 없다 |

절대 고도는 iOS(해수면 기준)와 Android(타원체 기준)의 기준이 달라 넣지 않았다.

## 출시 전에 할 것

- Android 출시용 서명 키를 만들어야 한다. 생성된 프로젝트의 release 빌드는 debug 키로 서명된다.
- 앱 ID `com.seohyeonseok.drivelog`는 스토어에 한 번 올리면 바꿀 수 없다.
