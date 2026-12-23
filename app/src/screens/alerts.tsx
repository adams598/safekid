import React, { useEffect } from 'react';
import { Linking, Platform, View } from 'react-native';
import { api, errorText } from '../api/client';
import { useAlerts, useChild, useMembers, useNow, useRefresh, useSession } from '../api/store';
import { Alert } from '../api/types';
import { countryOf } from '../lib/countries';
import { clock, dayLabel, describe, describeAlert, isUrgent } from '../lib/status';
import { SafeMap } from '../map';
import { MapMarker } from '../map/types';
import { useNav, useParams } from '../nav/types';
import { Button, Group, Loading, Notice, Row, Screen, Txt, useAction, useColors, useConfirm, useLayout } from '../ui';

export function Alerts() {
  const { data, error, isError } = useAlerts();
  const nav = useNav();
  const now = useNow();
  const refresh = useRefresh();
  const open = (data ?? []).filter((a) => !a.resolvedAt);
  const past = (data ?? []).filter((a) => a.resolvedAt);
  const days = [...new Set(past.map((a) => dayLabel(a.occurredAt, now)))];
  const row = (a: Alert, withDay: boolean) => {
    const d = describeAlert(a);
    const when = `${withDay ? `${dayLabel(a.occurredAt, now)}, ` : ''}${clock(a.occurredAt)}`;
    return <Row key={a.id} icon={d.icon} tone={a.resolvedAt ? 'unknown' : d.tone} title={d.title} detail={a.resolvedAt ? `${when} · Terminée` : when} onPress={() => nav.navigate('Alert', { alertId: a.id })} />;
  };
  return (
    <Screen title="Alertes" back={false}>
      {Platform.OS === 'web' ? (
        <Notice tone="warn" icon="information-circle" title="Gardez cette page ouverte">
          Dans un navigateur Internet, vous êtes prévenu seulement si cette page reste ouverte.
        </Notice>
      ) : null}
      {isError ? <Notice tone="warn" icon="cloud-offline-outline" title={errorText(error)} action={{ label: 'Réessayer', onPress: () => void refresh() }} /> : null}
      {!data && !isError ? <Loading /> : null}
      {open.length ? <Group title="En cours">{open.map((a) => row(a, true))}</Group> : null}
      {days.map((day) => <Group key={day} title={day}>{past.filter((a) => dayLabel(a.occurredAt, now) === day).map((a) => row(a, false))}</Group>)}
      {data && !data.length ? <Notice icon="notifications-outline" title="Aucune alerte">Vous serez prévenu ici quand votre enfant quitte un lieu sûr, appuie sur SOS, ou si sa puce ne répond plus.</Notice> : null}
    </Screen>
  );
}

