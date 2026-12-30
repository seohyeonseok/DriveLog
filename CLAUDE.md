# DriveLog

Expo SDK 58 (React Native) 앱. 구조와 실행 방법은 README.md 참고.

- 완료 전에 `npm run typecheck && npm run lint && npm test`를 통과시킨다.
- Expo API는 버전마다 바뀐다. 기억에 의존하지 말고 `https://docs.expo.dev/versions/v58.0.0/`를 확인한다.
- 패키지는 `npx expo install <이름>`으로 설치한다. `react-dom`은 `react`와 같은 버전으로 고정해야 `npm install`이 충돌하지 않는다.
- `ios/`, `android/`는 생성물이다. 네이티브 설정은 `app.json`에서 바꾼다.
- `src/lib/metrics.ts`, `route.ts`, `format.ts`는 `node --test`로 직접 실행하므로 React Native 모듈을 import하지 않는다.
- 위치 권한은 "앱 사용 중"만 쓴다. "항상 허용"(백그라운드 위치) 권한을 추가하면 스토어 심사 요건이 늘어난다.
- UI 문구는 한국어.
