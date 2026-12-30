import * as Location from 'expo-location';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { type LatLng } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { colors } from '@/theme';

import { CityBackdrop } from './CityBackdrop';
import { canShowMap } from './RouteMap';

type Props = {
  width: number;
  height: number;
  /** 현재 위치를 모를 때 대신 보여줄 곳 (마지막 주행의 도착점) */
  fallback: LatLng | null;
  /** 아래쪽 버튼 높이. 지도 저작권 표시가 버튼에 가리지 않게 비워 둔다. */
  bottomInset: number;
};

async function locate(onGranted: () => void, onFound: (c: LatLng) => void) {
  // 처음 한 번만 묻는다. 거절한 사람에게 홈에 올 때마다 다시 묻지 않는다.
  let permission = await Location.getForegroundPermissionsAsync();
  if (permission.status === Location.PermissionStatus.UNDETERMINED) {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  if (!permission.granted) return;
  onGranted();
  const last = await Location.getLastKnownPositionAsync();
  if (last) onFound(last.coords);
  // Android의 Balanced는 와이파이·기지국만 써서 실패할 수 있다. 그때만 GPS를 켠다.
  const now = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(
    () => Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
  );
  onFound(now.coords);
}

/** 홈 화면 배경의 3D 지도. 지도 키나 보여줄 위치가 없으면 그림으로 그린 도시로 대체한다. */
export function HomeMap({ width, height, fallback, bottomInset }: Props) {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const [here, setHere] = useState<LatLng | null>(null);
  const [granted, setGranted] = useState(false);

  useEffect(() => {
    if (!canShowMap || !focused) return;
    let cancelled = false;
    locate(
      () => {
        if (!cancelled) setGranted(true);
      },
      (c) => {
        if (!cancelled) setHere({ latitude: c.latitude, longitude: c.longitude });
      }
      // 위치 서비스가 꺼져 있거나 실내라 못 찾은 경우. 배경일 뿐이므로 알리지 않는다.
    ).catch((e) => console.log('홈 지도 위치 확인 실패', e));
    return () => {
      cancelled = true;
    };
  }, [focused]);

  // Apple 지도는 아래 안전 영역을 스스로 더하고, Google 지도는 더하지 않는다
  const mapBottom = Platform.OS === 'ios' ? bottomInset - insets.bottom : bottomInset;
  const center = here ?? fallback;
  if (!canShowMap || !center) return <CityBackdrop width={width} height={height} />;

  return (
    <View
      style={{ width, height }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <MapView
        style={StyleSheet.absoluteFill}
        // altitude는 Apple 지도, zoom은 Google 지도에서 쓴다
        camera={{ center, pitch: 60, heading: 20, altitude: 900, zoom: 17.5 }}
        mapPadding={{ top: 0, left: 8, right: 8, bottom: mapBottom }}
        userInterfaceStyle="dark"
        showsBuildings
        // 기록 중에는 이 화면이 뒤에 남아 있으므로 위치 표시를 꺼 배터리를 아낀다
        showsUserLocation={focused && granted}
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
      />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="mapFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.bg} stopOpacity={1} />
            <Stop offset="0.35" stopColor="#2B1A2C" stopOpacity={0.5} />
            <Stop offset="0.7" stopColor="#3A2226" stopOpacity={0.42} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={0.7} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#mapFade)" />
      </Svg>
    </View>
  );
}
