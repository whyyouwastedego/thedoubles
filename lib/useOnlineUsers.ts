"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabase";

/** Subscribe to the ephemeral global presence channel. Tracking is owned by AppSidebar. */
export function useOnlineUsers() {
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase.channel("global-online-users", {
      config: { presence: { key: "observer-" + Math.random().toString(36).slice(2) } }
    });
    const sync = () => {
      const state = channel.presenceState();
      setOnlineUsers(new Set(Object.keys(state)));
    };
    channel.on("presence", { event: "sync" }, sync);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") sync();
    });
    return () => {
      void supabase!.removeChannel(channel);
    };
  }, []);

  return onlineUsers;
}
