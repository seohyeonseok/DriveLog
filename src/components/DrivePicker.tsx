import { useMemo, useState } from 'react';
import { Modal, Pressable, SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import type { Drive } from '@/lib/db';
import { driveTitle, useI18n } from '@/lib/i18n';
import { colors, fonts } from '@/theme';

import { RouteView } from './RouteView';
import { Text } from './Text';
import { Button } from './ui';

/** 선택 개수와 합계 거리. "5개 선택 · 214.3 km" */
export function useSelectedLabel(drives: Drive[], ids: ReadonlySet<number>) {
  const { t, fmt } = useI18n();
  const picked = drives.filter((d) => ids.has(d.id));
  const { value, unit } = fmt.distance(picked.reduce((s, d) => s + d.distanceM, 0));
  return `${t('recap.selected', { count: picked.length })} · ${value} ${unit}`;
}

export function toggled(ids: ReadonlySet<number>, id: number): Set<number> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}

export function CheckMark({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.check, checked && styles.checked]}>
      {checked && (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          <Path d="M2.5 7.5l3 3 6-7" stroke={colors.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      )}
    </View>
  );
}

/** 리캡에 넣을 기록을 고르는 목록. 달마다 묶고 한 번에 고를 수 있다. */
export function DrivePicker({
  drives,
  initial,
  onClose,
  onDone,
}: {
  drives: Drive[];
  initial: ReadonlySet<number>;
  onClose: () => void;
  onDone: (ids: Set<number>) => void;
}) {
  const { t, fmt } = useI18n();
  const insets = useSafeAreaInsets();
  const [ids, setIds] = useState<ReadonlySet<number>>(initial);
  const label = useSelectedLabel(drives, ids);

  const sections = useMemo(() => {
    const months: { title: string; data: Drive[] }[] = [];
    for (const d of drives) {
      const title = fmt.monthYear(d.startedAt);
      const last = months.at(-1);
      if (last?.title === title) last.data.push(d);
      else months.push({ title, data: [d] });
    }
    return months;
  }, [drives, fmt]);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TextButton label={t('common.cancel')} onPress={onClose} />
          <TextButton label={t('recap.clearSelection')} onPress={() => setIds(new Set())} disabled={ids.size === 0} />
        </View>
        <Text style={styles.count} accessibilityLiveRegion="polite">
          {label}
        </Text>
        <SectionList
          sections={sections}
          keyExtractor={(d) => String(d.id)}
          extraData={ids}
          stickySectionHeadersEnabled
          contentContainerStyle={{ paddingBottom: 16 }}
          renderSectionHeader={({ section }) => (
            <View style={styles.section}>
              <Text style={styles.month}>{section.title}</Text>
              <TextButton
                label={t('recap.selectAll')}
                name={`${section.title}, ${t('recap.selectAll')}`}
                onPress={() => setIds(new Set([...ids, ...section.data.map((d) => d.id)]))}
                disabled={section.data.every((d) => ids.has(d.id))}
              />
            </View>
          )}
          renderItem={({ item }) => <Row drive={item} checked={ids.has(item.id)} onPress={() => setIds(toggled(ids, item.id))} />}
        />
        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          <Button label={t('recap.usePicked')} onPress={() => onDone(new Set(ids))} disabled={ids.size === 0} />
        </View>
      </View>
    </Modal>
  );
}

function Row({ drive, checked, onPress }: { drive: Drive; checked: boolean; onPress: () => void }) {
  const { t, fmt } = useI18n();
  const title = driveTitle(t, drive);
  const date = fmt.date(drive.startedAt);
  const { value, unit } = fmt.distance(drive.distanceM);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={`${title}, ${date}, ${value} ${unit}`}
      onPress={onPress}
      style={styles.row}>
      <CheckMark checked={checked} />
      <View style={styles.thumb}>
        <RouteView route={drive.route} width={56} height={44} strokeWidth={2} color={colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.date}>{date}</Text>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
      </View>
      <Text style={styles.distance}>
        {value} {unit}
      </Text>
    </Pressable>
  );
}

function TextButton({ label, name, onPress, disabled }: { label: string; name?: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={[styles.textButton, disabled && { opacity: 0.4 }]}>
      <Text style={styles.textButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  count: { color: colors.text, fontFamily: fonts.extraBold, fontSize: 22, paddingHorizontal: 16, paddingBottom: 10 },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.bgElevated,
  },
  month: { flexShrink: 1, color: colors.muted, fontFamily: fonts.bold, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingHorizontal: 16, paddingVertical: 8 },
  thumb: { borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface },
  date: { color: colors.muted, fontFamily: fonts.semiBold, fontSize: 12 },
  title: { color: colors.text, fontFamily: fonts.bold, fontSize: 15, marginTop: 2 },
  distance: { color: colors.text, fontFamily: fonts.bold, fontSize: 14, fontVariant: ['tabular-nums'] },
  footer: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line },
  textButton: { minHeight: 44, justifyContent: 'center' },
  textButtonText: { color: colors.accentSoft, fontFamily: fonts.bold, fontSize: 15 },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.text,
    backgroundColor: colors.glass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: { backgroundColor: colors.cream, borderColor: colors.cream },
});
