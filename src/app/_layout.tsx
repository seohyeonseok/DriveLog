import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '@/theme';

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, primary: colors.accent },
};

export default function Layout() {
  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="index" options={{ title: 'DriveLog' }} />
        <Stack.Screen name="record" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="drive/[id]" options={{ title: '' }} />
        <Stack.Screen name="share/[id]" options={{ title: '공유 카드' }} />
      </Stack>
    </ThemeProvider>
  );
}
