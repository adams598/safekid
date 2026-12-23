import React, { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { errorText } from '../api/client';
import { useChild, useReport } from '../api/store';
import { savePdf } from '../lib/printer';
import { reportDay, reportHtml, silence } from '../lib/reportHtml';
import { clock, distanceText } from '../lib/status';
import { useParams } from '../nav/types';
import { Button, Choice, Group, Loading, Notice, Row, Screen, Txt, useAction, useColors } from '../ui';

const PERIODS = [{ value: 7, label: 'Semaine' }, { value: 30, label: 'Mois' }, { value: 91, label: 'Trimestre' }];

export function ReportScreen() {
  const { childId } = useParams<'Report'>();
  const child = useChild(childId);
  const c = useColors();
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
  const figure = (value: string, label: string) => (
    <View style={{ flexGrow: 1, flexBasis: 130, backgroundColor: c.surface, borderRadius: 16, padding: 16 }}>
      <Txt v="title">{value}</Txt><Txt v="small">{label}</Txt>
    </View>
  );
  return (
    <Screen title={`Rapport${child ? ` : ${child.name}` : ''}`}>
      <Choice label="Période" options={PERIODS} value={days} onChange={setDays} />
      {isPending ? <Loading /> : null}
      {isError ? <Notice tone="warn" icon="cloud-offline-outline" title={errorText(error)} action={{ label: 'Réessayer', onPress: () => void refetch() }} /> : null}
      {data && !data.days.length ? <Notice icon="document-text-outline" title="Rien à montrer pour cette période">Le rapport se remplit dès que la puce envoie des positions.</Notice> : null}
      {data?.days.length ? (
        <>
          <Txt v="headline">Les {title}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {figure(String(data.totals.alerts), data.totals.alerts > 1 ? 'alertes' : 'alerte')}
            {figure(distanceText(data.totals.distanceM), 'parcourus environ')}
            {figure(String(data.totals.daysWithData), data.totals.daysWithData > 1 ? 'jours avec positions' : 'jour avec positions')}
          </View>
          <Button label="Enregistrer en PDF" icon="download-outline" busy={pdf.busy} onPress={() => void pdf.run(() => savePdf(reportHtml(data, title)))} />
          {Platform.OS === 'web' ? <Txt v="small">Une fenêtre d’impression s’ouvre. Choisissez « Enregistrer en PDF ».</Txt> : null}
          {pdf.error ? <Notice tone="danger" icon="alert-circle" title={pdf.error} /> : null}
          {[...data.days].reverse().map((d) => (
            <Group key={d.date} title={reportDay(d.date).replace(/^./, (x) => x.toUpperCase())}>
              {d.events.map((e, i) => <Row key={i} icon={e.type === 'zone_exit' ? 'exit-outline' : 'enter-outline'} tone={e.type === 'zone_exit' ? 'accent' : 'ok'} title={`${e.type === 'zone_exit' ? 'Départ' : 'Arrivée'} : ${e.zoneName}`} detail={clock(e.at)} />)}
              <Row icon="walk-outline" tone="unknown" title={`Environ ${distanceText(d.distanceM)}`} detail={d.alerts ? `${d.alerts} ${d.alerts > 1 ? 'alertes' : 'alerte'}` : 'Aucune alerte'} />
              {d.silentMinutes ? <Row icon="cloud-offline-outline" tone="warn" title={`Sans signal pendant ${silence(d.silentMinutes)}`} /> : null}
            </Group>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
