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
            headerTitleStyle: { color: colors.text, fontFamily: fonts.display, fontWeight: 'normal' },
            contentStyle: { backgroundColor: colors.bg },
          }}>
          <Stack.Screen name="index" options={{ title: 'DriveLog' }} />
          <Stack.Screen name="record" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="drive/[id]" options={{ title: '' }} />
          <Stack.Screen name="share/[id]" options={{ title: t('share.title') }} />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
