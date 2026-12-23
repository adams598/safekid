import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import { Vibration, View } from 'react-native';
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
import { Account, DeleteAccount, Devices, Password, Settings } from '../screens/settings';
import { Icon, Loading, useColors, useLayout, webFont } from '../ui';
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
      Alert: 'alerte/:alertId', Join: 'invitation', Account: 'compte', Password: 'mot-de-passe', Devices: 'appareils', DeleteAccount: 'supprimer-compte',
    },
  },
};

function Main() {
  const c = useColors();
  const layout = useLayout();
  const side = layout !== 'phone';
  const open = useOpenAlerts().length;
  const icon = (name: string) => ({ color, focused }: { color: string; focused: boolean }) => <Icon name={focused ? name : `${name}-outline`} size={26} color={color} />;
  return (
    <Tabs.Navigator screenOptions={{
      headerShown: false, animation: 'fade', tabBarPosition: side ? 'left' : 'bottom', tabBarVariant: layout === 'tablet' ? 'material' : 'uikit',
      tabBarLabelPosition: layout === 'desktop' ? 'beside-icon' : 'below-icon',
      tabBarActiveTintColor: c.accent, tabBarInactiveTintColor: c.text2, tabBarActiveBackgroundColor: side ? c.accentSoft : 'transparent',
      tabBarLabelStyle: [webFont, { fontSize: layout === 'desktop' ? 17 : 13, fontWeight: '600' }],
      tabBarStyle: [{ backgroundColor: c.surface, borderColor: c.line }, side ? { width: layout === 'desktop' ? 220 : 112, minWidth: 0 } : { minHeight: 64 }],
    }}>
      <Tabs.Screen name="Map" component={Home} options={{ title: 'Carte', tabBarIcon: icon('map') }} />
      <Tabs.Screen name="Alerts" component={Alerts} options={{ title: 'Alertes', tabBarIcon: icon('notifications'), tabBarBadge: open || undefined, tabBarBadgeStyle: { backgroundColor: c.danger, color: c.onFill } }} />
      <Tabs.Screen name="Settings" component={Settings} options={{ title: 'Réglages', tabBarIcon: icon('settings') }} />
    </Tabs.Navigator>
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
    <NavigationContainer ref={ref} theme={theme} linking={linking as never} onReady={() => setReady(true)} documentTitle={{ formatter: () => 'SafeKid' }}>
      {status === 'in' ? <AlertWatcher ready={ready} /> : null}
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
            <Stack.Screen name="Devices" component={Devices} />
            <Stack.Screen name="DeleteAccount" component={DeleteAccount} />
          </Stack.Group>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
