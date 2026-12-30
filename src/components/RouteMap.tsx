import Constants from 'expo-constants';
import { Platform, StyleSheet } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import { useI18n } from '@/lib/i18n';
import { routeRegion, speedSegments, type RoutePoint } from '@/lib/route';
import { colors, ROUTE_GLOW, SPEED_RAMP } from '@/theme';

import { RouteView } from './RouteView';

type Props = { route: RoutePoint[]; width: number; height: number };

// Google 지도는 키 없이 띄우면 앱이 종료된다. iOS는 Apple 지도라 키가 필요 없다.
export const canShowMap = Platform.OS === 'ios' || Constants.expoConfig?.extra?.hasGoogleMapsKey === true;

const toCoordinate = (p: RoutePoint) => ({ latitude: p.lat, longitude: p.lon });

/** 지도 위에 속도별 색으로 그린 경로. 지도를 쓸 수 없으면 경로 선만 그린다. */
export function RouteMap({ route, width, height }: Props) {
  const { t } = useI18n();
  if (!canShowMap || route.length < 2) {
    return <RouteView route={route} width={width} height={height} strokeWidth={5} />;
  }

  const maxSpeed = route.reduce((m, p) => Math.max(m, p.speed), 0);
  return (
    <MapView
      style={[styles.map, { width, height }]}
      initialRegion={routeRegion(route)}
      userInterfaceStyle="dark"
      rotateEnabled={false}
      pitchEnabled={false}
      toolbarEnabled={false}>
      <Polyline
        coordinates={route.map(toCoordinate)}
        strokeColor={ROUTE_GLOW}
        strokeWidth={11}
        lineCap="round"
        lineJoin="round"
      />
      {speedSegments(route, maxSpeed, SPEED_RAMP.length).map((s, i) => (
        <Polyline
          key={i}
          coordinates={s.pts.map(toCoordinate)}
          strokeColor={SPEED_RAMP[s.step]}
          strokeWidth={5}
          lineCap="round"
          lineJoin="round"
        />
      ))}
      <Marker coordinate={toCoordinate(route[0])} title={t('detail.start')} pinColor="green" />
      <Marker coordinate={toCoordinate(route[route.length - 1])} title={t('detail.end')} pinColor="red" />
    </MapView>
  );
}

const styles = StyleSheet.create({ map: { borderRadius: 23, overflow: 'hidden', backgroundColor: colors.surfaceSolid } });
