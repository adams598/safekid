import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api, errorText } from '../api/client';
import { useChild, useMembers, useNow, useOpenAlerts, useRefresh } from '../api/store';
import { Child } from '../api/types';
import { addressOf } from '../lib/geo';
import { selectChild } from '../lib/selection';
import { ago, de, describe } from '../lib/status';
import { useNav, useParams } from '../nav/types';
import { Button, Field, Group, Loading, Notice, Row, Screen, ToggleRow, Txt, useAction, useConfirm } from '../ui';

export function AddChild() {
  const nav = useNav();
  const refresh = useRefresh();
  const { busy, error, run, setError } = useAction(errorText);
  const [name, setName] = useState('');
  const [guardian, setGuardian] = useState(false);
  const submit = () => {
    if (!name.trim()) return setError('Indiquez le prénom de l’enfant.');
    if (!guardian) return setError('Touchez la phrase « Je suis son parent… » pour confirmer.');
    void run(async () => {
      const { child } = await api<{ child: Child }>('POST', '/children', { name, guardianConfirmed: true });
      await refresh();
      selectChild(child.id);
      nav.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'Chip', params: { childId: child.id, first: true } }] });
    });
  };
  return (
    <Screen title="Ajouter un enfant" intro="Étape 1 sur 3">
      <Field label="Prénom" accessibilityLabel="Prénom de l’enfant" value={name} onChangeText={setName} autoFocus maxLength={40} />
      <Group footer="Seules les personnes que vous invitez voient sa position. Les positions sont effacées après environ 3 mois.">
        <ToggleRow title="Je suis son parent ou son tuteur, ou j’ai leur accord" value={guardian} onChange={(v) => { setGuardian(v); setError(undefined); }} />
      </Group>
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Button label="Continuer" busy={busy} onPress={submit} />
    </Screen>
  );
}

export function Chip() {
  const { childId, first } = useParams<'Chip'>();
  const child = useChild(childId);
  const nav = useNav();
  const refresh = useRefresh();
  const confirm = useConfirm();
  const now = useNow(5000);
  const { busy, error, run } = useAction(errorText);
  const [code, setCode] = useState('');
  const [replacing, setReplacing] = useState(false);
  if (!child) return <Screen title="Puce"><Loading /></Screen>;
  const claim = () => run(async () => {
    await api('POST', `/children/${childId}/device`, { code });
    setReplacing(false);
    setCode('');
    await refresh();
  });
  const remove = async () => {
    const ok = await confirm({ title: 'Retirer la puce ?', message: `Vous ne verrez plus la position de ${child.name}.`, confirm: 'Retirer la puce', danger: true });
    if (ok) await run(async () => { await api('DELETE', `/children/${childId}/device`); await refresh(); });
  };
  const next = () => nav.navigate('Place', { childId, first: true });
  if (child.device && !replacing) {
    const seen = child.device.lastSeenAt;
    return (
      <Screen title={`Puce ${de(child.name)}`} intro={first ? 'Étape 2 sur 3' : undefined}>
        {seen ? (
          <Notice tone="ok" icon="checkmark-circle" title="La puce fonctionne">{`Dernier signal ${ago(seen, now)}.`}</Notice>
        ) : (
          <Notice icon="hourglass-outline" title="Puce ajoutée. Nous attendons son premier signal.">Allumez-la et placez-la près d’une fenêtre. Cela peut prendre quelques minutes. Vous pouvez continuer sans attendre.</Notice>
        )}
        {first ? <Button label="Continuer" onPress={next} /> : null}
        <Group>
          <Row title="Numéro" value={`…${child.device.serialEnd}`} />
          {child.device.battery !== null ? <Row title="Batterie" value={`${child.device.battery} %`} /> : null}
        </Group>
        {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
        {!first && child.role === 'primary' ? (
          <Group>
            <Row action title="Remplacer la puce" onPress={() => setReplacing(true)} />
            <Row danger title="Retirer la puce" onPress={() => void remove()} />
          </Group>
        ) : null}
      </Screen>
    );
  }
  return (
    <Screen title={`Ajouter la puce ${de(child.name)}`} intro={first ? 'Étape 2 sur 3' : undefined}>
      <Field label="Code" accessibilityLabel="Code de la puce" hint="Il est écrit sur l’étiquette, sur la boîte de la puce." value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} onSubmitEditing={() => void claim()} />
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Button label="Ajouter la puce" busy={busy} disabled={!code.trim()} onPress={() => void claim()} />
      {first ? <Button label="Je n’ai pas encore la puce" kind="plain" onPress={next} /> : null}
    </Screen>
  );
}

