import { useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { api, ApiError, errorText } from '../api/client';
import { useChildren, useNow, useSession, useSessions } from '../api/store';
import { User } from '../api/types';
import { countryOf, internationalPhone } from '../lib/countries';
import { enablePush, PushState } from '../lib/push';
import { ago } from '../lib/status';
import { useNav } from '../nav/types';
import { Button, Field, Group, Loading, Notice, Row, Screen, Txt, useAction, useConfirm } from '../ui';

export function Settings() {
  const nav = useNav();
  const { user, signOut } = useSession();
  const confirm = useConfirm();
  const [push, setPush] = useState<PushState>();
  useEffect(() => void enablePush().then(setPush), []);
  const out = async () => {
    if (await confirm({ title: 'Vous déconnecter ?', message: 'Vous ne recevrez plus d’alertes sur cet appareil.', confirm: 'Me déconnecter' })) await signOut();
  };
  return (
    <Screen title="Réglages" back={false}>
      {push === 'refused' ? (
        <Notice tone="danger" icon="notifications-off" title="Les alertes sont bloquées sur ce téléphone" action={{ label: 'Ouvrir les réglages', onPress: () => void Linking.openSettings() }}>
          Autorisez les notifications pour être prévenu.
        </Notice>
      ) : null}
      {push === 'unavailable' && Platform.OS !== 'web' ? (
        <Notice tone="warn" icon="notifications-off" title="Alertes seulement quand SafeKid est ouvert">Les notifications ne sont pas encore actives dans cette version.</Notice>
      ) : null}
      <Group>
        <Row title={user?.fullName ?? 'Mon compte'} detail={user?.phone} onPress={() => nav.navigate('Account')} />
        <Row title="Mot de passe" onPress={() => nav.navigate('Password')} />
        <Row title="Mes appareils" onPress={() => nav.navigate('Devices')} />
        <Row title="Vie privée" onPress={() => nav.navigate('Privacy')} />
      </Group>
      <Group>
        <Row title="Ajouter un enfant" onPress={() => nav.navigate('AddChild')} />
        <Row title="J’ai reçu un code" onPress={() => nav.navigate('Join')} />
      </Group>
      <Group>
        <Row action title="Me déconnecter" onPress={() => void out()} />
        <Row danger title="Supprimer mon compte" onPress={() => nav.navigate('DeleteAccount')} />
      </Group>
    </Screen>
  );
}

export function Account() {
  const { user, setUser } = useSession();
  const nav = useNav();
  const { busy, error, run } = useAction(errorText);
  const [fullName, setName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const save = () => run(async () => {
    const international = internationalPhone(countryOf(user?.country), phone);
    if (!international) throw new ApiError(400, 'invalid', 'Ce numéro de téléphone n’est pas complet. Vérifiez-le.');
    const r = await api<{ user: User }>('PATCH', '/me', { fullName, phone: international, email: email.trim() || null });
    setUser(r.user);
    nav.goBack();
  });
  return (
    <Screen title="Mon compte" action={{ label: 'Enregistrer', strong: true, busy, onPress: () => void save() }}>
      <Group footer="Votre numéro sert à vous connecter, et vos proches peuvent vous appeler. L’email sert si vous oubliez votre mot de passe.">
        <Field label="Nom" value={fullName} onChangeText={setName} autoComplete="name" />
        <Field label="Téléphone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
        <Field label="Email" placeholder="Facultatif" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      </Group>
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
    </Screen>
  );
}

export function Password() {
  const { busy, error, run } = useAction(errorText);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const save = () => run(async () => {
    await api('POST', '/me/password', { current, password });
    setCurrent('');
    setPassword('');
    setDone(true);
  });
  return (
    <Screen title="Mot de passe">
      {done ? <Notice tone="ok" icon="checkmark-circle" title="Mot de passe changé">Vos autres appareils ont été déconnectés.</Notice> : null}
      <Group>
        <Field label="Actuel" accessibilityLabel="Mot de passe actuel" value={current} onChangeText={setCurrent} secret autoComplete="current-password" />
        <Field label="Nouveau" accessibilityLabel="Nouveau mot de passe" placeholder="8 caractères ou plus" value={password} onChangeText={setPassword} secret autoComplete="new-password" />
      </Group>
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Button label="Changer le mot de passe" busy={busy} disabled={!current || !password} onPress={() => void save()} />
    </Screen>
  );
}

export function Devices() {
  const { data, isPending } = useSessions();
  const client = useQueryClient();
  const now = useNow();
  const { error, run } = useAction(errorText);
  return (
    <Screen title="Mes appareils" intro="Appareils connectés à votre compte. Si vous avez perdu un téléphone, déconnectez-le ici.">
      {isPending ? <Loading /> : null}
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      {data ? (
        <Group>
          {data.map((s) => (
            <Row key={s.id} icon="phone-portrait-outline" title={s.label} detail={s.current ? 'Cet appareil' : `Utilisé ${ago(s.lastUsedAt, now)}`}
              right={s.current ? null : <Button label="Déconnecter" kind="plain" onPress={() => void run(async () => { await api('DELETE', `/me/sessions/${s.id}`); await client.invalidateQueries({ queryKey: ['sessions'] }); })} />} />
          ))}
        </Group>
      ) : null}
    </Screen>
  );
}

export function Privacy() {
  return (
    <Screen title="Vie privée">
      <Group title="Qui voit la position de l’enfant ?" footer="Pour voir la liste ou retirer quelqu’un : ouvrez l’enfant, puis « Famille ».">
        <Row title="Le parent responsable et les proches qu’il a invités" detail="Personne d’autre dans l’application." />
        <Row title="Les positions sont gardées sur le serveur de SafeKid" detail="Il en a besoin pour vous les montrer et vous prévenir." />
      </Group>
      <Group title="Combien de temps ?">
        <Row title="Environ 3 mois" detail="Les positions plus anciennes sont effacées automatiquement." />
      </Group>
      <Group title="Tout effacer">
        <Row title="Supprimer un enfant ou votre compte" detail="Efface aussitôt ses positions, ses lieux, ses alertes et ses rapports." />
      </Group>
    </Screen>
  );
}

export function DeleteAccount() {
  const { signOut } = useSession();
  const { data } = useChildren();
  const confirm = useConfirm();
  const { busy, error, run } = useAction(errorText);
  const [password, setPassword] = useState('');
  const owned = (data ?? []).filter((x) => x.role === 'primary').map((x) => x.name);
  const remove = async () => {
    if (!(await confirm({ title: 'Supprimer votre compte ?', message: 'On ne peut pas revenir en arrière.', confirm: 'Supprimer mon compte', danger: true }))) return;
    if (await run(() => api('POST', '/me/delete', { password }))) await signOut();
  };
  return (
    <Screen title="Supprimer mon compte">
      {owned.length ? (
        <Notice tone="danger" icon="warning" title={`${owned.join(', ')} : tout sera effacé pour toute la famille`}>
          Positions, lieux, alertes et rapports : effacés tout de suite et pour toujours. Pour éviter cela, invitez un proche s’il n’y en a pas encore, puis confiez-lui la responsabilité dans « Famille ».
        </Notice>
      ) : <Txt>Votre compte et vos informations seront effacés.</Txt>}
      <Field label="Mot de passe" accessibilityLabel="Votre mot de passe" value={password} onChangeText={setPassword} secret autoComplete="current-password" />
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Button label="Supprimer mon compte" kind="danger" busy={busy} disabled={!password} onPress={() => void remove()} />
    </Screen>
  );
}
