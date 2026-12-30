import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';

import { addPoints, createDrive, finishDrive, getActiveDrive } from './db';
import { getI18n } from './i18n';

const TASK = 'drivelog-location';

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error) {
    console.warn('위치 수집 오류', error.message);
    return;
  }
  const drive = getActiveDrive();
  if (!drive) return;
  addPoints(
    drive.id,
    data.locations
      // OS가 시작 직후 캐시된 이전 위치를 줄 수 있다
      .filter((l) => l.timestamp >= drive.startedAt)
      .map((l) => ({
        t: Math.round(l.timestamp),
        lat: l.coords.latitude,
        lon: l.coords.longitude,
        speed: l.coords.speed,
        accuracy: l.coords.accuracy,
        altitude: l.coords.altitude,
      }))
  );
});

export type StartResult = 'ok' | 'denied' | 'imprecise' | 'services-off';

/** 새 주행을 시작하거나, 종료되지 않은 주행이 있으면 이어서 기록한다. */
export async function startOrResumeDrive(): Promise<StartResult> {
  // "앱 사용 중" 권한이면 충분하다. 앱이 켜진 상태에서 시작하면 iOS는 백그라운드 모드로,
  // Android는 포그라운드 서비스로 화면이 꺼져도 계속 수집한다.
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return 'denied';
  if (permission.android?.accuracy === 'coarse' || permission.ios?.accuracy === 'reduced') {
    return 'imprecise';
  }
  if (!(await Location.hasServicesEnabledAsync())) return 'services-off';

  // Android 13부터는 허용해야 기록 중 알림이 보인다. 거부해도 기록은 계속되므로 결과는 보지 않는다.
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
  }

  const { t } = getI18n();
  // 이미 등록돼 있어도 다시 호출한다. 앱이 강제 종료된 뒤에는 등록만 남고
  // 실제 수집은 멈춰 있을 수 있으며, 재호출하면 옵션만 갱신된다.
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 1000,
    distanceInterval: 0,
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: t('record.notificationTitle'),
      notificationBody: t('record.notificationBody'),
      notificationColor: '#FF7A1A',
    },
  });
  if (!getActiveDrive()) createDrive(Date.now());
  return 'ok';
}

/** 기록을 끝낸다. 저장된 주행 id를, 너무 짧아 버렸으면 null을 돌려준다. */
export async function stopDrive(): Promise<number | null> {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) {
    await Location.stopLocationUpdatesAsync(TASK);
  }
  const drive = getActiveDrive();
  if (!drive) return null;
  return finishDrive(drive.id, Date.now()) ? drive.id : null;
}
