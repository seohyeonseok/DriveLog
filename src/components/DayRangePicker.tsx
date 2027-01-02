import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useI18n } from '@/lib/i18n';
import { monthGrid, pickDay } from '@/lib/recap';
import { colors, fonts } from '@/theme';

import { Text } from './Text';
import { arrow } from './ui';

export type PickedDays = { first: Date; last: Date; open: boolean };

/** 시작일과 종료일을 차례로 고르는 달력. 기록이 있는 날에는 점을 찍는다. */
export function DayRangePicker({
  value,
  onChange,
  hasDrive,
}: {
  value: PickedDays | null;
  onChange: (days: PickedDays) => void;
  hasDrive: (day: Date) => boolean;
}) {
  const { t, fmt } = useI18n();
  const now = new Date();
  const [shown, setShown] = useState(() => value?.first ?? now);
  const year = shown.getFullYear();
  const month = shown.getMonth();
  const isLatest = year === now.getFullYear() && month === now.getMonth();
  const move = (by: number) => setShown(new Date(year, month + by, 1));

  return (
    <View>
      <View style={styles.header}>
        <Arrow label={arrow('back')} name={t('recap.previousMonth')} onPress={() => move(-1)} />
        <Text style={styles.month}>{fmt.monthYear(new Date(year, month, 1).getTime())}</Text>
        <Arrow label={arrow('forward')} name={t('recap.nextMonth')} onPress={() => move(1)} disabled={isLatest} />
      </View>
      <View style={styles.week}>
        {fmt.weekdays().map((d, i) => (
          <Text key={i} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>
      {monthGrid(year, month).map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((day, k) => {
            if (!day) return <View key={k} style={styles.cell} />;
            const inside = !!value && day >= value.first && day <= value.last;
            const edge = !!value && [value.first, value.last].some((d) => d.toDateString() === day.toDateString());
            const future = day > now;
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={fmt.date(day.getTime())}
                accessibilityState={{ selected: inside, disabled: future }}
                disabled={future}
                onPress={() => onChange(pickDay(value, day))}
                style={[styles.cell, inside && styles.inside, edge && styles.edge]}>
                <Text style={[styles.day, edge && { color: colors.ink }, future && { opacity: 0.3 }]}>{day.getDate()}</Text>
                <View style={[styles.dot, hasDrive(day) && { backgroundColor: edge ? colors.ink : colors.accent }]} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Arrow({ label, name, onPress, disabled }: { label: string; name: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.arrow, disabled && { opacity: 0.3 }]}>
      <Text style={styles.arrowText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { color: colors.text, fontFamily: fonts.bold, fontSize: 15 },
  arrow: { width: 44, height: 36, alignItems: 'center', justifyContent: 'center' },
  arrowText: { color: colors.text, fontFamily: fonts.bold, fontSize: 24, lineHeight: 28 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: colors.muted, fontFamily: fonts.semiBold, fontSize: 12, paddingBottom: 4 },
  cell: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center' },
  inside: { backgroundColor: colors.surface },
  edge: { backgroundColor: colors.cream, borderRadius: 12 },
  day: { color: colors.text, fontFamily: fonts.semiBold, fontSize: 15 },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 1 },
});
