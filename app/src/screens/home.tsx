import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../api/client';
import { useChildren, useNow, useOpenAlerts, useRefresh, useSession, useZones } from '../api/store';
import { Alert, Child, Point } from '../api/types';
import { countryOf } from '../lib/countries';
import { selectChild, useSelectedChild } from '../lib/selection';
import { clock, describe, describeAlert, freshness, isUrgent } from '../lib/status';
import { SafeMap } from '../map';
import { MapHandle, MapMarker } from '../map/types';
import { useNav } from '../nav/types';
import { Avatar, Button, Group, Icon, Loading, Notice, Row, Screen, toneColor, Txt, ui, useColors, useLayout } from '../ui';
import { Detent, Sheet } from '../ui/sheet';
import { ChildDetail } from './child';

export function ChildRow({ child, alerts, now, onPress, active, compact }: { child: Child; alerts: Alert[]; now: number; onPress: () => void; active?: boolean; compact?: boolean }) {
  const c = useColors();
  const st = describe(child, alerts, now);
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
      style={(s) => [ui.row, { borderRadius: 12 }, (s.pressed || active) && { backgroundColor: c.fill }]}>
      <Avatar name={child.name} color={child.color} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="headline">{child.name}</Txt>
        <Txt v="small" color={toneColor(c, st.tone)}>{st.title}</Txt>
        {st.detail && !compact ? <Txt v="small">{st.detail}</Txt> : null}
      </View>
    </Pressable>
  );
}

