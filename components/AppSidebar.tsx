"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import DoubleLogo from "./brand/DoubleLogo";
import ThemeToggle from "./ThemeToggle";

type IconName = "feed" | "chat" | "profile" | "board" | "library" | "games" | "tools" | "feedback" | "search" | "bell" | "bookmark" | "notes" | "builder";

function SidebarIcon({ name }: { name: IconName }) {
  const common = { width: 19, height: 19, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<IconName, React.ReactNode> = {
    feed: <><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M8 8h8M8 12h8M8 16h4" /></>,
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z" /><path d="M8 11h8M8 14h5" /></>,
    profile: <><circle cx="12" cy="8" r="3.2" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></>,
    board: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18M15 3v18M3 9h18M3 15h18" /></>,
    library: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21Z" /><path d="M4 5.5V21M8 7h8M8 11h8" /></>,
    games: <><path d="M6.5 8h11a4 4 0 0 1 3.8 5.2l-1 3.2a2.5 2.5 0 0 1-4.1 1.1L14 15H10l-2.2 2.5a2.5 2.5 0 0 1-4.1-1.1l-1-3.2A4 4 0 0 1 6.5 8Z" /><path d="M7 11v4M5 13h4M16.5 11.5h.01M18.5 14h.01" /></>,
    tools: <><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><path d="M17 13v8M13 17h8"/></>,
    feedback: <><path d="M7 17 17 7M8 7h9v9" /><path d="M5 5v14h14" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    bookmark: <><path d="M6 4h12v17l-6-4-6 4z"/></>,
    notes: <><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></>,
    builder: <><path d="M4 20h16M6 16l9-9 3 3-9 9H6z"/><path d="m13.5 8.5 3 3"/></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

const links: { href: string; label: string; icon: IconName; group: string }[] = [
  { href: "/feed", label: "Лента", icon: "feed", group: "СООБЩЕСТВО" },
  { href: "/chats", label: "Сообщения", icon: "chat", group: "СООБЩЕСТВО" },
  { href: "/friends", label: "Друзья", icon: "profile", group: "СООБЩЕСТВО" },
  { href: "/search", label: "Поиск", icon: "search", group: "СООБЩЕСТВО" },
  { href: "/notifications", label: "Уведомления", icon: "bell", group: "СООБЩЕСТВО" },
  { href: "/bookmarks", label: "Закладки", icon: "bookmark", group: "СООБЩЕСТВО" },
  { href: "/account/settings", label: "Мой профиль", icon: "profile", group: "СООБЩЕСТВО" },
  { href: "/library", label: "Библиотека", icon: "library", group: "РАБОТА" },
  { href: "/games", label: "Игры", icon: "games", group: "РАБОТА" },
  { href: "/board", label: "Доска расследования", icon: "board", group: "РАБОТА" },
  { href: "/tools", label: "Все инструменты", icon: "tools", group: "ИНСТРУМЕНТЫ" },
  { href: "/feedback", label: "Обратная связь", icon: "feedback", group: "ДРУГОЕ" },
];

export default function AppSidebar() {
  const pathname = usePathname();
  const [profilePath, setProfilePath] = useState("/account/settings");
  const [isAdmin, setIsAdmin] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    const startPresence = async () => {
      const { data } = await supabase!.auth.getUser();
      if (!active || !data.user) return;
      channel = supabase!.channel("global-online-users", { config: { presence: { key: data.user.id } } });
      channel.on("presence", { event: "sync" }, () => {
        if (!active || !channel) return;
        window.dispatchEvent(new CustomEvent("online-users-updated", {
          detail: { userIds: Object.keys(channel.presenceState()) }
        }));
      });
      channel.subscribe(async status => {
        if (status === "SUBSCRIBED" && active) {
          await channel?.track({ online_at: new Date().toISOString() });
        }
      });
    };
    void startPresence();
    return () => {
      active = false;
      if (channel) void supabase!.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const refreshUnread = () => {
      void supabase!.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null)
        .then(({ count }) => { if (active) setUnreadCount(count || 0); });
    };
    window.addEventListener("notifications-updated", refreshUnread);
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user || !active) return;
      const [{ data: profile }, { data: admin }, { count: unread }] = await Promise.all([
        supabase!.from("profiles").select("username").eq("user_id", data.user.id).maybeSingle(),
        supabase!.rpc("is_admin"),
        supabase!.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
      ]);
      if (!active) return;
      if (profile?.username) setProfilePath("/profile/" + encodeURIComponent(profile.username));
      setIsAdmin(admin === true);
      setUnreadCount(unread || 0);
    });
    return () => { active = false; window.removeEventListener("notifications-updated", refreshUnread); };
  }, []);

  const mobileLinks: { href:string; label:string; icon:IconName }[] = [
    { href:"/feed",label:"Лента",icon:"feed" },
    { href:"/chats",label:"Чаты",icon:"chat" },
    { href:"/board",label:"Доска",icon:"board" },
    { href:"/library",label:"Книги",icon:"library" },
  ];

  return (
    <>
      {mobileOpen && <button type="button" className="sidebar-mobile-backdrop" aria-label="Закрыть меню" onClick={() => setMobileOpen(false)} />}
      <aside className={"app-sidebar" + (mobileOpen ? " mobile-open" : "")}>
        <button type="button" className="sidebar-menu-toggle" aria-label="Закрыть меню" aria-expanded={mobileOpen} onClick={() => setMobileOpen(false)}>×</button>
        <a className="sidebar-brand" href="/feed"><DoubleLogo style={{ height: 30, color: "var(--chrome)" }} /></a>
        <div className="sidebar-caption">ВАШЕ ПРОСТРАНСТВО</div>
        {["СООБЩЕСТВО", "РАБОТА", "ИНСТРУМЕНТЫ", "ДРУГОЕ"].map((group) => {
          const groupLinks = links.filter((link) => link.group === group);
          if (!groupLinks.length) return null;
          return (
            <section className="sidebar-group" key={group}>
              <p>{group}</p>
              {groupLinks.map((link) => {
                const href = link.label === "Мой профиль" ? profilePath : link.href;
                const active = pathname === href || (link.href === "/tools" && pathname.startsWith("/tools/")) || (link.label === "Мой профиль" && pathname.startsWith("/profile/"));
                return (
                  <a key={link.label} href={href} onClick={() => setMobileOpen(false)} className={active ? "sidebar-link active" : "sidebar-link"}>
                    <span className="sidebar-icon"><SidebarIcon name={link.icon} /></span>
                    <span>{link.label}</span>{link.href === "/notifications" && unreadCount > 0 && <span className="sidebar-unread-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
                  </a>
                );
              })}
            </section>
          );
        })}
        {isAdmin && <a className={pathname === "/admin" ? "sidebar-link active sidebar-admin-link" : "sidebar-link sidebar-admin-link"} href="/admin" onClick={() => setMobileOpen(false)}><span className="sidebar-icon">⚙</span><span>Админ-панель</span></a>}
        <a className="sidebar-account" href="/account/settings" onClick={() => setMobileOpen(false)}>Настройки аккаунта <span>↗</span></a>
        <ThemeToggle />
      </aside>
      <nav className="sidebar-mobile-dock" aria-label="Быстрая навигация">
        {mobileLinks.map((link) => (
          <a key={link.href} href={link.href} onClick={() => setMobileOpen(false)} className={pathname === link.href || (link.href === "/tools" && pathname.startsWith("/tools/")) ? "active" : ""}>
            <span className="sidebar-icon"><SidebarIcon name={link.icon}/></span>
            <span>{link.label}</span>
          </a>
        ))}
        <button type="button" onClick={() => setMobileOpen(true)} aria-label="Открыть меню" aria-expanded={mobileOpen}>
          <span className="sidebar-icon"><SidebarIcon name="tools"/></span><span>Ещё</span>
          {unreadCount > 0 && <i>{unreadCount > 99 ? "99+" : unreadCount}</i>}
        </button>
      </nav>
    </>
  );
}
