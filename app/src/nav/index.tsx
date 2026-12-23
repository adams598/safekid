import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChildren, useOpenAlerts, useSession } from '../api/store';
import { attention } from '../lib/attention';
import { enablePush, onPushOpened } from '../lib/push';
import { describeAlert, isUrgent } from '../lib/status';
import { AlertDetail, Alerts } from '../screens/alerts';
import { Forgot, Login, Register, Welcome } from '../screens/auth';
import { AddChild, Chip, ChildScreen } from '../screens/child';
import { Family, Join } from '../screens/family';
import { Guide } from '../screens/guide';
import { Home } from '../screens/home';
import { Place, Places } from '../screens/places';
import { ReportScreen } from '../screens/report';
import { Account, DeleteAccount, Devices, Password, Privacy, Settings } from '../screens/settings';
import { Icon, Loading, Txt, useColors, useLayout, webFont } from '../ui';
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
      AddChild: 'ajouter-enfant', Child: 'enfant/:childId', Chip: 'enfant/:childId/puce', Places: 'enfant/:childId/lieux',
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

function Main() {
  const c = useColors();
  const side = useLayout() !== 'phone';
  const open = useOpenAlerts().length;
  return (
    <Tabs.Navigator screenOptions={{
      headerShown: false, animation: 'fade', tabBarLabelPosition: 'below-icon', tabBarActiveTintColor: c.accent, tabBarInactiveTintColor: c.text2,
      tabBarLabelStyle: [webFont, { fontSize: 13, fontWeight: '600' }],
      tabBarStyle: side ? { display: 'none' } : { backgroundColor: c.surface, borderColor: c.line, minHeight: 64 },
    }}>
      <Tabs.Screen name="Map" component={Home} options={{ title: 'Carte', tabBarIcon: tabIcon('map') }} />
      <Tabs.Screen name="Alerts" component={Alerts} options={{ title: 'Alertes', tabBarIcon: tabIcon('notifications'), tabBarBadge: open || undefined, tabBarBadgeStyle: { backgroundColor: c.danger, color: c.onFill } }} />
      <Tabs.Screen name="Settings" component={Settings} options={{ title: 'Réglages', tabBarIcon: tabIcon('settings') }} />
    </Tabs.Navigator>
  );
}

/** On tablets and computers the menu stays visible beside every page. */
function SideMenu({ current }: { current?: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const desktop = useLayout() === 'desktop';
  const open = useOpenAlerts().length;
  return (
    <View accessibilityRole="menu" style={{ width: desktop ? 210 : 104, paddingTop: insets.top + 16, paddingHorizontal: 8, gap: 6, backgroundColor: c.surface, borderRightWidth: 1, borderRightColor: c.line }}>
      {MENU.map((m) => {
        const on = current === m.screen;
        const color = on ? c.accent : c.text2;
        const badge = m.screen === 'Alerts' && open > 0;
        return (
          <Pressable key={m.screen} accessibilityRole="menuitem" accessibilityState={{ selected: on }} accessibilityLabel={badge ? `${m.title}, ${open} en cours` : m.title}
            onPress={() => ref.reset({ index: 0, routes: [{ name: 'Main', params: { screen: m.screen } }] })}
            style={({ pressed }) => ({ minHeight: 52, borderRadius: 14, paddingVertical: 10, paddingHorizontal: desktop ? 14 : 4, gap: desktop ? 12 : 4, alignItems: 'center', flexDirection: desktop ? 'row' : 'column', backgroundColor: on ? c.accentSoft : 'transparent', opacity: pressed ? 0.6 : 1 })}>
            <Icon name={on ? m.icon : `${m.icon}-outline`} size={26} color={color} />
            <Txt v={desktop ? 'headline' : 'small'} color={color} style={{ fontWeight: '600' }}>{m.title}</Txt>
            {badge ? <View style={{ minWidth: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: c.danger, position: desktop ? 'relative' : 'absolute', top: desktop ? 0 : 4, right: desktop ? 0 : 12 }}><Txt v="small" center color={c.onFill}>{open}</Txt></View> : null}
          </Pressable>
        );
      })}
    </View>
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
  const side = useLayout() !== 'phone';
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
      {side && status === 'in' ? <SideMenu current={current} /> : null}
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
            <Stack.Screen name="Child" component={ChildScreen} />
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
