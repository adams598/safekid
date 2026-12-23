import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import React, { createContext, ReactNode, useCallback, useContext, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Switch, Text, TextInput,
  TextInputProps, TextProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tone } from '../lib/status';
import { glass, TextKind, toneColor, useColors, useLayout, useType, webFont } from './theme';

export * from './theme';
export type IconName = keyof typeof Ionicons.glyphMap;

export function Txt({ v = 'body', color, center, style, ...p }: TextProps & { v?: TextKind; color?: string; center?: boolean }) {
  const c = useColors();
  const type = useType();
  return (
    <Text
      accessibilityRole={v === 'large' || v === 'title' ? 'header' : undefined}
      {...p}
      style={[type[v], webFont, { color: color ?? (v === 'small' ? c.text2 : c.text) }, center && { textAlign: 'center' }, style]}
    />
  );
}
export function Icon({ name, size = 22, color }: { name: string; size?: number; color?: string }) {
  const c = useColors();
  return <Ionicons name={name as IconName} size={size} color={color ?? c.text2} accessibilityElementsHidden importantForAccessibility="no" aria-hidden />;
}

const pressed = (state: { pressed: boolean }) => (state.pressed ? { opacity: 0.5 } : null);

export function Button({ label, onPress, kind = 'primary', icon, busy, disabled, style }: {
  label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'plain'; icon?: string; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const desktop = useLayout() === 'desktop';
  const bg = { primary: c.accentFill, secondary: c.fill, danger: c.danger, plain: 'transparent' }[kind];
  const fg = { primary: c.onFill, secondary: c.accent, danger: c.dark ? '#000000' : c.onFill, plain: c.accent }[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: off, busy }} disabled={off} onPress={onPress}
      style={(s) => [ui.button, { backgroundColor: bg, minHeight: desktop ? 44 : 50 }, disabled && { opacity: 0.35 }, pressed(s), style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={19} color={fg} /> : null}
      <Txt v={kind === 'plain' ? 'body' : 'headline'} color={fg} center style={{ flexShrink: 1 }}>{label}</Txt>
    </Pressable>
  );
}

const InGroup = createContext(false);

/** Inset grouped list, as in the iOS Settings app. */
export function Group({ children, title, footer }: { children: ReactNode; title?: string; footer?: string }) {
  const c = useColors();
  const items = React.Children.toArray(children).filter(Boolean);
  if (!items.length) return null;
  return (
    <View style={{ gap: 7 }}>
      {title ? <Txt v="small" style={{ paddingHorizontal: 16, fontWeight: '600' }}>{title}</Txt> : null}
      <InGroup.Provider value>
        <View style={[ui.group, { backgroundColor: c.surface }]}>
          {items.map((item, i) => (
            <View key={i}>
              {i > 0 ? <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 16, backgroundColor: c.line }} /> : null}
              {item}
            </View>
          ))}
        </View>
      </InGroup.Provider>
      {footer ? <Txt v="small" style={{ paddingHorizontal: 16 }}>{footer}</Txt> : null}
    </View>
  );
}

