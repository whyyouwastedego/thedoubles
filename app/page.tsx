"use client";

import DoubleLogo from "../components/brand/DoubleLogo";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace("/tools");
    });
  }, [router]);
  return (
    <main className="landing-page">
      <header className="landing-nav">
        <a className="landing-brand" href="/" aria-label="THE DOUBLE"><DoubleLogo style={{ height: 30, color: "var(--chrome)" }} /></a>
        <nav><a href="/decrypt">Дешифратор</a><a href="/account?next=tools">Войти</a></nav>
      </header>
      <section className="landing-hero">
        <p className="landing-kicker">СООБЩЕСТВО · ИДЕИ · ИНСТРУМЕНТЫ</p>
        <h1>Место для идей.<br/><span>Людей и открытий.</span></h1>
        <p className="landing-lead">TheDouble — пространство для общения, совместной работы и творчества. Обменивайтесь мыслями, собирайте идеи на общей доске, находите полезные инструменты и знакомьтесь с участниками.</p>
        <div className="landing-actions"><a className="landing-cta" href="/account?mode=signup">Присоединиться ↗</a><a className="landing-secondary" href="/decrypt">Попробовать дешифратор</a></div>
        <div className="landing-note">ОТКРЫТЫЙ ДОСТУП К БАЗОВОЙ РАСШИФРОВКЕ БЕЗ РЕГИСТРАЦИИ</div>
      </section>
      <section className="landing-features">
        <article><span>01 / COMMUNITY</span><h2>Общение</h2><p>Личные диалоги, обмен изображениями и знакомство с участниками.</p><a href="/account?mode=signup">Стать участником →</a></article>
        <article><span>02 / COLLABORATION</span><h2>Общая доска</h2><p>Собирайте идеи, заметки, схемы и наброски в одном пространстве.</p><a href="/account?mode=signup">Открыть возможности →</a></article>
        <article><span>03 / TOOLBOX</span><h2>Инструменты</h2><p>Полезные веб-инструменты для текста, файлов, паролей и повседневных задач.</p><a href="/decrypt">Посмотреть инструмент →</a></article>
      </section>
      <footer className="landing-footer"><DoubleLogo style={{ height: 24, color: "var(--chrome)" }} /><span>СООБЩЕСТВО ДЛЯ ЛЮБОПЫТНЫХ</span></footer>
    </main>
  );
}
