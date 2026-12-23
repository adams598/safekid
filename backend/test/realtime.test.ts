import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { io as connect, Socket } from 'socket.io-client';
import { expect, test } from 'vitest';
import { attachRealtime } from '../src/realtime';
import { setup } from './helpers';

test('live updates reach members only, stop at removal, and clients cannot forge an SOS', async () => {
  const w = await setup();
  const http = createServer(w.app);
  const io = attachRealtime(http, w.ctx);
  await new Promise<void>((r) => http.listen(0, r));
  const url = `http://localhost:${(http.address() as AddressInfo).port}`;
  const open = (token?: string) =>
    new Promise<{ socket: Socket; events: any[]; error?: string }>((resolve) => {
      const socket = connect(url, { auth: { token }, reconnection: false, transports: ['websocket'], forceNew: true });
      const events: any[] = [];
      socket.on('changed', (e) => events.push(e));
      socket.on('connect', () => resolve({ socket, events }));
      socket.on('connect_error', (e) => resolve({ socket, events, error: e.message }));
    });
  const settle = () => new Promise((r) => setTimeout(r, 150));

  const mum = await w.user('Marie');
  const dad = await w.user('Paul');
  const spy = await w.user('X');
  const id = await w.child(mum);
  const chip = await w.chip(mum, id);
  await w.join(mum, id, dad);
  expect((await open()).error).toBe('signed_out');
  expect((await open('faux')).error).toBe('signed_out');

  const [m, d, s] = [await open(mum.token), await open(dad.token), await open(spy.token)];
  s.socket.emit('chip:sos', null);
  s.socket.emit('subscribe:child', id);
  await chip.at(0);
  await settle();
  expect(m.events).toEqual([{ childId: id, reason: 'position' }]);
  expect(d.events).toEqual(m.events);
  expect(s.events).toEqual([]);

  await mum.call('delete', `/api/children/${id}/members/${dad.id}`);
  await settle();
  expect(d.events.at(-1).reason).toBe('membership');
  const count = d.events.length;
  w.wait(60);
  await chip.at(0);
  await settle();
  expect(d.events).toHaveLength(count);

  await mum.call('post', '/api/me/logout');
  await settle();
  expect(m.socket.connected).toBe(false);
  expect(await w.alerts(dad)).toEqual([]);
  [m, d, s].forEach((c) => c.socket.close());
  await io.close();
  await w.ctx.db.close();
});
