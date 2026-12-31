import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet } from 'react-native';
import MapView, { Polyline, type Camera, type LatLng } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { travelHeading } from '@/lib/metrics';
import type { RoutePoint } from '@/lib/route';


type Props = {
  trail: RoutePoint[];
  /** 위에 겹쳐 그린 속도 표시 높이. 현재 위치가 그 아래 가운데에 오게 한다. */
  topInset: number;
  /** 아래쪽 카드가 가리는 높이 (안전 영역 포함) */
  bottomInset: number;
  routeColor: string;
  routeGlow: string;
};

// 좌표는 1초마다 온다. 같은 시간 동안 옮겨 끊김 없이 따라가게 한다.
const FOLLOW_MS = 1000;

/** 기록 중인 지도. 진행 방향을 위로 두고 현재 위치를 따라가며 지나온 길을 그린다. */
export function LiveMap({ trail, topInset, bottomInset, routeColor, routeGlow }: Props) {
  const map = useRef<MapView>(null);
  const insets = useSafeAreaInsets();
  const heading = useRef(0);
  const last = trail.at(-1);
  // GPS가 잡히기 전 몇 초 동안 빈 화면 대신 보여줄 곳
  const [before, setBefore] = useState<LatLng | null>(null);

  useEffect(() => {
    Location.getLastKnownPositionAsync().then(
      (l) => l && setBefore({ latitude: l.coords.latitude, longitude: l.coords.longitude }),
      () => {} // 권한을 아직 묻는 중일 수 있다. 첫 좌표가 오면 지도가 뜬다.
    );
  }, []);

  useEffect(() => {
    if (!last) return;
    // 서 있을 때는 GPS가 흔들려도 지도가 돌지 않게 마지막 방향을 유지한다
    heading.current = travelHeading(trail) ?? heading.current;
    if (AppState.currentState !== 'active') return;
    map.current?.animateCamera(cameraAt(toLatLng(last), heading.current), { duration: FOLLOW_MS });
  }, [trail, last]);

  // Apple 지도는 안전 영역을 스스로 더하고, Google 지도는 더하지 않는다
  const safe = Platform.OS === 'ios' ? insets : { top: 0, bottom: 0 };
  const center = last ? toLatLng(last) : before;
  if (!center) return null;
  return (
    <MapView
      ref={map}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      initialCamera={cameraAt(center, travelHeading(trail) ?? 0)}
      mapPadding={{ top: topInset - safe.top, left: 8, right: 8, bottom: bottomInset - safe.bottom }}
      userInterfaceStyle="dark"
      showsBuildings
      showsUserLocation
      showsMyLocationButton={false}
      showsCompass={false}
      toolbarEnabled={false}>
      {trail.length > 1 && (
        <Polyline
          coordinates={trail.map(toLatLng)}
          strokeColor={routeGlow}
          strokeWidth={15}
          lineCap="round"
          lineJoin="round"
        />
      )}
      {trail.length > 1 && (
        <Polyline
          coordinates={trail.map(toLatLng)}
          strokeColor={routeColor}
          strokeWidth={7}
          lineCap="round"
          lineJoin="round"
        />
      )}
    </MapView>
  );
}

const toLatLng = (p: RoutePoint): LatLng => ({ latitude: p.lat, longitude: p.lon });

// altitude는 Apple 지도, zoom은 Google 지도에서 쓴다
const cameraAt = (center: LatLng, heading: number): Camera => ({
  center,
  heading,
  pitch: 45,
  altitude: 800,
  zoom: 17,
});
