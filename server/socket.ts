import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import mongoose from 'mongoose';
import { verifyToken, extractBearerToken } from './middleware/auth.ts';
import { User, type IUser } from './models/User.ts';
import { Conversation } from './models/Conversation.ts';
import {
  addUserSocket,
  removeUserSocket,
  getOnlineUserIds,
} from './presence.ts';
import {
  setSocketIO,
  getAuthorizedConversation,
  createAndBroadcastMessage,
  editAndBroadcastMessage,
  deleteAndBroadcastMessage,
  markConversationReadAndBroadcast,
  markPendingMessagesDeliveredForUser,
} from './messagingService.ts';
import {
  socketMessageSendSchema,
  socketMessageEditSchema,
  socketMessageDeleteSchema,
  socketConversationIdSchema,
  isValidObjectId,
} from './validation.ts';
import { env } from './env.ts';

interface SocketData {
  userId: string;
  userName: string;
}

function normalizeHost(header: string | string[] | undefined): string | null {
  if (!header) return null;
  const raw = Array.isArray(header) ? header[0] : header;
  const first = raw.split(',')[0]?.trim().toLowerCase();
  return first || null;
}

export function isAllowedOrigin(
  origin: string | undefined,
  requestHostHeader?: string | string[] | undefined
): boolean {
  if (!origin) return true; // non-browser / server-to-server / same-origin nav
  try {
    const url = new URL(origin);
    const originHost = url.host.toLowerCase();

    // Always allow exact same-origin requests (Render, custom domains, proxies)
    const requestHost = normalizeHost(requestHostHeader);
    if (requestHost && originHost === requestHost) return true;

    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return true;
    if (url.hostname.endsWith('.run.app')) return true;

    if (env.APP_URL) {
      try {
        const allowed = new URL(env.APP_URL);
        if (url.origin === allowed.origin) return true;
      } catch {
        // Ignore malformed APP_URL
      }
    }

    const renderExternalUrl = (process.env.RENDER_EXTERNAL_URL || '').trim();
    if (renderExternalUrl) {
      try {
        const renderUrl = new URL(renderExternalUrl);
        if (url.origin === renderUrl.origin) return true;
      } catch {
        // Ignore malformed RENDER_EXTERNAL_URL
      }
    }

    return false;
  } catch {
    return false;
  }
}

function getSocketErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return 'Request failed';
}

