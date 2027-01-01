import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useI18n } from '@/lib/i18n';
import { colors, fonts } from '@/theme';

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    card: colors.bg,
    primary: colors.accent,
    text: colors.text,
    border: colors.line,
  },
};

export default function Layout() {
  const { t } = useI18n();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            headerTintColor: colors.text,
            headerTitleStyle: { color: colors.text, fontFamily: fonts.display },
            contentStyle: { backgroundColor: colors.bg },
          }}>
          <Stack.Screen name="index" options={{ title: 'DriveLog' }} />
          <Stack.Screen name="record" options={{ headerShown: false, gestureEnabled: true, fullScreenGestureEnabled: false }} />
          <Stack.Screen
            name="recap"
            options={{ title: t('recap.title'), headerTransparent: false, headerStyle: { backgroundColor: colors.bg } }}
          />
          <Stack.Screen name="drive/[id]" options={{ title: '' }} />
          {/* 카드를 화면 위에 고정하므로 iOS 26에서도 내용이 헤더 아래에서 시작해야 한다 */}
          <Stack.Screen
            name="share/[id]"
            options={{ title: t('share.title'), headerTransparent: false, headerStyle: { backgroundColor: colors.bg } }}
          />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
