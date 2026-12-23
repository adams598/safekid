import React, { useState } from 'react';
import { View } from 'react-native';
import { api, errorText } from '../api/client';
import { useChild, useNow, useOpenAlerts, useRefresh } from '../api/store';
import { Child } from '../api/types';
import { ago, describe } from '../lib/status';
import { useNav, useParams } from '../nav/types';
import { Avatar, Button, Field, Group, Icon, Loading, Notice, Row, Screen, ToggleRow, Txt, useAction, useColors, useConfirm } from '../ui';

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
      nav.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'Chip', params: { childId: child.id, first: true } }] });
    });
  };
  return (
    <Screen title="Ajouter un enfant" intro="Étape 1 sur 3">
      <Field label="Prénom de l’enfant" value={name} onChangeText={setName} autoFocus maxLength={40} />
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
  const c = useColors();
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
      <Screen title={`Puce ${/^[aeiouyhé]/i.test(child.name) ? 'd’' : 'de '}${child.name}`} intro={first ? 'Étape 2 sur 3' : undefined}>
        {seen ? (
          <Notice tone="ok" icon="checkmark-circle" title="La puce fonctionne">{`Dernier signal ${ago(seen, now)}.`}</Notice>
        ) : (
          <Notice icon="hourglass-outline" title="Puce ajoutée. Nous attendons son premier signal.">Allumez-la et placez-la près d’une fenêtre. Cela peut prendre quelques minutes. Vous pouvez continuer sans attendre.</Notice>
        )}
        {first ? <Button label="Continuer" onPress={next} /> : null}
        <Group>
          <Row icon="radio-outline" title="Puce" detail={`Numéro se terminant par ${child.device.serialEnd}`} />
          {child.device.battery !== null ? <Row icon="battery-half-outline" title="Batterie" detail={`${child.device.battery} %`} /> : null}
        </Group>
        {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
        {!first && child.role === 'primary' ? (
          <Group>
            <Row icon="swap-horizontal" title="Remplacer la puce" onPress={() => setReplacing(true)} />
            <Row icon="trash-outline" danger title="Retirer la puce" onPress={() => void remove()} />
          </Group>
        ) : null}
      </Screen>
    );
  }
  return (
    <Screen title={`Ajouter la puce ${/^[aeiouyhé]/i.test(child.name) ? 'd’' : 'de '}${child.name}`} intro={first ? 'Étape 2 sur 3' : undefined}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Icon name="cube-outline" size={36} color={c.accent} />
        <Txt style={{ flex: 1 }}>Prenez la boîte de la puce. Le code est écrit sur l’étiquette.</Txt>
      </View>
      <Field label="Code de la puce" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} onSubmitEditing={() => void claim()} />
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Button label="Ajouter la puce" busy={busy} disabled={!code.trim()} onPress={() => void claim()} />
      {first ? <Button label="Je n’ai pas encore la puce" kind="plain" onPress={next} /> : null}
    </Screen>
  );
}

export function ChildScreen() {
  const { childId } = useParams<'Child'>();
  const child = useChild(childId);
  const alerts = useOpenAlerts();
  const now = useNow();
  const nav = useNav();
  const c = useColors();
  const refresh = useRefresh();
  const confirm = useConfirm();
  const { busy, error, run } = useAction(errorText);
  const [name, setName] = useState<string>();
  if (!child) return <Screen title="Enfant"><Notice title="Cet enfant n’est plus dans votre liste." /></Screen>;
  const st = describe(child, alerts, now);
  const primary = child.role === 'primary';
  const leaveOrDelete = async () => {
    const ok = await confirm(primary
      ? { title: `Supprimer ${child.name} ?`, message: 'Ses lieux, ses alertes et ses positions seront effacés pour toute la famille. On ne peut pas revenir en arrière.', confirm: `Supprimer ${child.name}`, danger: true }
      : { title: `Ne plus suivre ${child.name} ?`, message: 'Vous ne verrez plus sa position et ne recevrez plus ses alertes.', confirm: 'Ne plus suivre', danger: true });
    if (!ok) return;
    await run(async () => {
      await api('DELETE', primary ? `/children/${childId}` : `/children/${childId}/members/me`);
      nav.reset({ index: 0, routes: [{ name: 'Main' }] });
      await refresh();
    });
  };
  return (
    <Screen title={child.name}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={child.name} color={child.color} size={60} />
        <View style={{ flex: 1 }}><Txt v="headline">{st.title}</Txt>{st.detail ? <Txt v="small">{st.detail}</Txt> : null}</View>
      </View>
      {child.position ? <Button label={`Rejoindre ${child.name}`} icon="navigate" onPress={() => nav.navigate('Guide', { childId })} /> : null}
      <Group>
        <Row icon="home-outline" title="Lieux sûrs" detail={child.zoneCount ? `${child.zoneCount} ${child.zoneCount > 1 ? 'lieux' : 'lieu'}` : 'Maison, école, grands-parents…'} onPress={() => nav.navigate('Places', { childId })} />
        <Row icon="people-outline" title="Famille et proches" detail="Qui voit sa position" onPress={() => nav.navigate('Family', { childId })} />
        <Row icon="document-text-outline" title="Rapports" detail="Semaine, mois ou trimestre" onPress={() => nav.navigate('Report', { childId })} />
        {primary || child.device ? <Row icon="radio-outline" title="Puce" detail={child.device ? undefined : 'Pas encore ajoutée'} onPress={() => nav.navigate('Chip', { childId })} /> : null}
      </Group>
      <Group footer={child.receivesAlerts ? undefined : `Vous ne serez pas prévenu si ${child.name} quitte un lieu ou appuie sur SOS.`}>
        <ToggleRow title={`Recevoir les alertes pour ${child.name}`} value={child.receivesAlerts} disabled={busy}
          onChange={(v) => void run(async () => { await api('PATCH', `/children/${childId}/members/me`, { receivesAlerts: v }); await refresh(); })} />
      </Group>
      {name !== undefined ? (
        <View style={{ gap: 10 }}>
          <Field label="Prénom" value={name} onChangeText={setName} autoFocus maxLength={40} />
          <Button label="Enregistrer" busy={busy} disabled={!name.trim()} onPress={() => void run(async () => { await api('PATCH', `/children/${childId}`, { name }); await refresh(); setName(undefined); })} />
          <Button label="Annuler" kind="secondary" onPress={() => setName(undefined)} />
        </View>
      ) : null}
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Group>
        {primary && name === undefined ? <Row icon="pencil" title="Changer le prénom" onPress={() => setName(child.name)} /> : null}
        <Row icon="trash-outline" danger title={primary ? `Supprimer ${child.name}` : `Ne plus suivre ${child.name}`} onPress={() => void leaveOrDelete()} />
      </Group>
    </Screen>
  );
}
