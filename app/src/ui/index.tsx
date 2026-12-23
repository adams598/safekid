import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import React, { createContext, ReactNode, useCallback, useContext, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Switch, Text, TextInput,
  TextInputProps, TextProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tone } from '../lib/status';
import { toneColors, type, useColors, useLayout, webFont } from './theme';

export * from './theme';
export type IconName = keyof typeof Ionicons.glyphMap;

export function Txt({ v = 'body', color, center, style, ...p }: TextProps & { v?: keyof typeof type; color?: string; center?: boolean }) {
  const c = useColors();
  return (
    <Text
      accessibilityRole={v === 'large' || v === 'title' ? 'header' : undefined}
      {...p}
      style={[type[v], webFont, { color: color ?? (v === 'small' ? c.text2 : c.text) }, center && { textAlign: 'center' }, style]}
    />
  );
}
export function Icon({ name, size = 24, color }: { name: string; size?: number; color?: string }) {
  const c = useColors();
  return <Ionicons name={name as IconName} size={size} color={color ?? c.text2} accessibilityElementsHidden importantForAccessibility="no" aria-hidden />;
}

const pressed = (state: { pressed: boolean }) => (state.pressed ? { opacity: 0.6 } : null);

export function Button({ label, onPress, kind = 'primary', icon, busy, disabled, style }: {
  label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'plain'; icon?: string; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const bg = { primary: c.accent, secondary: c.accentSoft, danger: c.danger, plain: 'transparent' }[kind];
  const fg = { primary: c.onFill, secondary: c.accent, danger: c.onFill, plain: c.accent }[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: off, busy }} disabled={off} onPress={onPress}
      style={(s) => [ui.button, { backgroundColor: bg }, kind === 'plain' && { minHeight: 48 }, disabled && { opacity: 0.45 }, pressed(s), style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={22} color={fg} /> : null}
      <Text style={[type.headline, webFont, { color: fg, textAlign: 'center', flexShrink: 1 }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, raised }: { icon: string; label: string; onPress: () => void; raised?: boolean }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={(s) => [ui.iconButton, raised && [ui.shadow, { backgroundColor: c.surface }], pressed(s)]}>
      <Icon name={icon} color={c.accent} />
    </Pressable>
  );
}

export function Field({ label, error, hint, secret, ...p }: TextInputProps & { label: string; error?: string; hint?: string; secret?: boolean }) {
  const c = useColors();
  const [focus, setFocus] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Txt v="headline">{label}</Txt>
      <View style={[ui.field, { backgroundColor: c.surface, borderColor: error ? c.danger : focus ? c.accent : c.control, borderWidth: focus || error ? 2 : 1 }]}>
        <TextInput
          accessibilityLabel={label} placeholderTextColor={c.text2} {...p} secureTextEntry={secret && !shown}
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
          style={[type.body, webFont, { flex: 1, minWidth: 0, color: c.text, paddingVertical: 13, lineHeight: undefined }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
        />
        {secret ? (
          <Pressable accessibilityRole="button" onPress={() => setShown(!shown)} style={ui.showPassword}>
            <Text style={[type.small, webFont, { color: c.accent, fontWeight: '600' }]}>{shown ? 'Cacher' : 'Voir'}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Txt v="small" color={c.danger} accessibilityLiveRegion="polite">{error}</Txt> : hint ? <Txt v="small">{hint}</Txt> : null}
    </View>
  );
}

export function Group({ children, title, footer }: { children: ReactNode; title?: string; footer?: string }) {
  const c = useColors();
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: 8 }}>
      {title ? <Txt v="headline" style={{ paddingHorizontal: 4 }}>{title}</Txt> : null}
      <View style={[ui.group, { backgroundColor: c.surface }]}>
        {items.map((item, i) => (
          <View key={i} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>{item}</View>
        ))}
      </View>
      {footer ? <Txt v="small" style={{ paddingHorizontal: 4 }}>{footer}</Txt> : null}
    </View>
  );
}

export function Row({ icon, tone = 'accent', title, detail, onPress, right, danger }: {
  icon?: string; tone?: Tone; title: string; detail?: string; onPress?: () => void; right?: ReactNode; danger?: boolean;
}) {
  const c = useColors();
  const t = toneColors(c, danger ? 'danger' : tone);
  const content = (
    <>
      {icon ? <View style={[ui.rowIcon, { backgroundColor: t.bg }]}><Icon name={icon} size={20} color={t.fg} /></View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt color={danger ? c.danger : undefined}>{title}</Txt>
        {detail ? <Txt v="small">{detail}</Txt> : null}
      </View>
      {right ?? (onPress && !danger ? <Icon name="chevron-forward" size={20} /> : null)}
    </>
  );
  if (!onPress) return <View style={ui.row}>{content}</View>;
  return <Pressable accessibilityRole="button" onPress={onPress} style={(s) => [ui.row, pressed(s)]}>{content}</Pressable>;
}

export function ToggleRow({ title, detail, value, onChange, disabled }: { title: string; detail?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <View style={ui.row}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt>{title}</Txt>
        {detail ? <Txt v="small">{detail}</Txt> : null}
      </View>
      <Switch accessibilityLabel={title} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: c.accent, false: c.control }}
        thumbColor="#FFFFFF" {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as object) : null)} />
    </View>
  );
}

