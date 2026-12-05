"use client";

import DoubleLogo from "../../components/brand/DoubleLogo";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Book = { id: string; title: string; author: string | null; genre: string | null; description: string | null; content: string | null; source_url: string | null; published: boolean; created_at: string };

export default function LibraryPage() {
  const [books, setBooks] = useState<Book[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [genre, setGenre] = useState("");
  const [description, setDescription] = useState("");
  const [content, setContent] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [published, setPublished] = useState(true);

  async function load() {
    if (!supabase) { setLoading(false); return; }
    const { data: auth } = await supabase.auth.getUser();
    setSignedIn(Boolean(auth.user));
    if (auth.user) {
      const { data: role } = await supabase.from("user_roles").select("role").eq("user_id", auth.user.id).maybeSingle();
      setIsAdmin(role?.role === "admin");
    }
    const { data, error } = await supabase.from("literature").select("*").order("created_at", { ascending: false });
    if (error) setNotice(error.message);
    else setBooks((data || []) as Book[]);
    setLoading(false);
  }

  useEffect(() => {
    load();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange(() => { load(); });
    return () => data.subscription.unsubscribe();
  }, []);

  function resetForm() {
    setEditing(null); setTitle(""); setAuthor(""); setGenre(""); setDescription(""); setContent(""); setSourceUrl(""); setPublished(true);
  }

  function editBook(book: Book) {
    setEditing(book.id); setTitle(book.title); setAuthor(book.author || ""); setGenre(book.genre || ""); setDescription(book.description || ""); setContent(book.content || ""); setSourceUrl(book.source_url || ""); setPublished(book.published);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveBook(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || !isAdmin) return;
    const payload = { title, author: author || null, genre: genre || null, description: description || null, content: content || null, source_url: sourceUrl || null, published };
    const result = editing
      ? await supabase.from("literature").update(payload).eq("id", editing)
      : await supabase.from("literature").insert(payload);
    if (result.error) { setNotice(result.error.message); return; }
    setNotice("Материал сохранён.");
    resetForm();
    await load();
  }

  async function removeBook(id: string) {
    if (!supabase || !isAdmin || !window.confirm("Удалить материал?")) return;
    const { error } = await supabase.from("literature").delete().eq("id", id);
    setNotice(error?.message || "Материал удалён.");
    await load();
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/" aria-label="THE DOUBLE"><DoubleLogo style={{ height: 30, color: "var(--chrome)" }} /></a><nav><a href="/">← На главную</a><a href="/account">{signedIn ? "Аккаунт" : "Войти"}</a></nav></header>
    <section className="tool-content tool-library">
      <div className="tool-eyebrow">THE DOUBLE / ЗНАНИЯ</div>
      <h1>Библиотека</h1>
      <p className="tool-intro">Литература, статьи и учебные материалы о технологиях, культуре, науке, истории и творчестве.</p>
      {!supabase && <div className="tool-warning"><strong>База данных не подключена</strong><p>Настройте Supabase и переменные окружения, чтобы включить библиотеку.</p></div>}
      {isAdmin && <form className="tool-panel tool-editor" onSubmit={saveBook}>
        <h2>{editing ? "Редактировать материал" : "Добавить материал"}</h2>
        <label className="tool-field"><span>Название</span><input required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="tool-form-grid"><label className="tool-field"><span>Автор</span><input value={author} onChange={(e) => setAuthor(e.target.value)} /></label><label className="tool-field"><span>Раздел / жанр</span><input value={genre} onChange={(e) => setGenre(e.target.value)} /></label></div>
        <label className="tool-field"><span>Краткое описание</span><textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label className="tool-field"><span>Текст / заметки</span><textarea rows={8} value={content} onChange={(e) => setContent(e.target.value)} /></label>
        <label className="tool-field"><span>Ссылка на источник или файл</span><input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://" /></label>
        <label className="tool-check"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />Опубликовать материал</label>
        <div className="tool-actions"><button className="tool-primary">{editing ? "Сохранить изменения" : "Добавить в библиотеку"}</button>{editing && <button type="button" onClick={resetForm}>Отмена</button>}</div>
      </form>}
      <div className="tool-library-head"><h2>Материалы</h2><span>{books.length} шт.</span></div>
      {loading ? <p className="tool-status">Загрузка…</p> : books.length === 0 ? <p className="tool-empty">Пока материалов нет.</p> : <div className="tool-book-list">{books.map((book) => <article className="tool-book" key={book.id}>
        <div className="tool-book-meta">{book.genre || "МАТЕРИАЛ"}{!book.published && <span> · ЧЕРНОВИК</span>}</div>
        <h2>{book.title}</h2>
        {book.author && <p className="tool-book-author">{book.author}</p>}
        {book.description && <p>{book.description}</p>}
        {book.content && <details><summary>Читать материал</summary><div className="tool-book-content">{book.content}</div></details>}
        {book.source_url && <a className="tool-book-link" href={book.source_url} target="_blank" rel="noreferrer">Открыть источник ↗</a>}
        {isAdmin && <div className="tool-actions"><button onClick={() => editBook(book)}>Изменить</button><button onClick={() => removeBook(book.id)}>Удалить</button></div>}
      </article>)}</div>}
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
