"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import DoubleLogo from "./brand/DoubleLogo";
import ThemeToggle from "./ThemeToggle";

type IconName = "feed" | "chat" | "profile" | "board" | "library" | "games" | "decrypt" | "keys" | "passwords" | "files" | "feedback";

function SidebarIcon({ name }: { name: IconName }) {
  const common = { width: 19, height: 19, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<IconName, React.ReactNode> = {
    feed: <><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M8 8h8M8 12h8M8 16h4" /></>,
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z" /><path d="M8 11h8M8 14h5" /></>,
    profile: <><circle cx="12" cy="8" r="3.2" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></>,
    board: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18M15 3v18M3 9h18M3 15h18" /></>,
    library: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21Z" /><path d="M4 5.5V21M8 7h8M8 11h8" /></>,
    games: <><path d="M6.5 8h11a4 4 0 0 1 3.8 5.2l-1 3.2a2.5 2.5 0 0 1-4.1 1.1L14 15H10l-2.2 2.5a2.5 2.5 0 0 1-4.1-1.1l-1-3.2A4 4 0 0 1 6.5 8Z" /><path d="M7 11v4M5 13h4M16.5 11.5h.01M18.5 14h.01" /></>,
    decrypt: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
    keys: <><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M16 7l2 2M13.5 9.5l2 2" /></>,
    passwords: <><circle cx="12" cy="12" r="9" /><path d="M12 7v10M7 12h10" /></>,
    files: <><path d="M4 4h6l2 2h8v14H4Z" /><path d="M4 9h16" /></>,
    feedback: <><path d="M7 17 17 7M8 7h9v9" /><path d="M5 5v14h14" /></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

const links: { href: string; label: string; icon: IconName; group: string }[] = [
  { href: "/feed", label: "Лента", icon: "feed", group: "СООБЩЕСТВО" },
  { href: "/chats", label: "Сообщения", icon: "chat", group: "СООБЩЕСТВО" },
  { href: "/account/settings", label: "Мой профиль", icon: "profile", group: "СООБЩЕСТВО" },
  { href: "/board", label: "Общая доска", icon: "board", group: "РАБОТА" },
  { href: "/library", label: "Библиотека", icon: "library", group: "РАБОТА" },
  { href: "/games", label: "Игры", icon: "games", group: "РАБОТА" },
  { href: "/decrypt", label: "Дешифратор", icon: "decrypt", group: "ИНСТРУМЕНТЫ" },
  { href: "/keys", label: "Генератор ключей", icon: "keys", group: "ИНСТРУМЕНТЫ" },
  { href: "/passwords", label: "Генератор паролей", icon: "passwords", group: "ИНСТРУМЕНТЫ" },
  { href: "/files", label: "Работа с файлами", icon: "files", group: "ИНСТРУМЕНТЫ" },
  { href: "/feedback", label: "Обратная связь", icon: "feedback", group: "ДРУГОЕ" },
];

export default function AppSidebar() {
  const pathname = usePathname();
  const [profilePath, setProfilePath] = useState("/account/settings");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user || !active) return;
      const [{ data: profile }, { data: admin }] = await Promise.all([
        supabase!.from("profiles").select("username").eq("user_id", data.user.id).maybeSingle(),
        supabase!.rpc("is_admin"),
      ]);
      if (!active) return;
      if (profile?.username) setProfilePath("/profile/" + encodeURIComponent(profile.username));
      setIsAdmin(admin === true);
    });
    return () => { active = false; };
  }, []);

  return (
    <aside className="app-sidebar">
      <a className="sidebar-brand" href="/feed"><DoubleLogo style={{ height: 30, color: "var(--chrome)" }} /></a>
      <div className="sidebar-caption">ВАШЕ ПРОСТРАНСТВО</div>
      {["СООБЩЕСТВО", "РАБОТА", "ИНСТРУМЕНТЫ", "ДРУГОЕ"].map((group) => {
        const groupLinks = links.filter((link) => link.group === group && (link.href !== "/board" || isAdmin));
        if (!groupLinks.length) return null;
        return (
          <section className="sidebar-group" key={group}>
            <p>{group}</p>
            {groupLinks.map((link) => {
              const href = link.label === "Мой профиль" ? profilePath : link.href;
              const active = pathname === href || (link.label === "Мой профиль" && pathname.startsWith("/profile/"));
              return (
                <a key={link.label} href={href} className={active ? "sidebar-link active" : "sidebar-link"}>
                  <span className="sidebar-icon"><SidebarIcon name={link.icon} /></span>
                  <span>{link.label}</span>
                </a>
              );
            })}
          </section>
        );
      })}
      <a className="sidebar-account" href="/account/settings">Настройки аккаунта <span>↗</span></a>
      <ThemeToggle />
    </aside>
  );
}
