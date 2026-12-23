import React, { useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { errorText } from '../api/client';
import { useChild, useReport } from '../api/store';
import { savePdf } from '../lib/printer';
import { reportDay, reportHtml, silence } from '../lib/reportHtml';
import { clock, distanceText } from '../lib/status';
import { useParams } from '../nav/types';
import { Choice, Group, Loading, Notice, Row, Screen, useAction } from '../ui';

const PERIODS = [{ value: 7, label: 'Semaine' }, { value: 30, label: 'Mois' }, { value: 91, label: 'Trimestre' }];

export function ReportScreen() {
  const { childId } = useParams<'Report'>();
  const child = useChild(childId);
  const [days, setDays] = useState(7);
  const { from, to } = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - days + 1);
    return { from: start.toISOString(), to: new Date().toISOString() };
  }, [days]);
  const { data, isPending, isError, error, refetch } = useReport(childId, from, to);
  const pdf = useAction(() => 'Le document n’a pas pu être créé. Réessayez.');
  const title = `${days} derniers jours`;
  return (
    <Screen title={`Rapport${child ? ` : ${child.name}` : ''}`}>
      <Choice label="Période" options={PERIODS} value={days} onChange={setDays} />
      {isPending ? <Loading /> : null}
      {isError ? <Notice tone="warn" icon="cloud-offline-outline" title={errorText(error)} action={{ label: 'Réessayer', onPress: () => void refetch() }} /> : null}
      {data && !data.days.length ? <Notice icon="document-text-outline" title="Rien à montrer pour cette période">Le rapport se remplit dès que la puce envoie des positions.</Notice> : null}
      {data?.days.length ? (
        <>
          <Group>
            <Row title="Alertes" value={String(data.totals.alerts)} />
            <Row title="Distance parcourue" value={`environ ${distanceText(data.totals.distanceM)}`} />
            <Row title="Jours avec positions" value={String(data.totals.daysWithData)} />
          </Group>
          <Group footer={Platform.OS === 'web' ? 'Une fenêtre d’impression s’ouvre. Choisissez « Enregistrer en PDF ».' : undefined}><Row action title="Enregistrer en PDF" onPress={() => void pdf.run(() => savePdf(reportHtml(data, title)))} /></Group>
          {pdf.error ? <Notice tone="danger" icon="alert-circle" title={pdf.error} /> : null}
          {[...data.days].reverse().map((d) => (
            <Group key={d.date} title={reportDay(d.date).replace(/^./, (x) => x.toUpperCase())}>
              {d.events.map((e, i) => <Row key={i} title={`${e.type === 'zone_exit' ? 'Départ' : 'Arrivée'} : ${e.zoneName}`} value={clock(e.at)} />)}
              <Row title="Distance" value={`environ ${distanceText(d.distanceM)}`} />
              <Row title="Alertes" value={String(d.alerts)} />
              {d.silentMinutes ? <Row title="Sans signal" value={silence(d.silentMinutes)} /> : null}
            </Group>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
