import { BottomTabBarProps, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChildren, useNow, useOpenAlerts, useSession } from '../api/store';
import { attention } from '../lib/attention';
import { enablePush, onPushOpened } from '../lib/push';
import { selectChild, useSelectedChild } from '../lib/selection';
import { describeAlert, isUrgent } from '../lib/status';
import { AlertDetail, Alerts } from '../screens/alerts';
import { Forgot, Login, Register, Welcome } from '../screens/auth';
import { AddChild, Chip } from '../screens/child';
import { Family, Join } from '../screens/family';
import { Guide } from '../screens/guide';
import { ChildRow, Home } from '../screens/home';
import { Place, Places } from '../screens/places';
import { ReportScreen } from '../screens/report';
import { Account, DeleteAccount, Devices, Password, Privacy, Settings } from '../screens/settings';
import { glass, Icon, Loading, Txt, ui, useColors, useLayout, webFont } from '../ui';
import { Routes } from './types';

const Stack = createNativeStackNavigator<Routes>();
const Tabs = createBottomTabNavigator();
const ref = createNavigationContainerRef<Routes>();

const linking = {
  prefixes: ['safekid://'],
  config: {
    screens: {
      Welcome: 'bienvenue', Login: 'connexion', Register: 'inscription', Forgot: 'mot-de-passe-oublie',
      Main: { path: '', screens: { Map: '', Alerts: 'alertes', Settings: 'reglages' } },
      AddChild: 'ajouter-enfant', Chip: 'enfant/:childId/puce', Places: 'enfant/:childId/lieux',
      Place: 'enfant/:childId/lieu/:zoneId?', Family: 'enfant/:childId/famille', Report: 'enfant/:childId/rapport', Guide: 'enfant/:childId/rejoindre',
      Alert: 'alerte/:alertId', Join: 'invitation', Account: 'compte', Password: 'mot-de-passe', Privacy: 'vie-privee', Devices: 'appareils', DeleteAccount: 'supprimer-compte',
    },
  },
};

const MENU = [
  { screen: 'Map', title: 'Carte', icon: 'map' },
  { screen: 'Alerts', title: 'Alertes', icon: 'notifications' },
  { screen: 'Settings', title: 'Réglages', icon: 'settings' },
] as const;
const tabIcon = (name: string) => ({ color, focused }: { color: string; focused: boolean }) => <Icon name={focused ? name : `${name}-outline`} size={26} color={color} />;

