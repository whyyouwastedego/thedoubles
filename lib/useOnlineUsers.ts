"use client";

import { useEffect, useState } from "react";

type PresenceEvent = CustomEvent<{ userIds?: string[] }>;

/** Reads the global online roster broadcast by the persistent workspace sidebar. */
export function useOnlineUsers() {
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());

  useEffect(() => {
    const update = (event: Event) => {
      const ids = (event as PresenceEvent).detail?.userIds || [];
      setOnlineUsers(new Set(ids));
    };
    window.addEventListener("online-users-updated", update);
    return () => window.removeEventListener("online-users-updated", update);
  }, []);

  return onlineUsers;
}