export function attachSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    allowRequest(req, callback) {
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      if (isAllowedOrigin(origin, host)) {
        callback(null, true);
      } else {
        callback('Origin not allowed', false);
      }
    },
    cors: {
      origin: true,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Authenticate every WebSocket connection using JWT before accepting it
  io.use(async (socket: Socket, next) => {
    try {
      const authToken =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : extractBearerToken(socket.handshake.headers.authorization);

      if (!authToken) {
        next(new Error('Authentication required'));
        return;
      }

      const payload = verifyToken(authToken);
      if (!isValidObjectId(payload.sub)) {
        next(new Error('Invalid session token'));
        return;
      }

      const user = await User.findById(payload.sub).select('name email').lean<IUser>();
      if (!user) {
        next(new Error('Account not found'));
        return;
      }

      (socket.data as SocketData).userId = String(user._id);
      (socket.data as SocketData).userName = user.name;
      next();
    } catch {
      next(new Error('Invalid or expired authentication token'));
    }
  });

  io.on('connection', async (socket: Socket) => {
    const data = socket.data as SocketData;
    const userId = data.userId;
    const userName = data.userName;

    // Personal room for user-scoped events (notifications, new conversations)
    await socket.join(`user:${userId}`);

    // Join all authorized conversation rooms immediately on connect
    const userConversations = await Conversation.find({
      participants: new mongoose.Types.ObjectId(userId),
    })
      .select('_id')
      .lean<Array<{ _id: mongoose.Types.ObjectId }>>();

    for (const conv of userConversations) {
      await socket.join(`conv:${String(conv._id)}`);
    }

    // Presence update
    const becameOnline = addUserSocket(userId, socket.id);
    if (becameOnline) {
      await User.findByIdAndUpdate(userId, {
        $set: { isOnline: true, lastSeen: new Date() },
      }).catch(() => {});
      socket.broadcast.emit('presence:update', {
        userId,
        isOnline: true,
        lastSeen: new Date().toISOString(),
      });
    }

    // Send authoritative online snapshot to newly connected client
    socket.emit('presence:snapshot', { onlineUserIds: getOnlineUserIds() });

    // Mark undelivered messages in this user's conversations as delivered
    markPendingMessagesDeliveredForUser(userId).catch(() => {});

    // Authorized room join (e.g., after being added to a new conversation)
    socket.on('conversation:join', async (raw, ack?: (res: unknown) => void) => {
      try {
        const parsed = socketConversationIdSchema.parse(raw);
        await getAuthorizedConversation(parsed.conversationId, userId);
        await socket.join(`conv:${parsed.conversationId}`);
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, error: getSocketErrorMessage(err) });
      }
    });

    socket.on('conversation:leave-room', (raw) => {
      const parsed = socketConversationIdSchema.safeParse(raw);
      if (parsed.success) {
        void socket.leave(`conv:${parsed.data.conversationId}`);
      }
    });

    // Typing indicators (strict membership check)
    socket.on('typing:start', async (raw) => {
      const parsed = socketConversationIdSchema.safeParse(raw);
      if (!parsed.success) return;
      try {
        await getAuthorizedConversation(parsed.data.conversationId, userId);
        socket.to(`conv:${parsed.data.conversationId}`).emit('typing:update', {
          conversationId: parsed.data.conversationId,
          userId,
          userName,
          isTyping: true,
        });
      } catch {
        // Unauthorized room access ignored silently
      }
    });

    socket.on('typing:stop', async (raw) => {
      const parsed = socketConversationIdSchema.safeParse(raw);
      if (!parsed.success) return;
      try {
        await getAuthorizedConversation(parsed.data.conversationId, userId);
        socket.to(`conv:${parsed.data.conversationId}`).emit('typing:update', {
          conversationId: parsed.data.conversationId,
          userId,
          userName,
          isTyping: false,
        });
      } catch {
        // Unauthorized room access ignored silently
      }
    });

    // Send message (real-time + MongoDB persisted + idempotent)
    socket.on('message:send', async (raw, ack?: (res: unknown) => void) => {
      try {
        const parsed = socketMessageSendSchema.parse(raw);
        const msg = await createAndBroadcastMessage({
          conversationId: parsed.conversationId,
          senderId: userId,
          content: parsed.content,
          clientTempId: parsed.clientTempId,
        });
        socket.to(`conv:${parsed.conversationId}`).emit('typing:update', {
          conversationId: parsed.conversationId,
          userId,
          userName,
          isTyping: false,
        });
        ack?.({ ok: true, message: msg });
      } catch (err) {
        ack?.({ ok: false, error: getSocketErrorMessage(err) });
      }
    });

    // Edit message
    socket.on('message:edit', async (raw, ack?: (res: unknown) => void) => {
      try {
        const parsed = socketMessageEditSchema.parse(raw);
        const msg = await editAndBroadcastMessage({
          conversationId: parsed.conversationId,
          messageId: parsed.messageId,
          userId,
          content: parsed.content,
        });
        ack?.({ ok: true, message: msg });
      } catch (err) {
        ack?.({ ok: false, error: getSocketErrorMessage(err) });
      }
    });

    // Delete message
    socket.on('message:delete', async (raw, ack?: (res: unknown) => void) => {
      try {
        const parsed = socketMessageDeleteSchema.parse(raw);
        const msg = await deleteAndBroadcastMessage({
          conversationId: parsed.conversationId,
          messageId: parsed.messageId,
          userId,
        });
        ack?.({ ok: true, message: msg });
      } catch (err) {
        ack?.({ ok: false, error: getSocketErrorMessage(err) });
      }
    });

    // Mark messages read
    socket.on('messages:read', async (raw, ack?: (res: unknown) => void) => {
      try {
        const parsed = socketConversationIdSchema.parse(raw);
        const result = await markConversationReadAndBroadcast({
          conversationId: parsed.conversationId,
          userId,
        });
        ack?.({ ok: true, ...result });
      } catch (err) {
        ack?.({ ok: false, error: getSocketErrorMessage(err) });
      }
    });

    // Disconnect handling
    socket.on('disconnect', async () => {
      const wentOffline = removeUserSocket(userId, socket.id);
      if (wentOffline) {
        const lastSeen = new Date();
        await User.findByIdAndUpdate(userId, {
          $set: { isOnline: false, lastSeen },
        }).catch(() => {});
        io.emit('presence:update', {
          userId,
          isOnline: false,
          lastSeen: lastSeen.toISOString(),
        });
      }
    });
  });

  setSocketIO(io);
  return io;
}
