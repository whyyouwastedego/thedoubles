"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";
import DoubleLogo from "./brand/DoubleLogo";

const PUBLIC_PATHS = ["/", "/decrypt", "/account"];
const isPublicPath = (pathname: string) => PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/profile/");

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    if (isPublicPath(pathname)) { setReady(true); return; }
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
      else if (!isPublicPath(pathname)) router.replace("/account?required=1");
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [pathname, router]);

  if (!isPublicPath(pathname) && !ready) {
    return <main className="access-loading"><DoubleLogo compact style={{color:"var(--chrome)",width:42,height:42,margin:"0 auto"}}/><p>Проверяем доступ…</p></main>;
  }
  return <>{children}</>;
}
