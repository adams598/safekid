import { usePreventRemove } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../api/client';
import { useChild, useNow, useRefresh, useSession, useZones } from '../api/store';
import { Point, Zone, ZoneKind } from '../api/types';
import { countryOf } from '../lib/countries';
import { myPosition, searchAddress } from '../lib/geo';
import { freshness } from '../lib/status';
import { SafeMap } from '../map';
import { MapHandle, MapMarker, PLACE_COLOR } from '../map/types';
import { useNav, useParams } from '../nav/types';
import { BackButton, Button, Choice, Field, Group, Loading, Notice, Row, Screen, ToggleRow, Txt, useAction, useColors, useConfirm, useLayout } from '../ui';

const KINDS: { value: ZoneKind; label: string; name: string; icon: string }[] = [
  { value: 'home', label: 'Maison', name: 'Maison', icon: 'home-outline' },
  { value: 'school', label: 'École', name: 'École', icon: 'school-outline' },
  { value: 'family', label: 'Grands-parents', name: 'Grands-parents', icon: 'heart-outline' },
  { value: 'other', label: 'Autre', name: '', icon: 'location-outline' },
];
const SIZES = [{ value: 100, label: 'Petit (100 m)' }, { value: 150, label: 'Moyen (150 m)' }, { value: 300, label: 'Grand (300 m)' }, { value: 1000, label: 'Quartier (1 km)' }];

const alertsOf = (z: Zone) =>
  !z.active ? 'En pause : aucune alerte'
    : z.notifyExit && z.notifyEntry ? 'Alerte au départ et à l’arrivée'
      : z.notifyExit ? 'Alerte au départ' : z.notifyEntry ? 'Alerte à l’arrivée seulement' : 'Aucune alerte';

export function Places() {
  const { childId } = useParams<'Places'>();
  const child = useChild(childId);
  const zones = useZones(childId);
  const nav = useNav();
  const primary = child?.role === 'primary';
  const list = zones.data ?? [];
  return (
    <Screen title="Lieux sûrs" intro={`Vous êtes prévenu quand ${child?.name ?? 'votre enfant'} quitte un de ces lieux.`}>
      {zones.isPending ? <Loading /> : null}
      {zones.isError ? <Notice tone="warn" icon="cloud-offline-outline" title={errorText(zones.error)} action={{ label: 'Réessayer', onPress: () => void zones.refetch() }} /> : null}
      {list.length ? (
        <Group>
          {list.map((z) => (
            <Row key={z.id} icon={KINDS.find((k) => k.value === z.kind)?.icon} tone="ok" title={z.name}
              detail={alertsOf(z)}
              onPress={primary ? () => nav.navigate('Place', { childId, zoneId: z.id }) : undefined} />
          ))}
        </Group>
      ) : zones.data ? <Notice icon="home-outline" title="Aucun lieu pour le moment">Commencez par la maison ou l’école.</Notice> : null}
      {primary ? <Button label="Ajouter un lieu" icon="add" onPress={() => nav.navigate('Place', { childId })} />
        : <Txt v="small">Seul le responsable de l’enfant peut changer les lieux.</Txt>}
    </Screen>
  );
}

export function Place() {
  const { childId, zoneId } = useParams<'Place'>();
  const zones = useZones(childId);
  const child = useChild(childId);
  if (!child || (zoneId && zones.isPending)) return <Screen title="Lieu sûr"><Loading /></Screen>;
  const zone = zones.data?.find((z) => z.id === zoneId);
  if (zoneId && !zone) return <Screen title="Lieu sûr"><Notice title="Ce lieu n’existe plus." /></Screen>;
  return <PlaceEditor key={zone?.id ?? 'new'} zone={zone} />;
}

