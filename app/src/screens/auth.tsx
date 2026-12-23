import React, { useState } from 'react';
import { FlatList, Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../api/client';
import { useSession, withDevice } from '../api/store';
import { User } from '../api/types';
import { COUNTRIES, Country, internationalPhone } from '../lib/countries';
import { useNav } from '../nav/types';
import { Button, Field, Group, Icon, Notice, Row, Screen, Txt, useAction, useColors } from '../ui';

type AuthReply = { token: string; user: User };

export function Welcome() {
  const c = useColors();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const points = [
    ['location-outline', 'Voir où est votre enfant', 'Grâce à la puce qu’il porte sur lui.'],
    ['notifications-outline', 'Recevoir une alerte', 'Quand il quitte l’école, la maison ou un lieu que vous choisissez.'],
    ['navigate-outline', 'Aller le rejoindre', 'À pied ou en voiture.'],
  ] as const;
  return (
    <ScrollView style={{ backgroundColor: c.surface }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', paddingHorizontal: 28, paddingTop: insets.top + 56, paddingBottom: insets.bottom + 24 }}>
      <View style={{ flexGrow: 1, width: '100%', maxWidth: 400, justifyContent: 'space-between', gap: 40 }}>
        <View style={{ gap: 44 }}>
          <Txt v="large" center>Bienvenue dans SafeKid</Txt>
          <View style={{ gap: 26 }}>
            {points.map(([icon, title, text]) => (
              <View key={title} style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
                <Icon name={icon} size={34} color={c.accent} />
                <View style={{ flex: 1 }}><Txt v="headline">{title}</Txt><Txt color={c.text2}>{text}</Txt></View>
              </View>
            ))}
          </View>
        </View>
        <View style={{ gap: 6 }}>
          <Button label="Créer mon compte" onPress={() => nav.navigate('Register')} />
          <Button label="J’ai déjà un compte" kind="plain" onPress={() => nav.navigate('Login')} />
        </View>
      </View>
    </ScrollView>
  );
}

export function CountryField({ value, onChange }: { value: Country; onChange: (c: Country) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Row title="Pays" value={`${value.name} +${value.dial}`} onPress={() => setOpen(true)} />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: c.surface, paddingTop: insets.top + 12, alignItems: 'center' }}>
          <View style={{ flex: 1, width: '100%', maxWidth: 560, paddingHorizontal: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8 }}>
              <Txt v="title">Votre pays</Txt>
              <Button label="Fermer" kind="plain" onPress={() => setOpen(false)} />
            </View>
            <FlatList data={COUNTRIES} keyExtractor={(x) => x.code} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
              renderItem={({ item }) => (
                <Row title={item.name} value={`+${item.dial}`} checked={item.code === value.code}
                  onPress={() => { onChange(item); setOpen(false); }} />
              )} />
          </View>
        </View>
      </Modal>
    </>
  );
}

export function Register() {
  const { signIn } = useSession();
  const { busy, error, run, setError } = useAction(errorText);
  const [country, setCountry] = useState(COUNTRIES[0]!);
  const [fullName, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const international = internationalPhone(country, phone);
  const wrong = {
    name: fullName.trim() ? undefined : 'Indiquez votre nom.',
    phone: international ? undefined : phone.trim() ? 'Ce numéro n’est pas complet. Vérifiez-le.' : 'Indiquez votre numéro de téléphone.',
    password: password.length >= 8 ? undefined : 'Au moins 8 caractères.',
  };
  const submit = () => {
    setTried(true);
    setError(undefined);
    if (wrong.name || wrong.phone || wrong.password) return;
    void run(async () => {
      const r = await api<AuthReply>('POST', '/auth/register', withDevice({
        fullName, phone: international, password, country: country.code, ...(email.trim() ? { email: email.trim() } : {}),
      }));
      await signIn(r.token, r.user);
    });
  };
  return (
    <Screen title="Créer mon compte">
      <Group>
        <Field label="Nom" accessibilityLabel="Votre nom" error={tried ? wrong.name : undefined} value={fullName} onChangeText={setName} autoComplete="name" textContentType="name" />
      </Group>
      <Group footer="Votre numéro sert à vous connecter.">
        <CountryField value={country} onChange={setCountry} />
        <Field label="Téléphone" accessibilityLabel="Votre numéro de téléphone" error={tried ? wrong.phone : undefined} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
      </Group>
      <Group footer="L’email sert si vous oubliez votre mot de passe.">
        <Field label="Mot de passe" accessibilityLabel="Choisissez un mot de passe" placeholder="8 caractères ou plus" error={tried ? wrong.password : undefined} value={password} onChangeText={setPassword} secret autoComplete="new-password" textContentType="newPassword" onSubmitEditing={submit} />
        <Field label="Email" placeholder="Facultatif" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onSubmitEditing={submit} />
      </Group>
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      {tried && (wrong.name || wrong.phone || wrong.password) ? <Txt v="small" center>Corrigez les cases en rouge ci-dessus.</Txt> : null}
      <Button label="Créer mon compte" busy={busy} onPress={submit} />
    </Screen>
  );
}

export function Login() {
  const { signIn } = useSession();
  const nav = useNav();
  const { busy, error, run, setError } = useAction(errorText);
  const [country, setCountry] = useState(COUNTRIES[0]!);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const submit = () => {
    if (!login.trim() || !password) return setError('Indiquez votre numéro et votre mot de passe.');
    void run(async () => {
      const id = login.includes('@') ? login.trim() : internationalPhone(country, login) ?? login;
      const r = await api<AuthReply>('POST', '/auth/login', withDevice({ login: id, password }));
      await signIn(r.token, r.user);
    });
  };
  return (
    <Screen title="Me connecter">
      <Group>
        <CountryField value={country} onChange={setCountry} />
        <Field label="Téléphone" accessibilityLabel="Numéro de téléphone ou email" placeholder="ou email" value={login} onChangeText={setLogin} autoCapitalize="none" autoComplete="username" textContentType="username" />
        <Field label="Mot de passe" value={password} onChangeText={setPassword} secret autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      </Group>
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      <Button label="Me connecter" busy={busy} onPress={submit} />
      <Button label="Mot de passe oublié ?" kind="plain" onPress={() => nav.navigate('Forgot')} />
    </Screen>
  );
}

export function Forgot() {
  const nav = useNav();
  const { busy, error, run } = useAction(errorText);
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  if (step === 'done') {
    return (
      <Screen title="Mot de passe changé" intro="Vous pouvez maintenant vous connecter." back={false}>
        <Button label="Me connecter" onPress={() => nav.navigate('Login')} />
      </Screen>
    );
  }
  return (
    <Screen title="Mot de passe oublié" intro={step === 'email' ? 'Nous vous envoyons un code par email.' : `Si ${email} a un compte, un code vient d’être envoyé. Regardez aussi les courriers indésirables.`}>
      {step === 'email' ? (
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      ) : (
        <>
          <Field label="Code reçu" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
          <Field label="Nouveau mot de passe" hint="Au moins 8 caractères." value={password} onChangeText={setPassword} secret autoComplete="new-password" />
        </>
      )}
      {error ? <Notice tone="danger" icon="alert-circle" title={error} /> : null}
      {step === 'email'
        ? <Button label="Recevoir un code" busy={busy} onPress={() => void run(async () => { await api('POST', '/auth/forgot', { email }); setStep('code'); })} />
        : <Button label="Changer le mot de passe" busy={busy} onPress={() => void run(async () => { await api('POST', '/auth/reset', { code, password }); setStep('done'); })} />}
    </Screen>
  );
}
