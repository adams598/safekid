import React, { useState } from 'react';
import { Linking, Platform, Share, View } from 'react-native';
import { api, errorText } from '../api/client';
import { useChild, useMembers, useRefresh, useSession } from '../api/store';
import { Child, Member } from '../api/types';
import { useNav, useParams } from '../nav/types';
import { Button, Field, Group, Loading, Notice, Row, Screen, Txt, useAction, useColors, useConfirm } from '../ui';

export function Family() {
  const { childId } = useParams<'Family'>();
  const child = useChild(childId);
  const { user } = useSession();
  const { data, isPending, isError, error: loadError, refetch } = useMembers(childId);
  const refresh = useRefresh();
  const confirm = useConfirm();
  const { busy, error, run } = useAction(errorText);
  const c = useColors();
  const [label, setLabel] = useState<string>();
  const [made, setMade] = useState<{ code: string; label: string }>();
  const [open, setOpen] = useState<string>();
  const primary = child?.role === 'primary';

  const invite = () => run(async () => {
    const r = await api<{ code: string }>('POST', `/children/${childId}/invitations`, { label });
    setMade({ code: `${r.code.slice(0, 4)}-${r.code.slice(4)}`, label: label! });
    setLabel(undefined);
    await refresh();
  });
  const remove = async (m: Member) => {
    if (await confirm({ title: `Retirer ${m.fullName} ?`, message: `Cette personne ne verra plus la position de ${child?.name}.`, confirm: 'Retirer', danger: true })) {
      await run(async () => { await api('DELETE', `/children/${childId}/members/${m.userId}`); await refresh(); });
    }
  };
  const transfer = async (m: Member) => {
    if (await confirm({
      title: `Confier la responsabilité à ${m.fullName} ?`,
      message: 'Cette personne pourra changer la puce, les lieux et la famille. Vous continuerez à voir l’enfant et à recevoir les alertes.', confirm: 'Confier',
    })) await run(async () => { await api('POST', `/children/${childId}/transfer`, { userId: m.userId }); await refresh(); });
  };
  const text = made ? `${user?.fullName} vous invite à suivre ${child?.name} avec SafeKid. Installez SafeKid, créez votre compte, touchez « J’ai reçu un code », puis écrivez ce code : ${made.code} (valable 7 jours).` : '';

  return (
    <Screen title="Famille et proches" intro={`Ces personnes voient la position ${child ? `de ${child.name}` : ''} et reçoivent les alertes.`}>
      {made ? (
        <View style={{ backgroundColor: c.surface, borderRadius: 18, padding: 20, gap: 14 }}>
          <Txt v="headline" center>Code pour {made.label}</Txt>
          <Txt v="large" center selectable style={{ letterSpacing: 2 }}>{made.code}</Txt>
          <Txt v="small" center>Valable 7 jours, pour une seule personne. Envoyez-le uniquement à {made.label}.</Txt>
          <Button label="Envoyer par WhatsApp" icon="logo-whatsapp" onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`)} />
          {Platform.OS !== 'web' ? <Button label="Envoyer autrement" icon="share-outline" kind="secondary" onPress={() => void Share.share({ message: text })} /> : null}
          <Button label="C’est fait" kind="plain" onPress={() => setMade(undefined)} />
        </View>
      ) : null}
      {isPending ? <Loading /> : null}
      {isError && !data ? <Notice tone="warn" icon="cloud-offline-outline" title={errorText(loadError)} action={{ label: 'Réessayer', onPress: () => void refetch() }} /> : null}
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      {data?.members.map((m) => {
        const manage = primary && !m.me;
        return (
          <Group key={m.userId}>
            <Row icon="person" title={m.me ? `${m.fullName} (vous)` : m.fullName}
              detail={`${m.role === 'primary' ? 'Parent responsable' : 'Proche'}${m.receivesAlerts ? '' : ' · ne reçoit pas les alertes'}`}
              onPress={manage ? () => setOpen(open === m.userId ? undefined : m.userId) : undefined} />
            {!m.me ? <Row icon="call" title="Appeler" detail={m.phone} onPress={() => void Linking.openURL(`tel:${m.phone}`)} /> : null}
            {manage && open === m.userId ? <Row icon="key-outline" title="Confier la responsabilité" onPress={() => void transfer(m)} /> : null}
            {manage && open === m.userId ? <Row icon="person-remove-outline" danger title="Retirer de la famille" onPress={() => void remove(m)} /> : null}
          </Group>
        );
      })}
      {data?.invitations.length ? (
        <Group title="Invitations">
          {data.invitations.map((i) => (
            <Row key={i.id} icon="mail-outline" tone="unknown" title={i.label} detail={i.status === 'declined' ? 'A refusé' : 'En attente de réponse'}
              right={<Button label="Annuler" kind="plain" onPress={() => void run(async () => { await api('DELETE', `/children/${childId}/invitations/${i.id}`); await refresh(); })} />} />
          ))}
        </Group>
      ) : null}
      {primary && label === undefined && !made ? <Button label="Inviter un proche" icon="person-add" onPress={() => setLabel('')} /> : null}
      {label !== undefined ? (
        <View style={{ gap: 12 }}>
          <Field label="Qui invitez-vous ?" placeholder="Par exemple : Papa, Mamie" value={label} onChangeText={setLabel} autoFocus maxLength={40} onSubmitEditing={() => void invite()} />
          <Button label="Créer le code" busy={busy} disabled={!label.trim()} onPress={() => void invite()} />
          <Button label="Annuler" kind="plain" onPress={() => setLabel(undefined)} />
        </View>
      ) : null}
      {data && !primary ? <Txt v="small">Seul le parent responsable peut inviter ou retirer quelqu’un.</Txt> : null}
    </Screen>
  );
}

export function Join() {
  const nav = useNav();
  const refresh = useRefresh();
  const { busy, error, run } = useAction(errorText);
  const [code, setCode] = useState('');
  const [found, setFound] = useState<{ childName: string; invitedBy: string }>();
  if (found) {
    return (
      <Screen title={`Suivre ${found.childName} ?`} intro={`${found.invitedBy} vous invite. Vous verrez la position de ${found.childName} et recevrez ses alertes.`} back={false}>
        {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
        <Button label="Accepter" busy={busy} onPress={() => void run(async () => { await api<{ child: Child }>('POST', '/invitations/accept', { code }); await refresh(); nav.reset({ index: 0, routes: [{ name: 'Main' }] }); })} />
        <Button label="Refuser" kind="secondary" disabled={busy} onPress={() => void run(async () => { await api('POST', '/invitations/decline', { code }); nav.reset({ index: 0, routes: [{ name: 'Main' }] }); })} />
        <Button label="Répondre plus tard" kind="plain" onPress={() => nav.reset({ index: 0, routes: [{ name: 'Main' }] })} />
      </Screen>
    );
  }
  const look = () => run(async () => setFound(await api('POST', '/invitations/preview', { code })));
  return (
    <Screen title="J’ai reçu un code" intro="Écrivez le code envoyé par le parent.">
      <Field label="Code d’invitation" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} autoFocus onSubmitEditing={() => void look()} />
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Button label="Continuer" busy={busy} disabled={!code.trim()} onPress={() => void look()} />
    </Screen>
  );
}
