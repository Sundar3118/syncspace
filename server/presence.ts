// Real-time WebSocket presence tracker supporting multiple simultaneous tabs/devices per user.
const userSockets = new Map<string, Set<string>>();

export function addUserSocket(userId: string, socketId: string): boolean {
  let sockets = userSockets.get(userId);
  const wasOffline = !sockets || sockets.size === 0;
  if (!sockets) {
    sockets = new Set<string>();
    userSockets.set(userId, sockets);
  }
  sockets.add(socketId);
  return wasOffline;
}

export function removeUserSocket(userId: string, socketId: string): boolean {
  const sockets = userSockets.get(userId);
  if (!sockets) return false;
  sockets.delete(socketId);
  if (sockets.size === 0) {
    userSockets.delete(userId);
    return true;
  }
  return false;
}

export function isUserOnline(userId: string): boolean {
  const sockets = userSockets.get(userId);
  return Boolean(sockets && sockets.size > 0);
}

export function getOnlineUserIds(): string[] {
  return Array.from(userSockets.keys());
}

export function resetPresence(): void {
  userSockets.clear();
}
