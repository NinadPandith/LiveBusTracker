import { useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@bus/shared';

/** Driver UI: text ≥ 20 px, buttons ≥ 64 px tall, colour + words for every state (Content Guidelines). */
export function useColors() {
  const dark = useColorScheme() === 'dark';
  return dark
    ? { bg: '#0b1220', surface: '#111a2c', text: '#e8eef7', muted: '#a3b1c6', border: '#2b3850', primary: '#60a5fa', onPrimary: '#0b1220', live: '#22c55e', onLive: '#04140a', danger: '#f87171', onDanger: '#1a0505', warn: '#fbbf24', warnBg: '#3a2c0b', errorBg: '#3b1414', infoBg: '#1a2438' }
    : { bg: '#f8fafc', surface: '#ffffff', text: '#0f172a', muted: '#475569', border: '#d6dde6', primary: '#1d4ed8', onPrimary: '#ffffff', live: '#15803d', onLive: '#ffffff', danger: '#b91c1c', onDanger: '#ffffff', warn: '#a16207', warnBg: '#fef3c7', errorBg: '#fee2e2', infoBg: '#f1f5f9' };
}

export function Screen({ children, scroll = false }: { children: ReactNode; scroll?: boolean }) {
  const c = useColors();
  const body = <View style={styles.body}>{children}</View>;
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.bg }]}>
      {scroll ? <ScrollView contentContainerStyle={styles.grow}>{body}</ScrollView> : body}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const c = useColors();
  return <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>{children}</Text>;
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const c = useColors();
  return <Text style={[styles.text, { color: muted ? c.muted : c.text }]}>{children}</Text>;
}

type Variant = 'primary' | 'live' | 'danger' | 'secondary';

export function BigButton({ label, onPress, variant = 'primary', disabled, busy }: { label: string; onPress: () => void; variant?: Variant; disabled?: boolean; busy?: boolean }) {
  const c = useColors();
  const bg = { primary: c.primary, live: c.live, danger: c.danger, secondary: c.surface }[variant];
  const fg = { primary: c.onPrimary, live: c.onLive, danger: c.onDanger, secondary: c.text }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderColor: c.border, borderWidth: variant === 'secondary' ? 1 : 0 }]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Notice({ tone = 'info', children, action }: { tone?: 'info' | 'warning' | 'error'; children: ReactNode; action?: ReactNode }) {
  const c = useColors();
  const bg = { info: c.infoBg, warning: c.warnBg, error: c.errorBg }[tone];
  return (
    <View accessibilityRole={tone === 'error' ? 'alert' : 'summary'} style={[styles.notice, { backgroundColor: bg, borderColor: tone === 'info' ? c.border : tone === 'warning' ? c.warn : c.danger }]}>
      <Text style={[styles.text, { color: c.text }]}>{children}</Text>
      {action}
    </View>
  );
}

export function Input({ label, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <View style={styles.gapSm}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        {...props}
      />
    </View>
  );
}

export function Choice({ label, detail, selected, disabled, onPress }: { label: string; detail?: string; selected: boolean; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.choice, { borderColor: selected ? c.primary : c.border, backgroundColor: c.surface, borderWidth: selected ? 3 : 1, opacity: disabled ? 0.55 : 1 }]}
    >
      <Text style={[styles.choiceText, { color: c.text }]}>{label}</Text>
      {detail ? <Text style={[styles.small, { color: c.muted }]}>{detail}</Text> : null}
    </Pressable>
  );
}

/** "Hold to STOP" for 2 s so a bump in the phone holder can't end the trip. */
export function HoldToStop({ onHeld, holdMs = 2000 }: { onHeld: () => void; holdMs?: number }) {
  const c = useColors();
  const progress = useRef(new Animated.Value(0)).current;
  const [holding, setHolding] = useState(false);
  const start = () => {
    setHolding(true);
    Animated.timing(progress, { toValue: 1, duration: holdMs, useNativeDriver: false }).start(({ finished }) => {
      setHolding(false);
      progress.setValue(0);
      if (finished) onHeld();
    });
  };
  const cancel = () => {
    progress.stopAnimation();
    progress.setValue(0);
    setHolding(false);
  };
  const width = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t('driver.trip.holdHint')}
      onPressIn={start}
      onPressOut={cancel}
      style={[styles.hold, { backgroundColor: c.danger }]}
    >
      <Animated.View style={[styles.holdFill, { width }]} />
      <Text style={[styles.holdText, { color: c.onDanger }]}>{holding ? t('driver.pwa.holding') : t('driver.trip.stop')}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  body: { flex: 1, padding: 20, gap: 16 },
  gapSm: { gap: 6 },
  title: { fontSize: 30, fontWeight: '800' },
  text: { fontSize: 20, lineHeight: 28 },
  small: { fontSize: 17 },
  label: { fontSize: 18, fontWeight: '600' },
  input: { minHeight: 64, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, fontSize: 24 },
  button: { minHeight: 72, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonText: { fontSize: 24, fontWeight: '800', letterSpacing: 0.5 },
  notice: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  choice: { minHeight: 64, borderRadius: 12, padding: 14, justifyContent: 'center' },
  choiceText: { fontSize: 22, fontWeight: '700' },
  hold: { minHeight: 96, borderRadius: 20, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  holdFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.3)' },
  holdText: { fontSize: 28, fontWeight: '900' },
});
