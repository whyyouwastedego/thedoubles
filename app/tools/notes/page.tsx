"use client";
import { useEffect } from "react";
export default function NotesPage(){useEffect(()=>{window.location.replace("/board?panel=notes");},[]);return <main className="tool-page"><section className="tool-content"><p className="tool-intro">Открываем заметки на общей доске…</p><a href="/board?panel=notes">Открыть заметки</a></section></main>;}
