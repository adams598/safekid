import { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { findSession } from './auth';
import { Context } from './context';

/** Server to client only: clients never send positions or alerts through the socket. */
export function attachRealtime(http: HttpServer, ctx: Context): Server {
  const origins = ctx.config.webOrigins;
  const io = new Server(http, { cors: { origin: ctx.config.isProduction ? origins : true }, maxHttpBufferSize: 10_000 });
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const auth = typeof token === 'string' ? await findSession(ctx, token) : null;
      if (!auth) return next(new Error('signed_out'));
      await socket.join([`user:${auth.userId}`, `session:${auth.sessionId}`]);
      next();
    } catch {
      next(new Error('server'));
    }
  });
  ctx.notifyUsers = (userIds, event) => {
    if (userIds.length) io.to(userIds.map((id) => `user:${id}`)).emit('changed', event);
  };
  ctx.disconnectSession = (sessionId) => io.in(`session:${sessionId}`).disconnectSockets(true);
  return io;
}
