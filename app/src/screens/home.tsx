import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../api/client';
import { useChildren, useNow, useOpenAlerts, useRefresh, useSession } from '../api/store';
import { Child } from '../api/types';
import { countryOf } from '../lib/countries';
import { addressOf } from '../lib/geo';
import { clock, describe, describeAlert, freshness, isUrgent } from '../lib/status';
import { SafeMap } from '../map';
import { MapHandle, MapMarker } from '../map/types';
import { useNav } from '../nav/types';
import { Avatar, Button, Icon, IconButton, Loading, Notice, toneColors, Txt, ui, useColors, useLayout } from '../ui';

export function Home() {
  const c = useColors();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const wide = useLayout() !== 'phone';
  const { user, live } = useSession();
  const { data: children, failureReason, isError } = useChildren();
  const alerts = useOpenAlerts();
  const now = useNow();
  const refresh = useRefresh();
  const map = useRef<MapHandle>(null);
  const [picked, setPicked] = useState<string>();
  const selected = children?.find((x) => x.id === picked) ?? children?.[0];

  const markers = useMemo<MapMarker[]>(() => (children ?? []).filter((x) => x.position).map((x) => {
    const st = describe(x, alerts, now);
    const f = freshness(x, now);
    return {
      id: x.id, point: x.position!, letter: x.name.slice(0, 1).toUpperCase(), color: x.color, accuracyM: x.position!.accuracyM,
      label: `${x.name}. ${st.title}. ${st.detail}`, look: st.tone === 'danger' ? 'alert' : f === 'recent' ? 'normal' : 'old',
    };
  }), [children, alerts, now]);

  const select = (id: string) => {
    setPicked(id);
    const p = children?.find((x) => x.id === id)?.position;
    if (p) map.current?.focus(p);
  };
  const hadPosition = useRef(false);
  useEffect(() => {
    if (!selected?.position || hadPosition.current) return;
    hadPosition.current = true;
    map.current?.focus(selected.position);
  }, [selected?.position]);

  if (!children) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 20 }}>
        {failureReason ? <Notice tone="warn" icon="cloud-offline-outline" title={errorText(failureReason)} action={{ label: 'Réessayer', onPress: () => void refresh() }} /> : <Loading />}
      </View>
    );
  }
  if (!children.length) return <FirstSteps name={user?.fullName ?? ''} />;

  const urgent = alerts.filter(isUrgent);
  const panel = (
    <ScrollView style={wide ? { width: 370, flexGrow: 0, backgroundColor: c.bg } : { maxHeight: '56%', flexGrow: 0, backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingTop: wide ? insets.top + 20 : 16, paddingBottom: 24 }}>
      {isError ? <Notice tone="warn" icon="cloud-offline-outline" title="Pas de connexion">Vous voyez les dernières informations reçues.</Notice> : null}
      {urgent.map((a) => {
        const d = describeAlert(a);
        return (
          <Notice key={a.id} tone={d.tone} icon={d.icon} title={d.title} action={{ label: 'Ouvrir l’alerte', onPress: () => nav.navigate('Alert', { alertId: a.id }) }}>
            {`À ${clock(a.occurredAt)}`}
          </Notice>
        );
      })}
      {children.map((x) => <ChildCard key={x.id} child={x} now={now} open={x.id === selected?.id} onPress={() => select(x.id)} />)}
      <Button label="Ajouter un enfant" icon="add" kind="plain" onPress={() => nav.navigate('AddChild')} />
    </ScrollView>
  );
  const mapView = (
    <View style={{ flex: 1, minHeight: 200 }}>
      <SafeMap ref={map} style={{ flex: 1 }} center={selected?.position ?? countryOf(user?.country).center} zoom={selected?.position ? 16 : 11}
        markers={markers} onMarkerPress={select} />
      {selected?.position ? (
        <View style={{ position: 'absolute', top: insets.top + 12, right: 12 }}>
          <IconButton raised icon="locate" label={`Recentrer sur ${selected.name}`} onPress={() => select(selected.id)} />
        </View>
      ) : null}
      {!live && !isError ? (
        <View style={[ui.shadow, { position: 'absolute', top: insets.top + 14, left: 12, backgroundColor: c.surface, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 }]}>
          <Txt v="small">Connexion en cours…</Txt>
        </View>
      ) : null}
    </View>
  );
  return <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: c.bg }}>{wide ? <>{panel}{mapView}</> : <>{mapView}{panel}</>}</View>;
}

