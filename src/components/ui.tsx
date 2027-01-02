import { useId, useState, type ReactNode } from 'react';
import { I18nManager, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { colors, fonts } from '@/theme';

import { Text } from './Text';

export const BUTTON_HEIGHT = 56;

/** 글자로 그리는 화살표. 오른쪽에서 왼쪽으로 쓰는 언어에서는 반대로 향한다. */
export function arrow(to: 'back' | 'forward') {
  const left = (to === 'back') !== I18nManager.isRTL;
  // 앞의 표시는 글자 방향에 따라 기호가 한 번 더 뒤집히지 않게 한다
  return '\u200E' + (to === 'back' && Platform.OS !== 'ios' ? (left ? '←' : '→') : left ? '‹' : '›');
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, variant = 'primary', disabled, style }: ButtonProps) {
  const primary = variant === 'primary';
  const gradientId = `button${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  // 폭을 %로 주면 버튼 크기가 바뀔 때 다시 그려지지 않아 그라데이션이 끊긴다
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <Pressable
      accessibilityRole="button"
      onLayout={(e) => setSize(e.nativeEvent.layout)}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (pressed || disabled) && { opacity: 0.62 },
        style,
      ]}>
      {primary && (
        <Svg style={StyleSheet.absoluteFill} width={size.width} height={size.height}>
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={colors.accentSoft} />
              <Stop offset="0.55" stopColor={colors.accent} />
              <Stop offset="1" stopColor={colors.rose} />
            </LinearGradient>
          </Defs>
          <Rect width={size.width} height={size.height} fill={`url(#${gradientId})`} />
        </Svg>
      )}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.buttonText, { color: primary ? colors.onAccent : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}>
      <Text style={{ color: selected ? colors.ink : colors.text, fontFamily: fonts.semiBold, fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
        {unit ? <Text style={styles.statUnit}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  button: {
    minHeight: BUTTON_HEIGHT,
    borderRadius: BUTTON_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    overflow: 'hidden',
  },
  buttonPrimary: {
    backgroundColor: colors.accent,
    shadowColor: colors.rose,
    shadowOpacity: 0.32,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  buttonSecondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  buttonText: { fontSize: 17, fontFamily: fonts.bold, letterSpacing: -0.3 },
  chip: {
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 15,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.cream, borderColor: colors.cream },
  statLabel: { color: colors.muted, fontSize: 12, fontFamily: fonts.semiBold, letterSpacing: 0.2, marginBottom: 3 },
  statValue: { color: colors.text, fontSize: 25, fontFamily: fonts.extraBold, fontVariant: ['tabular-nums'] },
  statUnit: { color: colors.muted, fontSize: 14, fontFamily: fonts.semiBold },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 26,
    padding: 17,
  },
});
