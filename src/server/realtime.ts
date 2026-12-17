import type {Server as HttpServer, IncomingMessage} from 'node:http';
import {WebSocket, WebSocketServer} from 'ws';
import {parseCookieHeader, verifySessionToken} from './auth.ts';
import {db} from './db.ts';

interface ClientMeta {
  ws: WebSocket;
  userId: string;
  restaurantId: string;
  role: string;
}

const clients = new Set<ClientMeta>();

export interface RealtimeEventPayload {
  event:
    | 'order:created'
    | 'order:updated'
    | 'order:adjusted'
    | 'table:updated'
    | 'bill:created'
    | 'payment:created'
    | 'notification:created'
    | 'menu:updated'
    | 'staff:updated';
  restaurantId: string;
  data?: Record<string, unknown>;
  timestamp: string;
}

export function attachRealtimeServer(server: HttpServer): void {
  const wss = new WebSocketServer({noServer: true});

  server.on('upgrade', (request: IncomingMessage, socket, head) => {
    try {
      const url = new URL(request.url || '/', 'http://localhost:3000');
      if (url.pathname !== '/ws') {
        return;
      }

      const queryToken = url.searchParams.get('token');
      const cookies = parseCookieHeader(request.headers.cookie);
      const token = queryToken || cookies['rms_session'] || null;
      const verified = verifySessionToken(token);
      const restaurantId = url.searchParams.get('restaurantId') || '';

      if (!verified || !restaurantId) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const userRow = db
        .prepare('SELECT id, is_platform_admin, is_active, session_version FROM user_profiles WHERE id = ?')
        .get(verified.uid) as
        | {id: string; is_platform_admin: number; is_active: number; session_version: number}
        | undefined;

      if (!userRow || !userRow.is_active || userRow.session_version !== verified.ver) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      let role = 'admin';
      if (!userRow.is_platform_admin) {
        const mem = db
          .prepare(
            `SELECT m.role
             FROM restaurant_memberships m
             JOIN restaurants r ON r.id = m.restaurant_id
             WHERE m.restaurant_id = ? AND m.user_id = ? AND m.status = 'active' AND r.status = 'active'`
          )
          .get(restaurantId, userRow.id) as {role: string} | undefined;

        if (!mem) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
        role = mem.role;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        const meta: ClientMeta = {
          ws,
          userId: userRow.id,
          restaurantId,
          role,
        };
        clients.add(meta);

        ws.send(
          JSON.stringify({
            event: 'connected',
            restaurantId,
            role,
            timestamp: new Date().toISOString(),
          })
        );

        ws.on('close', () => {
          clients.delete(meta);
        });

        ws.on('error', () => {
          clients.delete(meta);
        });
      });
    } catch {
      socket.destroy();
    }
  });
}

export function broadcastToRestaurant(
  restaurantId: string,
  event: RealtimeEventPayload['event'],
  data?: Record<string, unknown>
): void {
  const message = JSON.stringify({
    event,
    restaurantId,
    data: data ?? {},
    timestamp: new Date().toISOString(),
  } satisfies RealtimeEventPayload);

  for (const client of clients) {
    if (client.restaurantId === restaurantId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(message);
    }
  }
}
