import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError, errorText } from '../api/client';
import { useChild, useNow } from '../api/store';
import { Point, Route } from '../api/types';
import { canLocate, metersBetween, myPosition } from '../lib/geo';
import { decodePolyline } from '../lib/polyline';
import { ago, distanceText, durationText, freshness } from '../lib/status';
import { SafeMap } from '../map';
import { MapHandle, MapMarker } from '../map/types';
import { useParams } from '../nav/types';
import { BackButton, Button, Choice, Group, Loading, NavBar, Notice, Row, Screen, Txt, useColors, useLayout } from '../ui';

const STEP_ICON: Record<string, string> = { LEFT: 'arrow-back', RIGHT: 'arrow-forward' };
const stepIcon = (m: string) => Object.entries(STEP_ICON).find(([k]) => m.includes(k))?.[1] ?? 'arrow-up';

let lastMode: 'walk' | 'drive' = 'walk';

export function Guide() {
  const { childId } = useParams<'Guide'>();
  const child = useChild(childId);
  const c = useColors();
  const insets = useSafeAreaInsets();
  const wide = useLayout() !== 'phone';
  const now = useNow();
  const map = useRef<MapHandle>(null);
  const [mode, setMode] = useState(lastMode);
  const [me, setMe] = useState<Point | null>();
  const [route, setRoute] = useState<Route>();
  const [problem, setProblem] = useState<string>();
  const [target, setTarget] = useState<Point>();

  const locate = () => {
    setMe(undefined);
    void myPosition().then(setMe);
  };
  useEffect(locate, []);
  const position = child?.position;
  useEffect(() => {
    if (position && (!target || metersBetween(target, position) > 50)) setTarget({ lat: position.lat, lng: position.lng });
  }, [position, target]);
  useEffect(() => {
    if (!me || !target) return;
    let current = true;
    setProblem(undefined);
    api<{ route: Route }>('POST', `/children/${childId}/directions`, { origin: me, mode })
      .then((r) => {
        if (!current) return;
        setRoute(r.route);
        map.current?.fit([me, target]);
      })
      .catch((e) => {
        if (!current) return;
        setRoute(undefined);
        setProblem(e instanceof ApiError && e.status === 503 ? '' : errorText(e));
        map.current?.fit([me, target]);
      });
    return () => void (current = false);
  }, [childId, me, target, mode]);

  const line = useMemo(() => (route ? decodePolyline(route.polyline) : undefined), [route]);
  const markers = useMemo<MapMarker[]>(() => (child && position ? [
    { id: 'child', point: position, letter: child.name.slice(0, 1).toUpperCase(), label: child.name, color: child.color, look: freshness(child, now) === 'recent' ? 'normal' : 'old', accuracyM: position.accuracyM },
    ...(me ? [{ id: 'me', point: me, letter: '', label: 'Vous', color: '#2F5FB3', look: 'me' as const }] : []),
  ] : []), [child, position, me, now]);

  if (!child) return <Screen title="Rejoindre"><Loading /></Screen>;
  if (!position) return <Screen title={`Rejoindre ${child.name}`}><Notice icon="help-circle" title="Aucune position reçue pour le moment." /></Screen>;
  const old = freshness(child, now) !== 'recent';
  const openMaps = () => void Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${position.lat},${position.lng}&travelmode=${mode === 'walk' ? 'walking' : 'driving'}`,
  );
  const mapPart = (
    <View style={{ flex: 1, minHeight: 180 }}>
      <SafeMap ref={map} style={{ flex: 1 }} center={position} zoom={16} markers={markers} route={line} />
    </View>
  );
  const panel = (
    <ScrollView style={wide ? { width: 360, flexGrow: 0 } : { flexGrow: 0, maxHeight: '58%' }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 14 }}>
      {old ? <Notice tone="warn" icon="time" title={`Position reçue ${ago(position.at, now)}`}>{`${child.name} a pu bouger depuis.`}</Notice>
        : <Txt v="small">Position reçue {ago(position.at, now)}</Txt>}
      <Choice label="Comment y allez-vous ?" options={[{ value: 'walk', label: 'À pied' }, { value: 'drive', label: 'En voiture' }]} value={mode} onChange={(m) => { lastMode = m; setMode(m); }} />
      {me === undefined ? <Txt v="small">Recherche de votre position…</Txt> : null}
      {me === null ? (
        <Notice tone="warn" icon="locate" title="Nous ne savons pas où vous êtes" action={{ label: 'Réessayer', onPress: locate }}>
          {canLocate ? 'Autorisez la localisation pour voir le chemin. Le bouton ci-dessous marche quand même.' : 'Cette adresse d’essai n’y donne pas accès. Le bouton ci-dessous marche quand même.'}
        </Notice>
      ) : null}
      {route ? <Txt v="large">{durationText(route.durationS)} <Txt color={c.text2}>({distanceText(route.distanceM)})</Txt></Txt> : null}
      {me && !route && problem !== undefined ? <Txt v="headline">À environ {distanceText(metersBetween(me, position))} de vous, en ligne droite</Txt> : null}
      {me ? <Txt v="small">Le point bleu, c’est vous.</Txt> : null}
      {problem ? <Notice tone="warn" icon="alert-circle" title={problem} /> : null}
      <Button label="Ouvrir dans Google Maps" icon="navigate" onPress={openMaps} />
      {route?.steps.length ? (
        <Group title="Le chemin">
          {route.steps.filter((s) => s.text).map((s, i) => <Row key={i} icon={stepIcon(s.maneuver)} tone="unknown" title={s.text} detail={distanceText(s.distanceM)} />)}
        </Group>
      ) : null}
    </ScrollView>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <NavBar title={`Rejoindre ${child.name}`} leading={<BackButton />} />
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>{wide ? <>{panel}{mapPart}</> : <>{mapPart}{panel}</>}</View>
    </View>
  );
}
