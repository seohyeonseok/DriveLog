import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';
import { RouteMap } from '@/components/RouteMap';
import { SpeedChart } from '@/components/SpeedChart';
import { Button, Card, Stat } from '@/components/ui';
import { deleteDrive, getDrive, getPoints, updateDriveTitle, type Drive } from '@/lib/db';
import { deleteDriveCover, getDriveCover } from '@/lib/driveCover';
import { formatDuration } from '@/lib/format';
import { drivingMetrics } from '@/lib/driveMetrics';
import { driveTitle, useI18n } from '@/lib/i18n';
import { driveInsights } from '@/lib/insights';
import { summarize } from '@/lib/metrics';
import { MAX_DRIVE_TITLE_LENGTH, normalizeDriveTitle } from '@/lib/title';
import { toRoute } from '@/lib/route';
import { colors, fonts, SPEED_RAMP } from '@/theme';

export default function DriveDetail() {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [drive, setDrive] = useState<Drive | null>(() => getDrive(id));
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const titleInput = useRef<ComponentRef<typeof TextInput>>(null);

  // 제목을 고친 뒤 돌아오거나 공유 화면에서 돌아와도 최신 기록을 보여준다
  useFocusEffect(
    useCallback(() => {
      setDrive(getDrive(id));
    }, [id])
  );
  const points = useMemo(() => summarize(getPoints(id)).points, [id]);
  // 지도는 확대할 수 있어 저장된 썸네일용 경로보다 촘촘하게 그린다
  const route = useMemo(() => toRoute(points, 600), [points]);

  const insights = useMemo(() => driveInsights(points, fmt.units), [points, fmt.units]);

  if (!drive) return <Text style={styles.missing}>{t('common.notFound')}</Text>;

  const title = driveTitle(t, drive);
  const autoTitle = driveTitle(t, { ...drive, title: '' });

  const openTitleEditor = () => {
    setDraftTitle(title);
    setEditingTitle(true);
  };

  const saveTitle = (value: string) => {
    const normalized = normalizeDriveTitle(value);
    // 자동 제목과 같은 글자는 비워 둬야 기기 언어가 바뀌어도 따라간다
    const stored = normalized === autoTitle ? '' : normalized;
    updateDriveTitle(id, stored);
    // 옛 제목이 박힌 커버만 기본 커버로 되돌린다. 제목 없는 커버는 홈이 현재 제목을 따로 적는다.
    if (stored !== drive.title && getDriveCover(id)?.titled) deleteDriveCover(id);
    setDrive({ ...drive, title: stored });
    setEditingTitle(false);
  };

  const confirmDelete = () =>
    Alert.alert(t('detail.deleteTitle'), t('detail.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('detail.deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          deleteDrive(id);
          deleteDriveCover(id);
          router.back();
        },
      },
    ]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      // 제목 수정 창도 이 안에 있어, 없으면 키보드가 떠 있을 때 저장을 두 번 눌러야 한다
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
      <Stack.Screen options={{ title: '' }} />
      <View style={styles.storyHeader}>
        <Text style={styles.eyebrow}>{t('detail.storyCaption')}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('detail.editTitleLabel', { title })}
          onPress={openTitleEditor}
          style={({ pressed }) => [styles.titleRow, pressed && { opacity: 0.72 }]}>
          <Text style={styles.storyTitle}>{title}</Text>
          <View style={styles.editPill}>
            <Text style={styles.editPillText}>✎ {t('detail.editTitle')}</Text>
          </View>
        </Pressable>
        <Text style={styles.date}>
          {fmt.date(drive.startedAt)} · {fmt.time(drive.startedAt)}–{fmt.time(drive.endedAt)}
        </Text>
      </View>
      <Card style={styles.mapCard}>
        <RouteMap route={route} width={width - 50} height={320} />
        <View style={styles.legend}>
          <Text style={styles.muted}>{t('detail.slow')}</Text>
          {SPEED_RAMP.map((c) => (
            <View key={c} style={{ width: 18, height: 6, borderRadius: 3, backgroundColor: c }} />
          ))}
          <Text style={styles.muted}>{t('detail.fast')}</Text>
        </View>
      </Card>
      <Card style={{ gap: 16 }}>
        <View style={styles.row}>
          <Stat label={t('metric.distance')} {...fmt.distance(drive.distanceM)} />
          <Stat label={t('metric.drivingTime')} value={formatDuration(drive.movingMs)} />
        </View>
        <View style={styles.row}>
          <Stat label={t('metric.avgSpeed')} {...fmt.speed(drive.avgSpeed)} />
          <Stat label={t('metric.maxSpeed')} {...fmt.speed(drive.maxSpeed)} />
        </View>
        <View style={styles.row}>
          <Stat
            label={t('metric.stoppedTime')}
            value={formatDuration(drive.endedAt - drive.startedAt - drive.movingMs)}
          />
          <Stat label={t('metric.totalTime')} value={formatDuration(drive.endedAt - drive.startedAt)} />
        </View>
      </Card>
      <Card style={{ gap: 16 }}>
        <Text style={styles.title}>{t('detail.driving')}</Text>
        <View style={styles.grid}>
          {drivingMetrics(drive, insights, i18n).map(({ key, ...stat }) => (
            <View key={key} style={styles.cell}>
              <Stat {...stat} />
            </View>
          ))}
        </View>
        <Text style={styles.note}>{t('detail.drivingNote')}</Text>
      </Card>
      <Card>
        <SpeedChart points={points} width={width - 68} />
      </Card>
      <Button
        label={t('detail.share')}
        onPress={() => router.push({ pathname: '/share/[id]', params: { id } })}
      />
      <Button
        label={t('detail.recap')}
        variant="secondary"
        onPress={() => router.push({ pathname: '/recap', params: { drives: String(id) } })}
      />
      <Button label={t('detail.delete')} variant="secondary" onPress={confirmDelete} />

      <Modal
        visible={editingTitle}
        transparent
        animationType="slide"
        // Android는 창이 열리고 잠시 뒤에 포커스를 줘야 키보드가 올라온다
        onShow={() => {
          if (Platform.OS === 'android') setTimeout(() => titleInput.current?.focus(), 150);
        }}
        onRequestClose={() => setEditingTitle(false)}>
        <KeyboardAvoidingView
          // Android도 창이 키보드만큼 줄어들지 않아 직접 밀어 올려야 입력창이 보인다
          behavior="padding"
          style={styles.modalRoot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
            style={styles.backdrop}
            onPress={() => setEditingTitle(false)}
          />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 18 }]}>
            <Text style={styles.sheetTitle}>{t('detail.editTitle')}</Text>
            <TextInput
              accessibilityLabel={t('detail.editTitle')}
              ref={titleInput}
              autoFocus={Platform.OS === 'ios'}
              value={draftTitle}
              onChangeText={setDraftTitle}
              maxLength={MAX_DRIVE_TITLE_LENGTH}
              placeholder={t('detail.editTitlePlaceholder')}
              placeholderTextColor={colors.muted}
              returnKeyType="done"
              onSubmitEditing={() => saveTitle(draftTitle)}
              selectionColor={colors.accent}
              style={styles.titleInput}
            />
            <View style={styles.sheetMeta}>
              <Text style={styles.sheetHint}>{t('detail.editTitleHint')}</Text>
              <Text style={styles.titleCount}>
                {draftTitle.length}/{MAX_DRIVE_TITLE_LENGTH}
              </Text>
            </View>
            {drive.title !== '' && (
              <Button
                label={t('detail.resetTitle')}
                variant="secondary"
                onPress={() => saveTitle('')}
              />
            )}
            <View style={styles.sheetActions}>
              <Button
                label={t('common.cancel')}
                variant="secondary"
                onPress={() => setEditingTitle(false)}
                style={styles.sheetButton}
              />
              <Button
                label={t('detail.saveTitle')}
                onPress={() => saveTitle(draftTitle)}
                style={styles.sheetButton}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  missing: { color: colors.muted, fontFamily: fonts.regular, textAlign: 'center', marginTop: 80, fontSize: 16 },
  storyHeader: { paddingHorizontal: 2 },
  eyebrow: { color: colors.accentSoft, fontSize: 12, fontFamily: fonts.bold, letterSpacing: 0.6 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 6 },
  storyTitle: { flex: 1, color: colors.text, fontFamily: fonts.display, fontSize: 34, lineHeight: 42, letterSpacing: -0.8 },
  editPill: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  editPillText: { color: colors.accentSoft, fontSize: 12, fontFamily: fonts.semiBold },
  date: { color: colors.muted, fontFamily: fonts.regular, fontSize: 15, marginTop: 4 },
  mapCard: { padding: 8, borderRadius: 30 },
  muted: { color: colors.muted, fontSize: 13, fontFamily: fonts.semiBold },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 11 },
  row: { flexDirection: 'row', gap: 12 },
  title: { color: colors.text, fontSize: 16, fontFamily: fonts.bold },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 },
  cell: { width: '50%', paddingRight: 12, flexDirection: 'row' },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(10, 6, 14, 0.62)' },
  sheet: {
    marginHorizontal: 12,
    marginBottom: 12,
    padding: 18,
    gap: 14,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bgElevated,
  },
  sheetTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 24, letterSpacing: -0.6 },
  titleInput: {
    minHeight: 58,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.display,
    fontSize: 22,
    letterSpacing: -0.6,
  },
  sheetMeta: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  sheetHint: { flex: 1, color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  titleCount: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12, fontVariant: ['tabular-nums'] },
  sheetActions: { flexDirection: 'row', gap: 10 },
  sheetButton: { flex: 1 },
});
