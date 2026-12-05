"use client";

import DoubleLogo from "./brand/DoubleLogo";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";

const PUBLIC_PATHS = ["/", "/decrypt", "/account"];

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    if (PUBLIC_PATHS.includes(pathname)) { setReady(true); return; }
    setReady(false);
    if (!supabase) { router.replace("/account"); return; }

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session) setReady(true);
      else router.replace("/account?required=1");
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session) setReady(true);
      else if (!PUBLIC_PATHS.includes(pathname)) router.replace("/account?required=1");
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [pathname, router]);

  if (!PUBLIC_PATHS.includes(pathname) && !ready) {
    return <main className="access-loading"><DoubleLogo compact style={{height: 34, color: "var(--chrome)"}} /><p>Проверяем доступ…</p></main>;
  }
  return <>{children}</>;
}