function ChildCard({ child, now, open, onPress }: { child: Child; now: number; open: boolean; onPress: () => void }) {
  const c = useColors();
  const nav = useNav();
  const alerts = useOpenAlerts();
  const st = describe(child, alerts, now);
  const tone = toneColors(c, st.tone);
  const [address, setAddress] = useState<string | null>(null);
  const lat = child.position?.lat.toFixed(3);
  const lng = child.position?.lng.toFixed(3);
  useEffect(() => {
    if (!open || !lat || !lng) return;
    let current = true;
    void addressOf({ lat: Number(lat), lng: Number(lng) }).then((a) => current && setAddress(a));
    return () => void (current = false);
  }, [open, lat, lng]);
  const battery = child.device?.battery;
  const primary = child.role === 'primary';
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: 18, borderWidth: 2, borderColor: open ? c.accent : 'transparent' }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onPress} style={{ flexDirection: 'row', gap: 14, padding: 14, alignItems: 'center' }}>
        <Avatar name={child.name} color={child.color} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Txt v="title">{child.name}</Txt>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Icon name={st.icon} size={20} color={tone.fg} />
            <Txt v="headline" color={tone.fg} style={{ flex: 1 }}>{st.title}</Txt>
          </View>
          {st.detail ? <Txt v="small">{st.detail}</Txt> : null}
          {open && address ? <Txt v="small">Près de {address}</Txt> : null}
          {battery !== null && battery !== undefined ? <Txt v="small" color={battery <= 20 ? c.warn : undefined}>Batterie de la puce : {battery} %{battery <= 20 ? ', à recharger' : ''}</Txt> : null}
        </View>
      </Pressable>
      {open ? (
        <View style={{ padding: 14, paddingTop: 0, gap: 8 }}>
          {!child.device && primary ? <Button label="Ajouter sa puce" icon="radio-outline" onPress={() => nav.navigate('Chip', { childId: child.id })} /> : null}
          {child.device && !child.zoneCount && primary ? <Button label="Ajouter un lieu sûr" icon="home-outline" onPress={() => nav.navigate('Place', { childId: child.id })} /> : null}
          {child.position ? <Button label={`Rejoindre ${child.name}`} icon="navigate" kind={child.zoneCount || !primary ? 'primary' : 'secondary'} onPress={() => nav.navigate('Guide', { childId: child.id })} /> : null}
          <Button label="Lieux, famille et rapports" kind="secondary" onPress={() => nav.navigate('Child', { childId: child.id })} />
        </View>
      ) : null}
    </View>
  );
}

function FirstSteps({ name }: { name: string }) {
  const c = useColors();
  const nav = useNav();
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
      <View style={{ width: '100%', maxWidth: 440, gap: 20 }}>
        <Txt v="large">Bonjour {name.split(' ')[0]}</Txt>
        <Txt color={c.text2}>Que voulez-vous faire ?</Txt>
        <Button label="Ajouter mon enfant" icon="person-add" onPress={() => nav.navigate('AddChild')} />
        <Txt v="small" center>Vous avez la puce en main.</Txt>
        <Button label="J’ai reçu un code" icon="mail-open-outline" kind="secondary" onPress={() => nav.navigate('Join')} />
        <Txt v="small" center>Un parent vous a invité à suivre son enfant.</Txt>
      </View>
    </ScrollView>
  );
}