/** iPad portrait: tabs on top, as iPadOS does. */
function TopTabs({ state, navigation }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const open = useOpenAlerts().length;
  return (
    <View style={[{ paddingTop: insets.top + 8, paddingBottom: 8, alignItems: 'center', backgroundColor: c.bar, borderBottomWidth: 1, borderBottomColor: c.line }, glass]}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.fill, borderRadius: 22, padding: 3 }}>
        {MENU.map((m, i) => (
          <Pressable key={m.screen} accessibilityRole="tab" accessibilityState={{ selected: state.index === i }} aria-selected={state.index === i} onPress={() => navigation.navigate(m.screen)}
            style={[{ minHeight: 40, justifyContent: 'center', borderRadius: 20, paddingHorizontal: 22 }, state.index === i && [ui.lift, { backgroundColor: c.dark ? '#636366' : '#FFFFFF' }]]}>
            <Txt v="small" color={c.text} style={{ fontWeight: '600' }}>{m.title}{m.screen === 'Alerts' && open ? ` (${open})` : ''}</Txt>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Main() {
  const c = useColors();
  const layout = useLayout();
  const open = useOpenAlerts().length;
  return (
    <Tabs.Navigator {...(layout === 'tablet' ? { tabBar: (p: BottomTabBarProps) => <TopTabs {...p} /> } : null)} screenOptions={{
      headerShown: false, tabBarPosition: layout === 'tablet' ? 'top' : 'bottom', tabBarLabelPosition: 'below-icon', tabBarActiveTintColor: c.accent, tabBarInactiveTintColor: c.text2,
      tabBarLabelStyle: [webFont, { fontSize: 12, fontWeight: '500' }],
      tabBarStyle: layout === 'desktop' ? { display: 'none' } : { backgroundColor: c.surface, borderTopColor: c.line, minHeight: 58 },
    }}>
      <Tabs.Screen name="Map" component={Home} options={{ title: 'Carte', tabBarIcon: tabIcon('map') }} />
      <Tabs.Screen name="Alerts" component={Alerts} options={{ title: 'Alertes', tabBarIcon: tabIcon('notifications'), tabBarBadge: open || undefined, tabBarBadgeStyle: { backgroundColor: '#D70015', color: '#FFFFFF' } }} />
      <Tabs.Screen name="Settings" component={Settings} options={{ title: 'Réglages', tabBarIcon: tabIcon('settings') }} />
    </Tabs.Navigator>
  );
}

/** Mac and iPad landscape: sections and children always at hand. */
function Sidebar({ current }: { current?: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const alerts = useOpenAlerts();
  const now = useNow();
  const { data: children } = useChildren();
  const picked = useSelectedChild();
  const go = (screen: (typeof MENU)[number]['screen']) => ref.reset({ index: 0, routes: [{ name: 'Main', params: { screen } }] });
  const active = children?.find((x) => x.id === picked)?.id ?? children?.[0]?.id;
  return (
    <ScrollView style={{ width: 256, flexGrow: 0, backgroundColor: c.dark ? '#1C1C1E' : '#F7F7FA', borderRightWidth: 1, borderRightColor: c.line }}
      contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 10, paddingBottom: 14, gap: 2 }}>
      {MENU.map((m) => {
        const on = current === m.screen;
        return (
          <Pressable key={m.screen} accessibilityRole="menuitem" accessibilityState={{ selected: on }} accessibilityLabel={m.title} onPress={() => go(m.screen)}
            style={(s) => ({ minHeight: 40, borderRadius: 10, paddingHorizontal: 10, gap: 10, alignItems: 'center', flexDirection: 'row', backgroundColor: on || s.pressed ? c.fill : 'transparent' })}>
            <Icon name={`${m.icon}-outline`} size={20} color={c.accent} />
            <Txt style={{ flex: 1 }}>{m.title}</Txt>
            {m.screen === 'Alerts' && alerts.length ? <Txt color={c.danger} style={{ fontWeight: '600' }}>{alerts.length}</Txt> : null}
          </Pressable>
        );
      })}
      {children?.length ? <Txt v="small" style={{ fontWeight: '600', paddingHorizontal: 10, paddingTop: 20, paddingBottom: 4 }}>Enfants</Txt> : null}
      {children?.map((x) => <ChildRow compact key={x.id} child={x} alerts={alerts} now={now} active={current === 'Map' && x.id === active} onPress={() => { selectChild(x.id); if (current !== 'Map') go('Map'); }} />)}
      {children?.length ? (
        <Pressable accessibilityRole="button" onPress={() => ref.navigate('AddChild')} style={(s) => ({ minHeight: 40, justifyContent: 'center', paddingHorizontal: 10, opacity: s.pressed ? 0.5 : 1 })}>
          <Txt color={c.accent}>Ajouter un enfant</Txt>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

/** Opens each new urgent alert by itself and keeps ringing until the person says they saw it. */
function AlertWatcher({ ready }: { ready: boolean }) {
  const { data: children } = useChildren();
  const alerts = useOpenAlerts();
  const [shown] = useState(() => new Set<string>());
  const muted = new Set((children ?? []).filter((x) => !x.receivesAlerts).map((x) => x.id));
  const waiting = alerts.filter((a) => isUrgent(a) && !a.seen && !muted.has(a.childId));
  const key = waiting.map((a) => a.id).join();
  useEffect(() => {
    if (!ready || !waiting.length) return;
    const fresh = waiting.find((a) => !shown.has(a.id));
    waiting.forEach((a) => shown.add(a.id));
    if (fresh && ref.isReady()) ref.navigate('Alert', { alertId: fresh.id });
    const ring = () => {
      attention();
      Vibration.vibrate(400);
    };
    ring();
    const t = setInterval(ring, 5000);
    return () => clearInterval(t);
  }, [key, ready]);
  const first = waiting[0];
  useEffect(() => {
    if (typeof document === 'undefined' || !first) return;
    const before = document.title;
    document.title = `⚠ ${describeAlert(first).title}`;
    return () => void (document.title = before);
  }, [first?.id]);
  return null;
}

export function Navigation() {
  const c = useColors();
  const { status } = useSession();
  const [ready, setReady] = useState(false);
  const [current, setCurrent] = useState<string>();
  const side = useLayout() === 'desktop';
  const track = () => setCurrent(ref.getCurrentRoute()?.name);
  const theme = useMemo(() => {
    const base = c.dark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: c.bg, card: c.surface, text: c.text, border: c.line, primary: c.accent } };
  }, [c]);
  useEffect(() => {
    if (status !== 'in' || !ready) return;
    void enablePush();
    return onPushOpened((alertId) => ref.isReady() && ref.navigate('Alert', { alertId }));
  }, [status, ready]);
  if (status === 'loading') return <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}><Loading /></View>;
  return (
    <NavigationContainer ref={ref} theme={theme} linking={linking as never} onReady={() => { setReady(true); track(); }} onStateChange={track} documentTitle={{ formatter: () => 'SafeKid' }}>
      {status === 'in' ? <AlertWatcher ready={ready} /> : null}
      <View style={{ flex: 1, flexDirection: 'row' }}>
      {side && status === 'in' ? <Sidebar current={current} /> : null}
      <View style={{ flex: 1 }}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {status === 'out' ? (
          <Stack.Group>
            <Stack.Screen name="Welcome" component={Welcome} />
            <Stack.Screen name="Login" component={Login} />
            <Stack.Screen name="Register" component={Register} />
            <Stack.Screen name="Forgot" component={Forgot} />
          </Stack.Group>
        ) : (
          <Stack.Group>
            <Stack.Screen name="Main" component={Main} />
            <Stack.Screen name="AddChild" component={AddChild} />
            <Stack.Screen name="Chip" component={Chip} />
            <Stack.Screen name="Places" component={Places} />
            <Stack.Screen name="Place" component={Place} />
            <Stack.Screen name="Family" component={Family} />
            <Stack.Screen name="Report" component={ReportScreen} />
            <Stack.Screen name="Guide" component={Guide} />
            <Stack.Screen name="Alert" component={AlertDetail} />
            <Stack.Screen name="Join" component={Join} />
            <Stack.Screen name="Account" component={Account} />
            <Stack.Screen name="Password" component={Password} />
            <Stack.Screen name="Privacy" component={Privacy} />
            <Stack.Screen name="Devices" component={Devices} />
            <Stack.Screen name="DeleteAccount" component={DeleteAccount} />
          </Stack.Group>
        )}
      </Stack.Navigator>
      </View>
      </View>
    </NavigationContainer>
  );
}
