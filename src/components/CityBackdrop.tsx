import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { buildCity } from '@/lib/city';
import { toPath } from '@/lib/route';
import { colors } from '@/theme';

const TONES = {
  block: '#14171C',
  park: '#13211C',
  top: '#2B313A',
  left: '#1D2229',
  right: '#22272F',
};
const DOT = 14;
const LAP_MS = 9000;

/** 홈 화면 배경의 3D 도시와 그 위를 달리는 불빛 */
export function CityBackdrop({ width, height }: { width: number; height: number }) {
  const city = useMemo(() => buildCity(width, height), [width, height]);
  const [progress] = useState(() => new Animated.Value(0));

  // 다른 화면(특히 오래 켜 두는 기록 화면)에 있는 동안에는 멈춰 배터리를 쓰지 않는다
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const lap = Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration: LAP_MS,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        })
      );
      AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
        if (cancelled) return;
        if (reduce) progress.setValue(0.5);
        else lap.start();
      });
      return () => {
        cancelled = true;
        lap.stop();
        progress.setValue(0);
      };
    }, [progress])
  );

  const dotStyle = useMemo(() => {
    const travelled = [0];
    city.route.slice(1).forEach((p, i) => {
      travelled.push(travelled[i] + Math.hypot(p.x - city.route[i].x, p.y - city.route[i].y));
    });
    const inputRange = travelled.map((d) => d / travelled[travelled.length - 1]);
    const along = (pick: 'x' | 'y') =>
      progress.interpolate({ inputRange, outputRange: city.route.map((p) => p[pick] - DOT / 2) });
    return {
      opacity: progress.interpolate({ inputRange: [0, 0.06, 0.94, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ translateX: along('x') }, { translateY: along('y') }],
    };
  }, [city, progress]);

  const line = { d: toPath(city.route), fill: 'none', stroke: colors.accent, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

  return (
    <View
      style={{ width, height }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.bg} stopOpacity={1} />
            <Stop offset="0.4" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="0.75" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={0.9} />
          </LinearGradient>
        </Defs>
        {city.ground.map((f, i) => (
          <Path key={i} d={f.d} fill={TONES[f.tone]} />
        ))}
        <Path {...line} strokeWidth={14} strokeOpacity={0.18} />
        <Path {...line} strokeWidth={4} />
        {city.buildings.map((f, i) => (
          <Path key={i} d={f.d} fill={TONES[f.tone]} />
        ))}
        {/* 건물에 가린 구간도 흐리게 비쳐 경로가 끊겨 보이지 않는다 */}
        <Path {...line} strokeWidth={4} strokeOpacity={0.35} />
        <Rect width={width} height={height} fill="url(#fade)" />
      </Svg>
      <Animated.View style={[styles.dot, dotStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: colors.text,
    borderWidth: 3,
    borderColor: colors.accent,
  },
});
