# DriveLog

Expo SDK 58 (React Native) 앱. 구조와 실행 방법은 README.md 참고.

- 완료 전에 `npm run typecheck && npm run lint && npm test`를 통과시킨다.
- Expo API는 버전마다 바뀐다. 기억에 의존하지 말고 `https://docs.expo.dev/versions/v58.0.0/`를 확인한다.
- 패키지는 `npx expo install <이름>`으로 설치한다. `react-dom`은 `react`와 같은 버전으로 고정해야 `npm install`이 충돌하지 않는다.
- `ios/`, `android/`는 생성물이다. 네이티브 설정은 `app.json`(고정값)과 `app.config.js`(환경 변수·파일에 따라 달라지는 값)에서 바꾼다. 빌드는 맥에서 직접 하고 EAS는 쓰지 않는다.
- `src/lib/metrics.ts`, `route.ts`, `format.ts`, `locale.ts`는 `node --test`로 직접 실행하므로 React Native 모듈을 import하지 않는다.
- 위치 권한은 "앱 사용 중"만 쓴다. "항상 허용"(백그라운드 위치) 권한을 추가하면 스토어 심사 요건이 늘어난다.
- UI 문구는 코드에 직접 쓰지 않는다. `src/locales/`의 모든 언어 파일에 추가하고 `useI18n()`의 `t`로 쓴다. 숫자·단위·날짜는 `fmt`를 쓴다.
- Google 지도 키는 `.env.local`에만 둔다. 공개 저장소이므로 커밋하지 않는다.
- 공유 카드 경로는 기본으로 경로 선만 그린다. 사용자가 경로 표시 옵션에서 켤 때만 경로 뒤에 옅은 지도를 깔 수 있다(위치 노출 주의 힌트를 보여주고, 기본 꺼짐 유지). 지도의 저작권 표시는 읽히게 두고 다른 요소로 덮지 않는다.
