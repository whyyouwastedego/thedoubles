"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import DoubleLogo from "./brand/DoubleLogo";

const links = [
  { href: "/feed", label: "Лента", icon: "◫", group: "СООБЩЕСТВО" },
  { href: "/chats", label: "Сообщения", icon: "✉", group: "СООБЩЕСТВО" },
  { href: "/account/settings", label: "Мой профиль", icon: "◎", group: "СООБЩЕСТВО" },
  { href: "/library", label: "Библиотека", icon: "▤", group: "РАБОТА" },
  { href: "/games", label: "Игры", icon: "♟", group: "РАБОТА" },
  { href: "/decrypt", label: "Дешифратор", icon: "⌘", group: "ИНСТРУМЕНТЫ" },
  { href: "/keys", label: "Генератор ключей", icon: "⌗", group: "ИНСТРУМЕНТЫ" },
  { href: "/passwords", label: "Генератор паролей", icon: "✳", group: "ИНСТРУМЕНТЫ" },
  { href: "/files", label: "Работа с файлами", icon: "▧", group: "ИНСТРУМЕНТЫ" },
  { href: "/feedback", label: "Обратная связь", icon: "↗", group: "ДРУГОЕ" }
];
const boardLink = { href: "/board", label: "Общая доска", icon: "▧", group: "РАБОТА" };

export default function AppSidebar() {
  const pathname = usePathname();
  const [profilePath, setProfilePath] = useState("/account/settings");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadSidebarAccess() {
      if (!supabase) return;
      const { data } = await supabase.auth.getUser();
      if (!active || !data.user) return;
      const [{ data: profile }, { data: admin }] = await Promise.all([
        supabase.from("profiles").select("username").eq("user_id", data.user.id).maybeSingle(),
        supabase.rpc("is_admin")
      ]);
      if (!active) return;
      if (profile?.username) setProfilePath("/profile/" + encodeURIComponent(profile.username));
      setIsAdmin(admin === true);
    }
    void loadSidebarAccess();
    return () => { active = false; };
  }, []);

  const visibleLinks = isAdmin
    ? [...links.slice(0, 3), boardLink, ...links.slice(3)]
    : links;

  return (
    <aside className="app-sidebar">
      <a className="sidebar-brand" href="/feed"><DoubleLogo style={{ height: 30, color: "var(--chrome)" }}/></a>
      <div className="sidebar-caption">ВАШЕ ПРОСТРАНСТВО</div>
      {["СООБЩЕСТВО", "РАБОТА", "ИНСТРУМЕНТЫ", "ДРУГОЕ"].map(group => (
        <section className="sidebar-group" key={group}>
          <p>{group}</p>
          {visibleLinks.filter(link => link.group === group).map(link => {
            const href = link.label === "Мой профиль" ? profilePath : link.href;
            const activeLink = pathname === href || (link.label === "Мой профиль" && pathname.startsWith("/profile/"));
            return (
              <a key={link.label} href={href} className={activeLink ? "sidebar-link active" : "sidebar-link"}>
                <span className="sidebar-icon">{link.icon}</span>
                <span>{link.label}</span>
              </a>
            );
          })}
        </section>
      ))}
      <a className="sidebar-account" href="/account/settings">Настройки аккаунта <span>↗</span></a>
    </aside>
  );
}