export function Choice<T extends string | number>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => onChange(o.value)}
            style={(s) => [ui.choice, { backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.control }, pressed(s)]}>
            {on ? <Icon name="checkmark" size={18} color={c.onFill} /> : null}
            <Text style={[type.body, webFont, { color: on ? c.onFill : c.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Notice({ tone = 'accent', icon, title, children, action }: { tone?: Tone; icon?: string; title: string; children?: ReactNode; action?: { label: string; onPress: () => void } }) {
  const c = useColors();
  const t = toneColors(c, tone);
  return (
    <View style={[ui.notice, { backgroundColor: t.bg }]} accessibilityLiveRegion="polite">
      {icon ? <Icon name={icon} color={t.fg} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="headline" color={t.fg}>{title}</Txt>
        {typeof children === 'string' ? <Txt v="small" color={c.text}>{children}</Txt> : children}
        {action ? (
          <Pressable accessibilityRole="button" onPress={action.onPress} style={(s) => [{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, pressed(s)]}>
            <Txt v="headline" color={t.fg} style={{ textDecorationLine: 'underline' }}>{action.label}</Txt>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Avatar({ name, color, size = 48 }: { name: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }} aria-hidden>
      <Text style={[webFont, { color: '#FFFFFF', fontWeight: '700', fontSize: size * 0.42 }]} allowFontScaling={false}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export const Loading = () => <View style={{ padding: 40 }}><ActivityIndicator size="large" accessibilityLabel="Chargement" /></View>;

/** Every secondary page: visible "Retour" button, comfortable width on large screens. */
export function Screen({ title, children, back = true, intro }: { title: string; children: ReactNode; back?: boolean; intro?: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, alignItems: 'center' }}>
        <View style={{ width: '100%', maxWidth: 560, gap: 20 }}>
          {back ? <BackButton /> : null}
          <View style={{ gap: 6 }}>
            <Txt v="large">{title}</Txt>
            {intro ? <Txt color={c.text2}>{intro}</Txt> : null}
          </View>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
export function BackButton({ raised }: { raised?: boolean }) {
  const nav = useNavigation<any>();
  const c = useColors();
  const back = () => (nav.canGoBack() ? nav.goBack() : nav.reset({ index: 0, routes: [{ name: nav.getState().routeNames[0] }] }));
  return (
    <Pressable accessibilityRole="button" onPress={back}
      style={(s) => [ui.back, raised ? [ui.shadow, { backgroundColor: c.surface, paddingHorizontal: 14 }] : { marginLeft: -6 }, pressed(s)]}>
      <Icon name="chevron-back" color={c.accent} />
      <Txt v="headline" color={c.accent}>Retour</Txt>
    </Pressable>
  );
}

interface Ask { title: string; message?: string; confirm: string; cancel?: string; danger?: boolean }
const ConfirmContext = createContext<(a: Ask) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const c = useColors();
  const [ask, setAsk] = useState<Ask | null>(null);
  const answer = useRef<(v: boolean) => void>(() => undefined);
  const open = useCallback((a: Ask) => new Promise<boolean>((resolve) => {
    answer.current = resolve;
    setAsk(a);
  }), []);
  const close = (v: boolean) => {
    setAsk(null);
    answer.current(v);
  };
  return (
    <ConfirmContext.Provider value={open}>
      {children}
      <Modal visible={ask !== null} transparent animationType="fade" onRequestClose={() => close(false)}>
        <View style={ui.backdrop}>
          <View style={[ui.dialog, { backgroundColor: c.surface }]} accessibilityViewIsModal role="dialog" aria-label={ask?.title}>
            <Txt v="title">{ask?.title}</Txt>
            {ask?.message ? <Txt>{ask.message}</Txt> : null}
            <View style={{ gap: 8, marginTop: 8 }}>
              <Button label={ask?.confirm ?? ''} kind={ask?.danger ? 'danger' : 'primary'} onPress={() => close(true)} />
              <Button label={ask?.cancel ?? 'Annuler'} kind="secondary" onPress={() => close(false)} />
            </View>
          </View>
        </View>
      </Modal>
    </ConfirmContext.Provider>
  );
}

/** Runs an action, exposing its progress and a readable error. */
export function useAction(errorText: (e: unknown) => string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, [errorText]);
  return { busy, error, run, setError };
}

export const ui = StyleSheet.create({
  button: { minHeight: 54, borderRadius: 14, paddingHorizontal: 20, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  iconButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  shadow: { shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  field: { borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  showPassword: { minHeight: 48, minWidth: 56, alignItems: 'flex-end', justifyContent: 'center' },
  group: { borderRadius: 16, overflow: 'hidden' },
  row: { minHeight: 60, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  choice: { minHeight: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  notice: { borderRadius: 16, padding: 16, flexDirection: 'row', gap: 12 },
  back: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', borderRadius: 24, paddingRight: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 20, padding: 22, gap: 10 },
});
export { useLayout };