export function Field({ label, error, hint, secret, ...p }: TextInputProps & { label: string; error?: string; hint?: string; secret?: boolean }) {
  const c = useColors();
  const type = useType();
  const grouped = useContext(InGroup);
  const [shown, setShown] = useState(false);
  const [focus, setFocus] = useState(false);
  const desktop = useLayout() === 'desktop';
  const row = (
    <View>
      <View style={[ui.row, focus && desktop && Platform.OS === 'web' && ({ boxShadow: `inset 0 0 0 2px ${c.accent}`, borderRadius: 18 } as object)]}>
        <Txt style={{ minWidth: 96, maxWidth: '45%' }} color={error ? c.danger : undefined}>{label}</Txt>
        <TextInput
          accessibilityLabel={label} placeholderTextColor={c.text2} {...p} secureTextEntry={secret && !shown}
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
          style={[type.body, webFont, { flex: 1, minWidth: 0, color: c.text, paddingVertical: 12, marginVertical: -11, lineHeight: undefined }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
        />
        {secret ? (
          <Pressable accessibilityRole="button" accessibilityLabel={shown ? 'Cacher' : 'Voir'} hitSlop={12} onPress={() => setShown(!shown)}>
            <Txt v="small" color={c.accent}>{shown ? 'Cacher' : 'Voir'}</Txt>
          </Pressable>
        ) : null}
      </View>
      {error ? <Txt v="small" color={c.danger} accessibilityLiveRegion="polite" style={{ paddingHorizontal: 16, paddingBottom: 10, marginTop: -4 }}>{error}</Txt> : null}
    </View>
  );
  if (grouped) return row;
  return <Group footer={hint}>{row}</Group>;
}

export function Row({ icon, tone, title, detail, value, onPress, right, danger, action, checked }: {
  icon?: string; tone?: Tone; title: string; detail?: string; value?: string; onPress?: () => void; right?: ReactNode; danger?: boolean; action?: boolean; checked?: boolean;
}) {
  const c = useColors();
  const tint = danger ? c.danger : action ? c.accent : undefined;
  const content = (
    <>
      {icon ? <View style={{ width: 26, alignItems: 'center' }}><Icon name={icon} color={tint ?? (tone ? toneColor(c, tone) : c.accent)} /></View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Txt color={tint}>{title}</Txt>
        {detail ? <Txt v="small">{detail}</Txt> : null}
      </View>
      {value ? <Txt color={c.text2}>{value}</Txt> : null}
      {checked ? <Icon name="checkmark" color={c.accent} /> : null}
      {right ?? (onPress && !danger && !action && checked === undefined ? <Icon name="chevron-forward" size={17} color={c.control} /> : null)}
    </>
  );
  if (!onPress) return <View style={ui.row}>{content}</View>;
  return <Pressable accessibilityRole="button" onPress={onPress} style={(s) => [ui.row, s.pressed && { backgroundColor: c.fill }]}>{content}</Pressable>;
}

function WebSwitch({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const c = useColors();
  const move = { transitionProperty: 'transform, background-color', transitionDuration: '180ms' } as object;
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} aria-checked={value} accessibilityState={{ checked: value, disabled }} disabled={disabled} hitSlop={8}
      onPress={(e) => { e.stopPropagation(); onChange(!value); }} style={[{ width: 51, height: 31, borderRadius: 16, padding: 2, backgroundColor: value ? c.switchOn : c.control }, move]}>
      <View style={[ui.lift, { width: 27, height: 27, borderRadius: 14, backgroundColor: '#FFFFFF', transform: [{ translateX: value ? 20 : 0 }] }, move]} />
    </Pressable>
  );
}

export function ToggleRow({ title, detail, value, onChange, disabled }: { title: string; detail?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable accessible={false} tabIndex={-1} disabled={disabled} onPress={() => onChange(!value)} style={ui.row}>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Txt>{title}</Txt>
        {detail ? <Txt v="small">{detail}</Txt> : null}
      </View>
      {Platform.OS === 'web' ? <WebSwitch label={title} value={value} onChange={onChange} disabled={disabled} />
        : <Switch accessibilityLabel={title} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: c.switchOn }} />}
    </Pressable>
  );
}

/** Segmented control: two to five short, mutually exclusive choices. */
export function Choice<T extends string | number>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', backgroundColor: c.fill, borderRadius: 11, padding: 2 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => onChange(o.value)}
            style={(s) => [ui.segment, on && [ui.lift, { backgroundColor: c.dark ? '#636366' : '#FFFFFF' }], pressed(s)]}>
            <Txt v="small" center color={c.text} style={{ fontWeight: on ? '600' : '400' }}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Status or error, written as an ordinary list cell: only the symbol carries the colour. */
