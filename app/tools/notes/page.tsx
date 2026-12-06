"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";

type Note = { id: string; title: string; content: string; updated_at: string };

export default function NotesPage() {
  const [userId, setUserId] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState("Загружаем заметки…");
  const [busy, setBusy] = useState(false);

  async function load(uid = userId) {
    if (!supabase || !uid) return;
    const { data, error } = await supabase.from("private_notes").select("id,title,content,updated_at").eq("user_id", uid).order("updated_at", { ascending: false });
    if (error) setNotice("Не удалось загрузить заметки. Примените миграцию personal_tools_presence.");
    else { setNotes((data || []) as Note[]); setNotice(""); }
  }
  useEffect(() => {
    if (!supabase) { setNotice("Supabase не подключён."); return; }
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { setNotice("Войдите в аккаунт."); return; }
      setUserId(data.user.id);
      void load(data.user.id);
    });
  }, []);

  async function save() {
    if (!supabase || !userId || !content.trim() || busy) return;
    setBusy(true);
    const values = { title: title.trim().slice(0,160), content: content.trim(), updated_at: new Date().toISOString() };
    const result = editing
      ? await supabase.from("private_notes").update(values).eq("id", editing).eq("user_id", userId)
      : await supabase.from("private_notes").insert({ ...values, user_id: userId });
    if (result.error) setNotice("Не удалось сохранить. Проверьте, что SQL-миграция применена: " + result.error.message);
    else { setTitle(""); setContent(""); setEditing(null); await load(); }
    setBusy(false);
  }
  function edit(note: Note) { setEditing(note.id); setTitle(note.title); setContent(note.content); window.scrollTo({ top: 0, behavior: "smooth" }); }
  async function remove(id: string) {
    if (!supabase || !window.confirm("Удалить заметку?")) return;
    const { error } = await supabase.from("private_notes").delete().eq("id", id).eq("user_id", userId);
    if (error) setNotice(error.message); else await load();
  }

  return <main className="tool-page personal-tool-page"><section className="tool-content personal-tool-content">
    <div className="tool-eyebrow">THE DOUBLE / PRIVATE WORKSPACE</div>
    <div className="personal-tool-heading"><div><h1>Личные заметки</h1><p className="tool-intro">Черновики, идеи и записи — видны только вам.</p></div><a className="tool-secondary" href="/tools">Все инструменты</a></div>
    {notice && <p className="tool-status">{notice}</p>}
    <section className="personal-tool-editor"><div className="personal-tool-kicker">{editing ? "РЕДАКТИРОВАНИЕ" : "НОВАЯ ЗАМЕТКА"}</div>
      <input className="tool-input" value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} placeholder="Заголовок (необязательно)"/>
      <textarea className="tool-textarea notes-editor" value={content} onChange={e=>setContent(e.target.value)} maxLength={20000} placeholder="Запишите свою мысль…"/>
      <div className="personal-tool-actions">{editing && <button className="tool-secondary" type="button" onClick={()=>{setEditing(null);setTitle("");setContent("");}}>Отмена</button>}<button className="tool-primary" type="button" disabled={!content.trim()||busy} onClick={()=>void save()}>{busy?"Сохраняем…":editing?"Сохранить изменения":"Сохранить заметку"}</button></div>
    </section>
    <div className="personal-tool-list-heading"><h2>Ваши записи</h2><span>{notes.length}</span></div>
    <div className="notes-grid">{notes.map(note=><article className="note-card" key={note.id}><div className="note-card-top"><time>{new Date(note.updated_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</time><div><button type="button" onClick={()=>edit(note)}>Изменить</button><button type="button" onClick={()=>void remove(note.id)}>Удалить</button></div></div>{note.title&&<h3>{note.title}</h3>}<p>{note.content}</p></article>)}</div>
    {!notes.length&&!notice&&<p className="personal-tool-empty">Пока нет заметок. Создайте первую запись выше.</p>}
  </section></main>;
}