export function AlertDetail() {
  const { alertId } = useParams<'Alert'>();
  const nav = useNav();
  const { user } = useSession();
  const { data, isPending } = useAlerts();
  const alert = data?.find((a) => a.id === alertId);
  const child = useChild(alert?.childId ?? '');
  const members = useMembersOf(alert?.childId);
  const refresh = useRefresh();
  const confirm = useConfirm();
  const now = useNow();
  const c = useColors();
  const desktop = useLayout() === 'desktop';
  const { busy, error, run } = useAction(errorText);

  const urgent = alert ? isUrgent(alert) : false;
  useEffect(() => {
    if (alert && !alert.seen && !urgent) void api('POST', `/alerts/${alert.id}/ack`).then(refresh).catch(() => undefined);
  }, [alert?.id, alert?.seen, urgent, refresh]);

  if (!alert) return <Screen title="Alerte">{isPending ? <Loading /> : <Notice title="Cette alerte n’est plus disponible." />}</Screen>;
  const d = describeAlert(alert);
  const alarm = alert.type === 'sos' || alert.type === 'zone_exit';
  const act = (what: 'ack' | 'resolve') => run(async () => {
    await api('POST', `/alerts/${alert.id}/${what}`);
    await refresh();
  });
  const resolve = async () => {
    const ok = await confirm({
      title: `Tout va bien pour ${alert.childName} ?`,
      message: 'L’alerte sera terminée pour toute la famille. Répondez oui seulement si vous en êtes sûr.',
      confirm: 'Oui, tout va bien',
    });
    if (ok) await act('resolve');
  };
  const point = child?.position ?? (alert.lat !== null && alert.lng !== null ? { lat: alert.lat, lng: alert.lng } : null);
  const others = alert.acks.filter((k) => k.userId !== user?.id).map((k) => k.name);
  const seenBy = [...(alert.seen ? ['vous'] : []), ...others];
  const status = child ? describe(child, [], now) : null;
  const relatives = (members ?? []).filter((m) => !m.me);
  const emergency = countryOf(user?.country).emergency;
  const markers: MapMarker[] = point ? [{ id: 'child', point, letter: alert.childName.slice(0, 1), label: alert.childName, color: child?.color ?? '#5B4B9A', look: urgent ? 'alert' : 'normal' }] : [];
  const mapView = point && alert.type !== 'battery_low' ? <SafeMap key={`${point.lat},${point.lng}`} style={{ flex: 1 }} center={point} zoom={16} markers={markers} /> : null;
  const page = (
    <Screen title={d.title} intro={`${dayLabel(alert.occurredAt, now)} à ${clock(alert.occurredAt)}`}>
      {alert.resolvedAt ? (
        <Notice tone="ok" icon="checkmark-circle" title="Alerte terminée">
          {alert.resolvedBy ? `${alert.resolvedBy} a indiqué que tout va bien, à ${clock(alert.resolvedAt)}.` : `Terminée toute seule à ${clock(alert.resolvedAt)}.`}
        </Notice>
      ) : null}
      {urgent && !alert.seen ? <Button label="J’ai vu l’alerte" kind="danger" busy={busy} onPress={() => void act('ack')} /> : null}
      {urgent && alert.seen ? <Notice icon="eye" title="Vous avez vu cette alerte">{alarm ? 'Le son est arrêté. Touchez « Tout va bien » quand l’enfant est en sécurité.' : 'Le son est arrêté.'}</Notice> : null}
      {mapView && !desktop ? <View style={{ height: 240, borderRadius: 18, overflow: 'hidden' }}>{mapView}</View> : null}
      {status && alert.type !== 'battery_low' ? <Group><Row icon={status.icon} tone={status.tone} title={status.title} detail={status.detail} /></Group> : null}
      {alert.type === 'battery_low' ? <Txt>Rechargez la puce dès que possible. Quand elle est vide, vous ne voyez plus la position de {alert.childName}.</Txt> : null}
      {alert.type === 'device_offline' ? <Txt>La puce est peut-être éteinte, déchargée ou sans réseau. Si vous êtes inquiet, appelez un proche et allez à la dernière position.</Txt> : null}
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      {child?.position && alert.type !== 'battery_low' && alert.type !== 'zone_entry' ? (
        <Button label={`Rejoindre ${alert.childName}`} icon="navigate" kind={alert.seen || alert.resolvedAt ? 'primary' : 'secondary'} onPress={() => nav.navigate('Guide', { childId: alert.childId })} />
      ) : null}
      {!alert.resolvedAt && alarm ? <Button label="Tout va bien" kind="secondary" busy={busy} onPress={() => void resolve()} /> : null}
      {alarm || alert.type === 'device_offline' ? (
        <Group title="Appeler">
          {relatives.map((m) => <Row key={m.userId} action icon="call-outline" title={m.fullName} detail={m.phone} onPress={() => void Linking.openURL(`tel:${m.phone}`)} />)}
          {members && !relatives.length && child?.role === 'primary' ? <Row action title="Ajouter un proche à appeler" detail="Invitez-le : son numéro apparaîtra ici." onPress={() => nav.navigate('Family', { childId: alert.childId })} /> : null}
          {emergency ? <Row danger icon="call-outline" title="Police ou secours" detail={emergency} onPress={() => void Linking.openURL(`tel:${emergency}`)} /> : null}
        </Group>
      ) : null}
      {seenBy.length ? <Txt v="small">Vue par {seenBy.join(', ')}.</Txt> : null}
    </Screen>
  );
  if (!desktop || !mapView) return page;
  return <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}><View style={{ width: 440 }}>{page}</View>{mapView}</View>;
}
function useMembersOf(childId?: string) {
  return useMembers(childId ?? '', Boolean(childId)).data?.members;
}