export function Home() {
  const c = useColors();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const phone = layout === 'phone';
  const { user, live } = useSession();
  const { data: children, failureReason, isError } = useChildren();
  const alerts = useOpenAlerts();
  const now = useNow();
  const refresh = useRefresh();
  const map = useRef<MapHandle>(null);
  const [height, setHeight] = useState(0);
  const [detent, setDetent] = useState<Detent>('medium');
  const picked = useSelectedChild();
  const only = children?.length === 1 ? children[0] : undefined;
  const selected = children?.find((x) => x.id === picked) ?? only ?? (layout === 'desktop' ? children?.[0] : undefined);
  const shown = selected ?? children?.find((x) => x.position);

  const markers = useMemo<MapMarker[]>(() => (children ?? []).filter((x) => x.position).map((x) => {
    const st = describe(x, alerts, now);
    const f = freshness(x, now);
    return {
      id: x.id, point: x.position!, letter: x.name.slice(0, 1).toUpperCase(), color: x.color, accuracyM: x.position!.accuracyM,
      label: `${x.name}. ${st.title}. ${st.detail}`, look: st.tone === 'danger' ? 'alert' : f === 'recent' ? 'normal' : 'old',
    };
  }), [children, alerts, now]);
  const zones = useZones(shown?.id ?? '', Boolean(shown)).data;
  const circles = useMemo(() => (zones ?? []).filter((z) => z.active).map((z) => ({ id: z.id, center: { lat: z.lat, lng: z.lng }, radiusM: z.radiusM, name: z.name })), [zones]);

  const last = useRef<{ id: string; point: Point }>(undefined);
  useEffect(() => {
    if (!shown?.position) return;
    const { id, position } = shown;
    if (last.current?.id === id) map.current?.follow(last.current.point, position);
    else map.current?.focus(position);
    last.current = { id, point: position };
  }, [shown?.id, shown?.position?.at]);
  const here = useRef<Point>(undefined);
  here.current = shown?.position ?? undefined;
  const center = () => here.current && map.current?.focus(here.current);
  // The child may have moved while another page covered the map.
  useFocusEffect(useCallback(() => {
    const t = setTimeout(center, 100);
    return () => clearTimeout(t);
  }, []));

  if (!children) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 20 }}>
        {failureReason ? <Notice tone="warn" icon="cloud-offline-outline" title={errorText(failureReason)} action={{ label: 'Réessayer', onPress: () => void refresh() }} /> : <Loading />}
      </View>
    );
  }
  if (!children.length) return <FirstSteps />;

  const urgent = alerts.filter(isUrgent);
  const banners = (
    <>
      {isError ? <Notice tone="warn" icon="cloud-offline-outline" title="Pas de connexion">Dernières informations reçues.</Notice> : null}
      {urgent.length ? (
        <Group>
          {urgent.map((a) => {
            const d = describeAlert(a);
            return <Row key={a.id} icon={d.icon} tone={d.tone} title={d.title} detail={`${clock(a.occurredAt)}. Ouvrir l’alerte`} onPress={() => nav.navigate('Alert', { alertId: a.id })} />;
          })}
        </Group>
      ) : null}
    </>
  );
  const header = selected ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10 }}>
      <Avatar name={selected.name} color={selected.color} size={48} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="title">{selected.name}</Txt>
        <Txt v="small" color={toneColor(c, describe(selected, alerts, now).tone)} style={{ fontWeight: '600' }}>{describe(selected, alerts, now).title}</Txt>
      </View>
      {children.length > 1 && layout !== 'desktop' ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Tous les enfants" onPress={() => selectChild(null)} hitSlop={8}
          style={(s) => [{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.5 }]}>
          <Icon name="close" size={20} />
        </Pressable>
      ) : null}
    </View>
  ) : <Txt v="title" style={{ paddingHorizontal: 16, paddingBottom: 6 }}>Enfants</Txt>;
  const body = selected ? <>{banners}<ChildDetail child={selected} /></> : (
    <>
      {banners}
      <Group>{children.map((x) => <ChildRow key={x.id} child={x} alerts={alerts} now={now} onPress={() => selectChild(x.id)} />)}</Group>
      <Group><Row action title="Ajouter un enfant" onPress={() => nav.navigate('AddChild')} /></Group>
    </>
  );
  const note = Platform.OS === 'web' ? <Txt v="small" center>Gardez cette page ouverte pour recevoir les alertes.</Txt> : null;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <SafeMap ref={map} style={phone ? { position: 'absolute', top: 0, left: 0, right: 0, height: Math.max(220, (detent === 'small' ? height - 116 : Math.floor(height * 0.48)) + 24) } : layout === 'tablet' ? { flex: 1, marginLeft: 344 } : { flex: 1 }}
        center={shown?.position ?? countryOf(user?.country).center} zoom={shown?.position ? 16 : 11} markers={markers} circles={circles} inset={phone ? 26 : 0}
        onMarkerPress={(id) => { selectChild(id); if (detent === 'small') setDetent('medium'); }} />
      {shown?.position ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Voir ${shown.name} sur la carte`} onPress={center}
          style={(s) => [ui.shadow, { position: 'absolute', top: insets.top + 12, right: 12, height: 44, borderRadius: 22, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.raised }, s.pressed && { opacity: 0.6 }]}>
          <Icon name="locate" size={20} color={c.accent} />
          <Txt color={c.accent}>{shown.name}</Txt>
        </Pressable>
      ) : null}
      {!live && !isError ? (
        <View style={[ui.shadow, { position: 'absolute', top: insets.top + 16, alignSelf: 'center', backgroundColor: c.raised, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 7 }]}>
          <Txt v="small">Connexion…</Txt>
        </View>
      ) : null}
      {phone ? (height ? <Sheet available={height} detent={detent} onDetent={setDetent} header={header}>{body}{note}</Sheet> : null) : (
        <View style={[ui.shadow, { position: 'absolute', backgroundColor: c.bg, overflow: 'hidden' }, layout === 'tablet' ? { top: 0, bottom: 0, left: 0, width: 344 } : { top: 14, left: 14, width: 330, maxHeight: height ? height - 28 : undefined, borderRadius: 22 }]}>
          <View style={{ paddingTop: 16 }}>{header}</View>
          <ScrollView contentContainerStyle={{ padding: 14, paddingTop: 6, gap: 18 }}>{body}{note}</ScrollView>
        </View>
      )}
    </View>
  );
}

function FirstSteps() {
  const nav = useNav();
  return (
    <Screen back={false} title="Ajoutez votre enfant" intro="Prenez la puce et sa boîte. Il y a trois étapes : son prénom, la puce, puis la maison."
      footer={<><Button label="Commencer" onPress={() => nav.navigate('AddChild')} /><Button label="J’ai reçu un code d’un parent" kind="plain" onPress={() => nav.navigate('Join')} /></>}>
      {null}
    </Screen>
  );
}
