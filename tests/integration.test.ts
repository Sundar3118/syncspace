import assert from 'node:assert/strict';
import { io as createClient, type Socket } from 'socket.io-client';
import { connectDatabase, disconnectDatabase } from '../server/db.ts';
import { createSyncSpaceServer } from '../server/app.ts';
import { resetPresence } from '../server/presence.ts';

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

function waitForConnect(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 4000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function runTests() {
  let passed = 0;
  async function check(name: string, fn: () => Promise<void>) {
    await fn();
    passed++;
    console.log(`PASS ${passed}: ${name}`);
  }

  await connectDatabase();
  const { httpServer, io, finalizeErrorHandler } = createSyncSpaceServer();
  finalizeErrorHandler();

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function apiCall(
    path: string,
    opts: { method?: string; token?: string; body?: unknown } = {}
  ) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  let aliceToken = '';
  let aliceId = '';
  let bobToken = '';
  let bobId = '';
  let charlieToken = '';
  let charlieId = '';
  let directConvId = '';
  let groupConvId = '';
  let sentMsgId = '';

  const sockets: Socket[] = [];

  try {
    await check('Health endpoint responds ok', async () => {
      const { status, json } = await apiCall('/api/health');
      assert.equal(status, 200);
      assert.equal(json.status, 'ok');
      assert.ok(json.database === 'atlas' || json.database === 'embedded');
    });

    await check('Registration creates users and never exposes passwords', async () => {
      const r1 = await apiCall('/api/auth/register', {
        method: 'POST',
        body: { name: 'Alice Carter', email: 'alice@syncspace.test', password: 'Password123!' },
      });
      assert.equal(r1.status, 201);
      assert.ok(r1.json.token);
      assert.equal(r1.json.user.passwordHash, undefined);
      assert.equal(r1.json.user.password, undefined);
      aliceToken = r1.json.token;
      aliceId = r1.json.user.id;

      const r2 = await apiCall('/api/auth/register', {
        method: 'POST',
        body: { name: 'Bob Lin', email: 'bob@syncspace.test', password: 'Password123!' },
      });
      assert.equal(r2.status, 201);
      bobToken = r2.json.token;
      bobId = r2.json.user.id;

      const r3 = await apiCall('/api/auth/register', {
        method: 'POST',
        body: { name: 'Charlie Day', email: 'charlie@syncspace.test', password: 'Password123!' },
      });
      assert.equal(r3.status, 201);
      charlieToken = r3.json.token;
      charlieId = r3.json.user.id;
    });

    await check('Duplicate email registration is rejected', async () => {
      const dup = await apiCall('/api/auth/register', {
        method: 'POST',
        body: { name: 'Alice Clone', email: 'ALICE@syncspace.test', password: 'Password123!' },
      });
      assert.equal(dup.status, 409);
    });

    await check('Login verifies password and rejects bad credentials', async () => {
      const bad = await apiCall('/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@syncspace.test', password: 'WrongPassword' },
      });
      assert.equal(bad.status, 401);

      const good = await apiCall('/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@syncspace.test', password: 'Password123!' },
      });
      assert.equal(good.status, 200);
      assert.ok(good.json.token);
      assert.equal(good.json.user.passwordHash, undefined);
    });

    await check('Unauthenticated REST requests are blocked', async () => {
      const res = await apiCall('/api/conversations');
      assert.equal(res.status, 401);
    });

    await check('Profile update persists changes', async () => {
      const upd = await apiCall('/api/auth/me', {
        method: 'PATCH',
        token: aliceToken,
        body: { title: 'Staff Engineer', bio: 'Leading real-time systems' },
      });
      assert.equal(upd.status, 200);
      assert.equal(upd.json.user.title, 'Staff Engineer');
      assert.equal(upd.json.user.bio, 'Leading real-time systems');
    });

    await check('Socket.io rejects unauthenticated handshake', async () => {
      const badSocket = createClient(baseUrl, {
        transports: ['websocket'],
        reconnection: false,
      });
      await assert.rejects(() => waitForConnect(badSocket));
      badSocket.close();
    });

    const aliceSocket = createClient(baseUrl, {
      auth: { token: aliceToken },
      transports: ['websocket'],
      reconnection: false,
    });
    const bobSocket = createClient(baseUrl, {
      auth: { token: bobToken },
      transports: ['websocket'],
      reconnection: false,
    });
    sockets.push(aliceSocket, bobSocket);

    await check('Authenticated Socket.io connects and broadcasts online presence', async () => {
      await waitForConnect(aliceSocket);
      const presencePromise = waitForEvent<{ userId: string; isOnline: boolean }>(
        aliceSocket,
        'presence:update'
      );
      await waitForConnect(bobSocket);
      const presence = await presencePromise;
      assert.equal(presence.userId, bobId);
      assert.equal(presence.isOnline, true);
    });

    await check('Direct 1-to-1 conversation creation is idempotent', async () => {
      const c1 = await apiCall('/api/conversations/direct', {
        method: 'POST',
        token: aliceToken,
        body: { userId: bobId },
      });
      assert.equal(c1.status, 201);
      directConvId = c1.json.conversation.id;

      const c2 = await apiCall('/api/conversations/direct', {
        method: 'POST',
        token: bobToken,
        body: { userId: aliceId },
      });
      assert.equal(c2.status, 200);
      assert.equal(c2.json.conversation.id, directConvId);
    });

    await check('Typing indicator broadcasts over WebSocket to peer', async () => {
      const typingPromise = waitForEvent<{ conversationId: string; userId: string; isTyping: boolean }>(
        bobSocket,
        'typing:update'
      );
      aliceSocket.emit('typing:start', { conversationId: directConvId });
      const evt = await typingPromise;
      assert.equal(evt.conversationId, directConvId);
      assert.equal(evt.userId, aliceId);
      assert.equal(evt.isTyping, true);
    });

    await check('Real-time messaging delivers, persists in MongoDB, and sends notification', async () => {
      const msgPromise = waitForEvent<{ id: string; content: string; deliveredTo: string[] }>(
        bobSocket,
        'message:new'
      );
      const notifPromise = waitForEvent<{ type: string; conversationId: string }>(
        bobSocket,
        'notification:new'
      );

      const ack = await new Promise<{ ok: boolean; message: { id: string } }>((resolve) => {
        aliceSocket.emit(
          'message:send',
          { conversationId: directConvId, content: 'Hello Bob, testing real-time sync!', clientTempId: 'temp-1' },
          resolve
        );
      });
      assert.equal(ack.ok, true);
      sentMsgId = ack.message.id;

      const received = await msgPromise;
      assert.equal(received.id, sentMsgId);
      assert.equal(received.content, 'Hello Bob, testing real-time sync!');
      assert.ok(received.deliveredTo.includes(bobId));

      const notif = await notifPromise;
      assert.equal(notif.type, 'message');
      assert.equal(notif.conversationId, directConvId);

      // Confirm idempotency on duplicate clientTempId
      const dupAck = await new Promise<{ ok: boolean; message: { id: string } }>((resolve) => {
        aliceSocket.emit(
          'message:send',
          { conversationId: directConvId, content: 'Hello Bob, testing real-time sync!', clientTempId: 'temp-1' },
          resolve
        );
      });
      assert.equal(dupAck.message.id, sentMsgId);

      // Confirm history persisted in MongoDB
      const hist = await apiCall(`/api/conversations/${directConvId}/messages`, { token: bobToken });
      assert.equal(hist.status, 200);
      assert.equal(hist.json.messages.length, 1);
    });

    await check('Read receipts broadcast and reset unread count', async () => {
      const readPromise = waitForEvent<{ conversationId: string; userId: string; messageIds: string[] }>(
        aliceSocket,
        'messages:read'
      );
      bobSocket.emit('messages:read', { conversationId: directConvId });
      const receipt = await readPromise;
      assert.equal(receipt.userId, bobId);
      assert.ok(receipt.messageIds.includes(sentMsgId));

      const list = await apiCall('/api/conversations', { token: bobToken });
      const dm = list.json.conversations.find((c: { id: string }) => c.id === directConvId);
      assert.equal(dm.unreadCount, 0);
    });

    await check('Access control isolates private conversations from outsiders', async () => {
      const readAttempt = await apiCall(`/api/conversations/${directConvId}/messages`, {
        token: charlieToken,
      });
      assert.equal(readAttempt.status, 403);

      const postAttempt = await apiCall(`/api/conversations/${directConvId}/messages`, {
        method: 'POST',
        token: charlieToken,
        body: { content: 'Unauthorized message' },
      });
      assert.equal(postAttempt.status, 403);

      const editAttempt = await apiCall(`/api/conversations/${directConvId}/messages/${sentMsgId}`, {
        method: 'PATCH',
        token: bobToken,
        body: { content: 'Tampered' },
      });
      assert.equal(editAttempt.status, 403);
    });

    await check('Message edit and soft delete sync in real time', async () => {
      const editPromise = waitForEvent<{ id: string; content: string; editedAt: string | null }>(
        bobSocket,
        'message:updated'
      );
      aliceSocket.emit('message:edit', {
        conversationId: directConvId,
        messageId: sentMsgId,
        content: 'Hello Bob (edited)!',
      });
      const edited = await editPromise;
      assert.equal(edited.content, 'Hello Bob (edited)!');
      assert.ok(edited.editedAt);

      const delPromise = waitForEvent<{ id: string; isDeleted: boolean }>(
        bobSocket,
        'message:deleted'
      );
      aliceSocket.emit('message:delete', {
        conversationId: directConvId,
        messageId: sentMsgId,
      });
      const deleted = await delPromise;
      assert.equal(deleted.isDeleted, true);
    });

    await check('Group creation, messaging, and member management enforce admin roles', async () => {
      const grp = await apiCall('/api/conversations/group', {
        method: 'POST',
        token: aliceToken,
        body: {
          name: 'Core Engineering',
          description: 'Team channel',
          memberIds: [bobId],
        },
      });
      assert.equal(grp.status, 201);
      groupConvId = grp.json.conversation.id;

      // Non-admin Bob cannot add Charlie
      const forbiddenAdd = await apiCall(`/api/conversations/${groupConvId}/members`, {
        method: 'POST',
        token: bobToken,
        body: { memberIds: [charlieId] },
      });
      assert.equal(forbiddenAdd.status, 403);

      // Admin Alice adds Charlie
      const allowedAdd = await apiCall(`/api/conversations/${groupConvId}/members`, {
        method: 'POST',
        token: aliceToken,
        body: { memberIds: [charlieId] },
      });
      assert.equal(allowedAdd.status, 200);
      assert.equal(allowedAdd.json.conversation.participants.length, 3);

      // Admin Alice removes Charlie
      const removeRes = await apiCall(`/api/conversations/${groupConvId}/members/${charlieId}`, {
        method: 'DELETE',
        token: aliceToken,
      });
      assert.equal(removeRes.status, 200);
      assert.equal(removeRes.json.conversation.participants.length, 2);

      // Group message delivered to Bob
      const grpMsgPromise = waitForEvent<{ conversationId: string; content: string }>(
        bobSocket,
        'message:new'
      );
      aliceSocket.emit('message:send', {
        conversationId: groupConvId,
        content: 'Welcome to Core Engineering!',
      });
      const grpMsg = await grpMsgPromise;
      assert.equal(grpMsg.conversationId, groupConvId);
      assert.equal(grpMsg.content, 'Welcome to Core Engineering!');
    });

    await check('Group admin role changes, self-leave, notifications, and safe user search work', async () => {
      // Promote Bob to admin, then demote
      const promote = await apiCall(`/api/conversations/${groupConvId}/members/${bobId}/role`, {
        method: 'POST',
        token: aliceToken,
        body: { role: 'admin' },
      });
      assert.equal(promote.status, 200);
      assert.ok(promote.json.conversation.admins.includes(bobId));

      const demote = await apiCall(`/api/conversations/${groupConvId}/members/${bobId}/role`, {
        method: 'POST',
        token: aliceToken,
        body: { role: 'member' },
      });
      assert.equal(demote.status, 200);
      assert.ok(!demote.json.conversation.admins.includes(bobId));

      // Safe user search (normal + regex special characters)
      const searchNormal = await apiCall('/api/users?q=Bob', { token: aliceToken });
      assert.equal(searchNormal.status, 200);
      assert.equal(searchNormal.json.users.length, 1);
      assert.equal(searchNormal.json.users[0].passwordHash, undefined);

      const searchRegex = await apiCall('/api/users?q=' + encodeURIComponent('.*[(unclosed'), { token: aliceToken });
      assert.equal(searchRegex.status, 200);
      assert.equal(searchRegex.json.users.length, 0);

      // Notifications read-all & clear
      const notifList = await apiCall('/api/notifications', { token: bobToken });
      assert.equal(notifList.status, 200);
      assert.ok(notifList.json.notifications.length > 0);

      const readAll = await apiCall('/api/notifications/read-all', {
        method: 'POST',
        token: bobToken,
      });
      assert.equal(readAll.status, 200);

      const afterRead = await apiCall('/api/notifications', { token: bobToken });
      assert.equal(afterRead.json.unreadCount, 0);

      // Self-leave group
      const leaveRes = await apiCall(`/api/conversations/${groupConvId}/members/${bobId}`, {
        method: 'DELETE',
        token: bobToken,
      });
      assert.equal(leaveRes.status, 200);
      assert.equal(leaveRes.json.left, true);

      // Removed user can no longer read group history
      const blockedAfterLeave = await apiCall(`/api/conversations/${groupConvId}/messages`, {
        token: bobToken,
      });
      assert.equal(blockedAfterLeave.status, 403);
    });

    await check('Message history persists across logout and fresh login', async () => {
      const logoutRes = await apiCall('/api/auth/logout', { method: 'POST', token: aliceToken });
      assert.equal(logoutRes.status, 200);

      const relogin = await apiCall('/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@syncspace.test', password: 'Password123!' },
      });
      assert.equal(relogin.status, 200);

      const history = await apiCall(`/api/conversations/${groupConvId}/messages`, {
        token: relogin.json.token,
      });
      assert.equal(history.status, 200);
      assert.equal(history.json.messages.length, 1);
      assert.equal(history.json.messages[0].content, 'Welcome to Core Engineering!');
    });

    await check('Disconnecting last socket broadcasts offline presence', async () => {
      const offlinePromise = waitForEvent<{ userId: string; isOnline: boolean }>(
        aliceSocket,
        'presence:update'
      );
      bobSocket.disconnect();
      const offline = await offlinePromise;
      assert.equal(offline.userId, bobId);
      assert.equal(offline.isOnline, false);
    });

    console.log(`\nALL ${passed} INTEGRATION TESTS PASSED`);
  } finally {
    for (const s of sockets) {
      if (s.connected) s.disconnect();
    }
    await new Promise((r) => setTimeout(r, 150));
    resetPresence();
    io.close();
    httpServer.close();
    await disconnectDatabase();
  }
}

runTests().catch((err) => {
  console.error('TEST SUITE FAILED:', err);
  process.exit(1);
});