/** Everything about one child, shown in the map's sheet or panel. */
export function ChildDetail({ child }: { child: Child }) {
  const childId = child.id;
  const alerts = useOpenAlerts();
  const now = useNow();
  const nav = useNav();
  const refresh = useRefresh();
  const confirm = useConfirm();
  const { busy, error, run } = useAction(errorText);
  const [name, setName] = useState<string>();
  const [address, setAddress] = useState<string | null>(null);
  const lat = child.position?.lat.toFixed(3);
  const lng = child.position?.lng.toFixed(3);
  useEffect(() => {
    if (!lat || !lng) return;
    let current = true;
    void addressOf({ lat: Number(lat), lng: Number(lng) }).then((a) => current && setAddress(a));
    return () => void (current = false);
  }, [lat, lng]);
  const st = describe(child, alerts, now);
  const primary = child.role === 'primary';
  const family = useMembers(childId).data?.members.length;
  const battery = child.device?.battery;
  const leaveOrDelete = async () => {
    const ok = await confirm(primary
      ? { title: `Supprimer ${child.name} ?`, message: 'Ses lieux, ses alertes et ses positions seront effacés pour toute la famille. On ne peut pas revenir en arrière.', confirm: `Supprimer ${child.name}`, danger: true }
      : { title: `Ne plus suivre ${child.name} ?`, message: 'Vous ne verrez plus sa position et ne recevrez plus ses alertes.', confirm: 'Ne plus suivre', danger: true });
    if (!ok) return;
    await run(async () => {
      await api('DELETE', primary ? `/children/${childId}` : `/children/${childId}/members/me`);
      selectChild(null);
      await refresh();
    });
  };
  return (
    <>
      {st.detail || address ? (
        <View style={{ paddingHorizontal: 4, gap: 2 }}>
          {address ? <Txt>{address}</Txt> : null}
          {st.detail ? <Txt v="small">{st.detail}</Txt> : null}
        </View>
      ) : null}
      {!child.device && primary ? <Button label="Ajouter la puce" onPress={() => nav.navigate('Chip', { childId })} />
        : child.position ? <Button label="Rejoindre" icon="navigate" onPress={() => nav.navigate('Guide', { childId })} /> : null}
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Group>
        <Row title="Lieux sûrs" value={child.zoneCount ? String(child.zoneCount) : 'Aucun'} onPress={() => nav.navigate('Places', { childId })} />
        <Row title="Famille" value={family ? (family > 1 ? `${family} personnes` : 'Vous') : undefined} onPress={() => nav.navigate('Family', { childId })} />
        <Row title="Rapports" onPress={() => nav.navigate('Report', { childId })} />
        {child.device ? <Row title="Puce" value={battery === null || battery === undefined ? undefined : battery <= 20 ? `${battery} %, à recharger` : `${battery} %`} onPress={() => nav.navigate('Chip', { childId })} /> : null}
      </Group>
      <Group footer={child.receivesAlerts ? undefined : `Vous ne serez pas prévenu si ${child.name} quitte un lieu ou appuie sur SOS.`}>
        <ToggleRow title="Alertes" value={child.receivesAlerts} disabled={busy}
          onChange={(v) => void run(async () => { await api('PATCH', `/children/${childId}/members/me`, { receivesAlerts: v }); await refresh(); })} />
      </Group>
      {name !== undefined ? (
        <Group>
          <Field label="Prénom" value={name} onChangeText={setName} autoFocus maxLength={40} />
          <Row action title="Enregistrer le prénom" onPress={() => { if (name.trim()) void run(async () => { await api('PATCH', `/children/${childId}`, { name }); await refresh(); setName(undefined); }); }} />
          <Row action title="Annuler" onPress={() => setName(undefined)} />
        </Group>
      ) : null}
      <Group>
        {primary && name === undefined ? <Row action title="Changer le prénom" onPress={() => setName(child.name)} /> : null}
        <Row danger title={primary ? `Supprimer ${child.name}` : `Ne plus suivre ${child.name}`} onPress={() => void leaveOrDelete()} />
      </Group>
    </>
  );
}
