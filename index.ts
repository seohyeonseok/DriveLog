// 위치 태스크는 라우트보다 먼저, 최상위에서 정의되어야 한다.
// (OS가 화면 없이 백그라운드로 앱을 깨우는 경우에도 등록되어 있어야 함)
import './src/lib/tracking';
import 'expo-router/entry';
