"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type Book = { id: string; title: string; author: string | null; genre: string | null; description: string | null; content: string | null; source_url: string | null; pdf_path?: string | null; file_path?:string|null; file_name?:string|null; file_type?:string|null; published: boolean; created_at: string; created_by?:string|null };
type Contributor={user_id:string;username:string;display_name:string;avatar_url:string|null;is_verified:boolean};

export default function LibraryPage() {
  const [books, setBooks] = useState<Book[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canManage,setCanManage]=useState(false);
  const [userId,setUserId]=useState<string|null>(null);
  const [contributors,setContributors]=useState<Record<string,Contributor>>({});
  const [people,setPeople]=useState<{user_id:string;username:string;display_name:string}[]>([]);
  const [shareTarget,setShareTarget]=useState<Record<string,string>>({});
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
  const [pdfFile,setPdfFile]=useState<File|null>(null);
  const [pdfPath,setPdfPath]=useState<string|null>(null);
  const [bookFile,setBookFile]=useState<File|null>(null);
  const [bookFilePath,setBookFilePath]=useState<string|null>(null);
  const [bookFileName,setBookFileName]=useState<string|null>(null);
  const [bookFileType,setBookFileType]=useState<string|null>(null);
  const [editorOpen,setEditorOpen]=useState(false);

  async function load() {
    if (!supabase) { setLoading(false); return; }
    const { data: auth } = await supabase.auth.getUser();
    setSignedIn(Boolean(auth.user));
    setUserId(auth.user?.id||null);
    if (auth.user) {
      const { data: role } = await supabase.from("user_roles").select("role").eq("user_id", auth.user.id).maybeSingle();
      setIsAdmin(role?.role === "admin");
      setCanManage(role?.role === "admin" || role?.role === "librarian");
      const {data:profiles}=await supabase.from("profiles").select("user_id,username,display_name").neq("user_id",auth.user.id).order("display_name");setPeople((profiles||[]) as {user_id:string;username:string;display_name:string}[]);
    }
    const { data, error } = await supabase.from("literature").select("*").order("created_at", { ascending: false });
    if (error) setNotice(error.message);
    else {const rows=(data||[]) as Book[];setBooks(rows);const ids=[...new Set(rows.map(b=>b.created_by).filter(Boolean))] as string[];if(ids.length){const {data:profiles}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",ids);const map:Record<string,Contributor>={};(profiles||[]).forEach(person=>map[person.user_id]=person as Contributor);setContributors(map);}}
    setLoading(false);
  }

  useEffect(() => {
    load();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange(() => { load(); });
    return () => data.subscription.unsubscribe();
  }, []);

  function resetForm() {
    setEditing(null); setTitle(""); setAuthor(""); setGenre(""); setDescription(""); setContent(""); setSourceUrl(""); setPublished(true); setPdfFile(null); setPdfPath(null); setBookFile(null); setBookFilePath(null); setBookFileName(null); setBookFileType(null);
  }

  function editBook(book: Book) {
    setEditing(book.id); setTitle(book.title); setAuthor(book.author || ""); setGenre(book.genre || ""); setDescription(book.description || ""); setContent(book.content || ""); setSourceUrl(book.source_url || ""); setPublished(book.published); setPdfPath(book.pdf_path||null); setPdfFile(null); setBookFile(null); setBookFilePath(book.file_path||null); setBookFileName(book.file_name||null); setBookFileType(book.file_type||null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveBook(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || !canManage) return;
    if(pdfFile && (pdfFile.type!=="application/pdf" || pdfFile.size>50*1024*1024)){setNotice("PDF должен быть не больше 50 МБ.");return;}
    let nextPdfPath=pdfPath;
    if(pdfFile){
      const path=(userId||"")+"/"+crypto.randomUUID()+".pdf";
      const {error:uploadError}=await supabase.storage.from("literature-pdfs").upload(path,pdfFile,{contentType:"application/pdf",upsert:false});
      if(uploadError){setNotice("Не удалось загрузить PDF: "+uploadError.message);return;}
      nextPdfPath=path;
    }
    let nextFilePath=bookFilePath,nextFileName=bookFileName,nextFileType=bookFileType;
    if(bookFile){
      if(bookFile.size>50*1024*1024){setNotice("Файл книги не должен превышать 50 МБ.");return;}
      const safeName=bookFile.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const path=(userId||"")+"/"+crypto.randomUUID()+"-"+safeName;
      const {error:uploadError}=await supabase.storage.from("literature-files").upload(path,bookFile,{contentType:bookFile.type||"application/octet-stream",upsert:false});
      if(uploadError){setNotice("Не удалось загрузить файл: "+uploadError.message);return;}
      nextFilePath=path;nextFileName=bookFile.name;nextFileType=bookFile.type||"application/octet-stream";
    }
    const payload = { title, author: author || null, genre: genre || null, description: description || null, content: content || null, source_url: sourceUrl || null, pdf_path:nextPdfPath, file_path:nextFilePath, file_name:nextFileName, file_type:nextFileType, published, ...(!editing ? {created_by:userId} : {}) };
    const result = editing
      ? await supabase.from("literature").update(payload).eq("id", editing)
      : await supabase.from("literature").insert(payload);
    if (result.error) { if(pdfFile&&nextPdfPath)await supabase.storage.from("literature-pdfs").remove([nextPdfPath]);setNotice(result.error.message); return; }
    setNotice("Материал сохранён.");
    resetForm();
    await load();
  }

  async function shareBook(book:Book){if(!supabase||!userId)return;const otherId=shareTarget[book.id];if(!otherId){setNotice("Выберите получателя.");return;}const {data:existing}=await supabase.from("conversations").select("id,user_one,user_two").or("and(user_one.eq."+userId+",user_two.eq."+otherId+"),and(user_one.eq."+otherId+",user_two.eq."+userId+")").maybeSingle();let conversation=existing;if(!conversation){const {data,error}=await supabase.from("conversations").insert({user_one:userId,user_two:otherId}).select("id,user_one,user_two").single();if(error||!data){setNotice(error?.message||"Не удалось открыть диалог.");return;}conversation=data;}const url=window.location.origin+"/library#book-"+book.id;const {error}=await supabase.from("messages").insert({conversation_id:conversation.id,sender_id:userId,body:"Поделился материалом «"+book.title+"»: "+url,attachment_path:null,attachment_name:null,attachment_type:null});setNotice(error?"Не удалось отправить материал: "+error.message:"Материал отправлен в личные сообщения.");}
  async function removeBook(id: string) {
    if (!supabase || !isAdmin || !window.confirm("Удалить материал?")) return;
    const book=books.find(item=>item.id===id);
    const { error } = await supabase.from("literature").delete().eq("id", id);
    if(!error && book?.pdf_path) await supabase.storage.from("literature-pdfs").remove([book.pdf_path]);
    setNotice(error?.message || "Материал удалён.");
    await load();
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/">← На главную</a><a href="/account">{signedIn ? "Аккаунт" : "Войти"}</a></nav></header>
    <section className="tool-content tool-library">
      <div className="tool-eyebrow">THE DOUBLE / ЗНАНИЯ</div>
      <h1>Библиотека</h1>
      <p className="tool-intro">Литература, статьи и учебные материалы о технологиях, культуре, науке, истории и творчестве.</p>
      {!supabase && <div className="tool-warning"><strong>База данных не подключена</strong><p>Настройте Supabase и переменные окружения, чтобы включить библиотеку.</p></div>}
      {canManage && <div className="library-add-row"><button className="feed-add-button" type="button" onClick={()=>{resetForm();setEditorOpen(value=>!value);}} aria-label="Загрузить книгу">{editorOpen?"×":"＋"}</button></div>}
      {canManage && editorOpen && <form className="tool-panel tool-editor" onSubmit={saveBook}>
        <h2>{editing ? "Редактировать материал" : "Добавить материал"}</h2>
        <label className="tool-field"><span>Название</span><input required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="tool-form-grid"><label className="tool-field"><span>Автор</span><input value={author} onChange={(e) => setAuthor(e.target.value)} /></label><label className="tool-field"><span>Раздел / жанр</span><input value={genre} onChange={(e) => setGenre(e.target.value)} /></label></div>
        <label className="tool-field"><span>Краткое описание</span><textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label className="tool-field"><span>Текст / заметки</span><textarea rows={8} value={content} onChange={(e) => setContent(e.target.value)} /></label>
        <label className="tool-field"><span>Ссылка на внешний источник (не встраивается в ридер)</span><input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://" /></label>
        <label className="tool-field"><span>PDF для встроенного ридера (необязательно)</span><input type="file" accept="application/pdf,.pdf" onChange={e=>setPdfFile(e.target.files?.[0]||null)}/></label>\n        <label className="tool-field"><span>Файл книги или материала — EPUB, MOBI, FB2, DOCX, DOC, TXT, RTF, ODT, ZIP и другие форматы (до 50 МБ)</span><input type="file" accept="*/*" onChange={e=>setBookFile(e.target.files?.[0]||null)}/></label>\n        {bookFilePath&&<p className="tool-status">Прикреплён файл: {bookFileName||bookFilePath}. {bookFile?"Будет заменён выбранным файлом.":"Оставьте поле пустым, чтобы сохранить текущий."}</p>}\n        {bookFile&&<p className="tool-status">Выбран файл: {bookFile.name}</p>}
        {pdfPath && <p className="tool-status">PDF уже прикреплён. {pdfFile?"Будет заменён выбранным файлом.":"Оставьте поле пустым, чтобы сохранить текущий файл."}</p>}
        {pdfFile && <p className="tool-status">Выбран файл: {pdfFile.name}</p>}
        <label className="tool-check"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />Опубликовать материал</label>
        <div className="tool-actions"><button className="tool-primary">{editing ? "Сохранить изменения" : "Добавить в библиотеку"}</button>{editing && <button type="button" onClick={resetForm}>Отмена</button>}</div>
      </form>}
      <div className="tool-library-head"><h2>Материалы</h2><span>{books.length} шт.</span></div>
      {loading ? <p className="tool-status">Загрузка…</p> : books.length === 0 ? <p className="tool-empty">Пока материалов нет.</p> : <div className="tool-book-list">{books.map((book) => <article className="tool-book" id={"book-"+book.id} key={book.id}>
        <div className="tool-book-meta">{book.genre || "МАТЕРИАЛ"}{!book.published && <span> · ЧЕРНОВИК</span>}</div>
        <h2>{book.title}</h2>
        {book.author && <p className="tool-book-author">{book.author}</p>}{contributors[book.created_by||""]&&<div className="book-contributor"><span className="book-contributor-avatar">{contributors[book.created_by||""]!.avatar_url?<img src={contributors[book.created_by||""]!.avatar_url!} alt=""/>:(contributors[book.created_by||""]!.display_name||"У").slice(0,1).toUpperCase()}</span><span>Добавил(а): <a href={"/profile/"+encodeURIComponent(contributors[book.created_by||""]!.username)}>{contributors[book.created_by||""]!.display_name}</a> {contributors[book.created_by||""]!.is_verified&&<span className="verified-badge">✓</span>}</span></div>}
        {book.description && <p>{book.description}</p>}
        {book.content && <details><summary>Читать материал</summary><div className="tool-book-content">{book.content}</div></details>}
        {book.file_path && <p><a className="tool-book-link" href={supabase?.storage.from("literature-files").getPublicUrl(book.file_path).data.publicUrl} target="_blank" rel="noreferrer" download={book.file_name||true}>Скачать файл: {book.file_name||"Материал"} ↧</a></p>}\n        {book.pdf_path && <details className="book-pdf-reader"><summary>Читать PDF на сайте</summary><iframe src={supabase?.storage.from("literature-pdfs").getPublicUrl(book.pdf_path).data.publicUrl+"#toolbar=1&navpanes=0"} title={"Чтение: "+book.title} loading="lazy"/></details>}
        {book.source_url && <a className="tool-book-link" href={book.source_url} target="_blank" rel="noreferrer">Открыть источник ↗</a>}{signedIn&&<details className="post-share-menu book-share-menu"><summary aria-label="Поделиться книгой" title="Поделиться">↗</summary><div><select value={shareTarget[book.id]||""} onChange={e=>setShareTarget(items=>({...items,[book.id]:e.target.value}))}><option value="">Кому отправить…</option>{people.map(person=><option key={person.user_id} value={person.user_id}>{person.display_name} (@{person.username})</option>)}</select><button className="tool-secondary" type="button" disabled={!shareTarget[book.id]} onClick={()=>shareBook(book)}>Отправить</button></div></details>}
        {canManage && <div className="tool-actions"><button onClick={() => editBook(book)}>Изменить</button>{isAdmin && <button onClick={() => removeBook(book.id)}>Удалить</button>}</div>}
      </article>)}</div>}
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