export function Notice({ tone = 'unknown', icon, title, children, action }: { tone?: Tone; icon?: string; title: string; children?: ReactNode; action?: { label: string; onPress: () => void } }) {
  const c = useColors();
  const cell = (
    <View style={[ui.row, { alignItems: 'flex-start' }]} accessibilityLiveRegion="polite">
      {icon ? <View style={{ width: 26, alignItems: 'center' }}><Icon name={icon} color={toneColor(c, tone)} /></View> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v={children ? 'headline' : 'body'}>{title}</Txt>
        {typeof children === 'string' ? <Txt v="small">{children}</Txt> : children}
      </View>
    </View>
  );
  const grouped = useContext(InGroup);
  if (grouped && !action) return cell;
  return <Group>{cell}{action ? <Row action title={action.label} onPress={action.onPress} /> : null}</Group>;
}

/** Contact-style monogram. */
export function Avatar({ name, color, size = 44 }: { name: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }} aria-hidden>
      <Text style={[webFont, { color: '#FFFFFF', fontWeight: '600', fontSize: size * 0.42 }]} allowFontScaling={false}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export const Loading = () => <View style={{ padding: 40 }}><ActivityIndicator accessibilityLabel="Chargement" /></View>;

export interface BarAction { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; strong?: boolean }
export function BarButton({ label, onPress, disabled, busy, strong }: BarAction) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || busy }} disabled={disabled || busy} onPress={onPress} hitSlop={6}
      style={(s) => [{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }, pressed(s)]}>
      {busy ? <ActivityIndicator /> : (
        <View style={strong ? { backgroundColor: disabled ? c.fill : c.accentFill, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 7 } : null}>
          <Txt v={strong ? 'headline' : 'body'} color={strong ? (disabled ? c.text2 : c.onFill) : disabled ? c.control : c.accent}>{label}</Txt>
        </View>
      )}
    </Pressable>
  );
}
export function BackButton({ label = 'Retour' }: { label?: string }) {
  const nav = useNavigation<any>();
  const c = useColors();
  const back = () => (nav.canGoBack() ? nav.goBack() : nav.reset({ index: 0, routes: [{ name: nav.getState().routeNames[0] }] }));
  return (
    <Pressable accessibilityRole="button" onPress={back} hitSlop={6} style={(s) => [{ minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingRight: 8 }, pressed(s)]}>
      <Icon name="chevron-back" size={26} color={c.accent} />
      <Txt color={c.accent}>{label}</Txt>
    </Pressable>
  );
}
/** Navigation bar: leading way out, centred title, one trailing action. */
export function NavBar({ title, leading, action, solid = true }: { title?: string; leading?: ReactNode; action?: BarAction; solid?: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[{ paddingTop: insets.top, zIndex: 2, backgroundColor: solid ? c.bar : 'transparent', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: solid ? c.line : 'transparent' }, solid && glass]}>
      <View style={{ height: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>{leading}</View>
        <Txt v="headline" numberOfLines={1} accessibilityRole="none" aria-hidden={!title} style={{ maxWidth: '50%' }}>{title ?? ''}</Txt>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>{action ? <BarButton {...action} /> : null}</View>
      </View>
    </View>
  );
}

/** A page with a large title that shrinks into the bar while scrolling, as on iOS. */
export function Screen({ title, children, back = true, intro, action, footer }: {
  title: string; children: ReactNode; back?: boolean; intro?: string; action?: BarAction; footer?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [scrolled, setScrolled] = useState(false);
  const bar = back || action !== undefined;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {bar ? <NavBar title={scrolled ? title : undefined} solid={scrolled} leading={back ? <BackButton /> : null} action={action} /> : null}
      <ScrollView keyboardShouldPersistTaps="handled" scrollEventThrottle={32} onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 44)}
        contentContainerStyle={{ paddingTop: bar ? 4 : insets.top + 16, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, alignItems: 'center' }}>
        <View style={{ width: '100%', maxWidth: 620, gap: 22 }}>
          <View style={{ gap: 6, paddingHorizontal: 4 }}>
            <Txt v="large">{title}</Txt>
            {intro ? <Txt color={c.text2}>{intro}</Txt> : null}
          </View>
          {children}
        </View>
      </ScrollView>
      {footer ? <View style={{ alignItems: 'center', padding: 16, paddingBottom: insets.bottom + 16 }}><View style={{ width: '100%', maxWidth: 420, gap: 4 }}>{footer}</View></View> : null}
    </KeyboardAvoidingView>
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
            <Txt v="headline" center>{ask?.title}</Txt>
            {ask?.message ? <Txt v="small" center color={c.text}>{ask.message}</Txt> : null}
            <View style={{ gap: 8, marginTop: 12 }}>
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
  button: { borderRadius: 25, paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  shadow: { shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  lift: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  group: { borderRadius: 18, overflow: 'hidden' },
  row: { minHeight: 48, paddingHorizontal: 16, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 12 },
  segment: { flex: 1, minHeight: 40, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 320, borderRadius: 26, padding: 20, gap: 8 },
});