function PlaceEditor({ zone }: { zone?: Zone }) {
  const { childId, first } = useParams<'Place'>();
  const child = useChild(childId)!;
  const { user } = useSession();
  const nav = useNav();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const wide = useLayout() !== 'phone';
  const now = useNow();
  const refresh = useRefresh();
  const confirm = useConfirm();
  const map = useRef<MapHandle>(null);
  const save = useAction(errorText);
  const [finding, setFinding] = useState<'me' | 'address'>();
  const [help, setHelp] = useState<string>();
  const [kind, setKind] = useState<ZoneKind>(zone?.kind ?? 'home');
  const [name, setName] = useState(zone?.name ?? 'Maison');
  const [point, setPoint] = useState<Point | null>(zone ? { lat: zone.lat, lng: zone.lng } : null);
  const [radiusM, setRadius] = useState(zone?.radiusM ?? 150);
  const [notifyExit, setExit] = useState(zone?.notifyExit ?? true);
  const [notifyEntry, setEntry] = useState(zone?.notifyEntry ?? false);
  const [active, setActive] = useState(zone?.active ?? true);
  const [address, setAddress] = useState('');

  const zoomFor = (r: number) => (r > 500 ? 13 : 15);
  const put = (p: Point) => {
    setPoint(p);
    setHelp(undefined);
    map.current?.focus(p, zoomFor(radiusM));
  };
  const useMine = async () => {
    setFinding('me');
    const p = await myPosition();
    setFinding(undefined);
    if (p) put(p);
    else setHelp('Votre position n’est pas disponible. Autorisez la localisation, ou touchez la carte.');
  };
  const search = async () => {
    if (!address.trim()) return;
    setFinding('address');
    try {
      const p = await searchAddress(`${address}, ${countryOf(user?.country).name}`);
      if (p) put(p);
      else setHelp('Adresse introuvable. Essayez avec le nom du quartier, ou touchez la carte.');
    } catch {
      setHelp('La recherche d’adresse ne répond pas. Touchez la carte pour choisir le lieu.');
    } finally {
      setFinding(undefined);
    }
  };
  const [leave, setLeave] = useState(false);
  const draft = JSON.stringify([kind, name, point, radiusM, notifyExit, notifyEntry, active]);
  const [initial] = useState(draft);
  usePreventRemove(draft !== initial && !leave, ({ data }) => {
    void confirm({ title: 'Quitter sans enregistrer ?', message: 'Vos changements sur ce lieu seront perdus.', confirm: 'Quitter', cancel: 'Continuer ici' })
      .then((ok) => ok && (nav as any).dispatch(data.action));
  });
  useEffect(() => {
    if (!leave) return;
    if (first || !nav.canGoBack()) nav.reset({ index: 0, routes: [{ name: 'Main' }] });
    else nav.goBack();
  }, [leave]);
  const submit = () => save.run(async () => {
    const body = { name: name.trim(), kind, ...point, radiusM, notifyExit, notifyEntry, active };
    if (zone) await api('PATCH', `/children/${childId}/zones/${zone.id}`, body);
    else await api('POST', `/children/${childId}/zones`, body);
    await refresh();
    setLeave(true);
  });
  const remove = async () => {
    const ok = await confirm({ title: `Supprimer « ${zone!.name} » ?`, message: `Vous ne serez plus prévenu quand ${child.name} quitte ce lieu.`, confirm: 'Supprimer ce lieu', danger: true });
    if (ok) await save.run(async () => { await api('DELETE', `/children/${childId}/zones/${zone!.id}`); await refresh(); setLeave(true); });
  };

  const zones = useZones(childId).data;
  const circles = useMemo(() => [
    ...(zones ?? []).filter((z) => z.id !== zone?.id).map((z) => ({ id: z.id, center: { lat: z.lat, lng: z.lng }, radiusM: z.radiusM, name: z.name })),
    ...(point ? [{ id: 'z', center: point, radiusM }] : []),
  ], [zones, zone?.id, point, radiusM]);
  const markers = useMemo<MapMarker[]>(() => [
    ...(point ? [{ id: 'z', point, letter: '', label: name || 'Lieu', color: PLACE_COLOR, look: 'me' as const }] : []),
    ...(child.position ? [{ id: 'c', point: child.position, letter: child.name.slice(0, 1), label: child.name, color: child.color, look: 'old' as const }] : []),
  ], [point, name, child.position, child.name, child.color]);
  const sizes = SIZES.some((s) => s.value === radiusM) ? SIZES : [...SIZES, { value: radiusM, label: `${radiusM} m` }];

  const mapPart = (
    <View style={wide ? { flex: 1 } : { height: '32%' }}>
      <SafeMap ref={map} style={{ flex: 1 }} center={point ?? child.position ?? countryOf(user?.country).center} zoom={point || child.position ? zoomFor(radiusM) : 12}
        circles={circles} markers={markers} onPress={(p) => { setPoint(p); setHelp(undefined); }}
        onMarkerPress={(id) => { if (id === 'c' && child.position) { setPoint({ lat: child.position.lat, lng: child.position.lng }); setHelp(undefined); } }} />
      <View style={{ position: 'absolute', top: insets.top + 10, left: 12 }}><BackButton raised /></View>
    </View>
  );
  const form = (
    <View style={wide ? { width: 420 } : { flex: 1 }}>
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: wide ? insets.top + 24 : 20, paddingBottom: 24, gap: 18 }}>
      <View style={{ gap: 4 }}>
        <Txt v="title">{zone ? zone.name : 'Ajouter un lieu sûr'}</Txt>
        {first ? <Txt color={c.text2}>Étape 3 sur 3</Txt> : null}
      </View>
      <View style={{ gap: 8 }}>
        <Txt v="headline">Quel lieu ?</Txt>
        <Choice label="Quel lieu ?" options={KINDS} value={kind} onChange={(k) => {
          if (KINDS.some((x) => x.name === name) || !name) setName(KINDS.find((x) => x.value === k)!.name);
          setKind(k);
        }} />
      </View>
      <View style={{ gap: 10 }}>
        <Txt v="headline">Où est ce lieu ?</Txt>
        {point ? <Notice tone="ok" icon="checkmark-circle" title="Lieu placé sur la carte">Touchez la carte pour le déplacer.</Notice> : <Txt>Touchez la carte à l’endroit du lieu, ou :</Txt>}
        <Button label="Je suis dans ce lieu" icon="locate" kind="secondary" busy={finding === 'me'} onPress={() => void useMine()} />
        {child.position && freshness(child, now) === 'recent' ? <Button label={`${child.name} est dans ce lieu`} icon="person" kind="secondary" onPress={() => put(child.position!)} /> : null}
        <Field label="Chercher une adresse" value={address} onChangeText={setAddress} placeholder="Rue ou quartier, ville" returnKeyType="search" onSubmitEditing={() => void search()} />
        <Button label="Chercher" icon="search" kind="secondary" busy={finding === 'address'} disabled={!address.trim()} onPress={() => void search()} />
        {help ? <Notice tone="warn" icon="information-circle" title={help} /> : null}
      </View>
      <Field label="Nom du lieu" value={name} onChangeText={setName} maxLength={40} selectTextOnFocus placeholder="Par exemple : Chez Mamie" />
      <View style={{ gap: 8 }}>
        <Txt v="headline">Taille du lieu</Txt>
        <Txt v="small">C’est le cercle vert sur la carte. Trop petit, il peut donner de fausses alertes.</Txt>
        <Choice label="Taille du lieu" options={sizes} value={radiusM} onChange={(r) => { setRadius(r); if (point) map.current?.focus(point, zoomFor(r)); }} />
      </View>
      <Group>
        <ToggleRow title={`Me prévenir quand ${child.name} part`} value={notifyExit} onChange={setExit} />
        <ToggleRow title={`Me prévenir quand ${child.name} arrive`} value={notifyEntry} onChange={setEntry} />
        {zone ? <ToggleRow title="Lieu actif" detail="Éteignez-le pour faire une pause, pendant les vacances par exemple." value={active} onChange={setActive} /> : null}
      </Group>
      {zone ? <Group><Row icon="trash-outline" danger title="Supprimer ce lieu" onPress={() => void remove()} /></Group> : null}
    </ScrollView>
    <View style={{ padding: 16, paddingBottom: insets.bottom + 12, gap: 8, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.surface }}>
      {save.error ? <Notice tone="danger" icon="alert-circle" title={save.error} /> : null}
      {!point ? <Txt v="small" center>Placez d’abord le lieu sur la carte.</Txt> : null}
      <Button label="Enregistrer" busy={save.busy} disabled={!point || !name.trim()} onPress={() => void submit()} />
      {first ? <Button label="Plus tard" kind="plain" onPress={() => nav.reset({ index: 0, routes: [{ name: 'Main' }] })} /> : null}
    </View>
    </View>
  );
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: c.bg }}>
      {wide ? <>{form}{mapPart}</> : <>{mapPart}{form}</>}
    </KeyboardAvoidingView>
  );
}
