import Constants from 'expo-constants';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import type { RoutePoint } from '@/lib/route';
import { speedSegments } from '@/lib/route';
import { colors, SPEED_RAMP } from '@/theme';

import { DriveCover } from './DriveCover';
import { RouteView } from './RouteView';

// Google 지도는 키 없이 띄우면 앱이 종료된다. iOS는 Apple 지도라 키가 필요 없다.
const canShowMap = Platform.OS === 'ios' || Constants.expoConfig?.extra?.hasGoogleMapsKey === true;

const toCoordinate = (p: RoutePoint) => ({ latitude: p.lat, longitude: p.lon });

/**
 * 기록 중 화면의 주인공인 전체 화면 실시간 지도.
 * 현재 위치를 가운데에 두고, 지나온 길을 빛나는 궤적처럼 그린다.
 * 지도를 쓸 수 없는 환경에서는 시간대 커버 위에 경로 선만 크게 보여준다.
 */
export function LiveRouteMap({ route, startedAt }: { route: RoutePoint[]; startedAt: number }) {
  const { width, height } = useWindowDimensions();
  const mapRef = useRef<MapView>(null);
  const centeredRef = useRef(false);
  const last = route.at(-1);

  useEffect(() => {
    if (!canShowMap || !last || centeredRef.current) return;
    centeredRef.current = true;
    mapRef.current?.animateCamera(
      {
        center: toCoordinate(last),
        pitch: 45,
        heading: 0,
        altitude: 900,
        zoom: 16,
      },
      { duration: 600 }
    );
  }, [last]);

  if (!canShowMap) {
    return (
      <View style={StyleSheet.absoluteFill}>
        <DriveCover startedAt={startedAt} width={width} height={height} />
        <View style={styles.fallbackRoute} pointerEvents="none">
          <RouteView route={route} width={width - 48} height={height * 0.42} strokeWidth={6} />
        </View>
      </View>
    );
  }

  const maxSpeed = route.reduce((m, p) => Math.max(m, p.speed), 0);
  const coordinates = route.map(toCoordinate);

  return (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      userInterfaceStyle="dark"
      showsUserLocation
      followsUserLocation
      showsMyLocationButton={false}
      showsCompass={false}
      toolbarEnabled={false}
      rotateEnabled={false}
      pitchEnabled
      initialCamera={
        last
          ? { center: toCoordinate(last), pitch: 45, heading: 0, altitude: 900, zoom: 16 }
          : undefined
      }>
      {coordinates.length > 1 && (
        <Polyline
          coordinates={coordinates}
          strokeColor="rgba(255, 122, 26, 0.34)"
          strokeWidth={11}
          lineCap="round"
          lineJoin="round"
        />
      )}
      {speedSegments(route, maxSpeed, SPEED_RAMP.length).map((s, i) => (
        <Polyline
          key={i}
          coordinates={s.pts.map(toCoordinate)}
          strokeColor={SPEED_RAMP[s.step]}
          strokeWidth={6}
          lineCap="round"
          lineJoin="round"
        />
      ))}
      {route.length > 0 && (
        <Marker coordinate={toCoordinate(route[0])} anchor={{ x: 0.5, y: 0.5 }}>
          <View style={styles.startMarker} />
        </Marker>
      )}
    </MapView>
  );
}

const styles = StyleSheet.create({
  fallbackRoute: {
    position: 'absolute',
    left: 24,
    right: 24,
    top: '30%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startMarker: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.bg,
    borderWidth: 3,
    borderColor: colors.cream,
  },
});
