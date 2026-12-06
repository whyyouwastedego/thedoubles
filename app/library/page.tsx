"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type Book = { id: string; title: string; author: string | null; genre: string | null; description: string | null; content: string | null; source_url: string | null; pdf_path?: string | null; attachment_path?:string|null; attachment_name?:string|null; attachment_type?:string|null; published: boolean; created_at: string; created_by?:string|null };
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
  const [attachmentPath,setAttachmentPath]=useState<string|null>(null);
  const [attachmentName,setAttachmentName]=useState<string|null>(null);
  const [attachmentType,setAttachmentType]=useState<string|null>(null);
  const [pdfPath,setPdfPath]=useState<string|null>(null);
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
    setEditing(null); setTitle(""); setAuthor(""); setGenre(""); setDescription(""); setContent(""); setSourceUrl(""); setPublished(true); setPdfFile(null); setPdfPath(null); setAttachmentPath(null); setAttachmentName(null); setAttachmentType(null);
  }

  function editBook(book: Book) {
    setEditing(book.id); setTitle(book.title); setAuthor(book.author || ""); setGenre(book.genre || ""); setDescription(book.description || ""); setContent(book.content || ""); setSourceUrl(book.source_url || ""); setPublished(book.published); setPdfPath(book.pdf_path||null); setAttachmentPath(book.attachment_path||null); setAttachmentName(book.attachment_name||null); setAttachmentType(book.attachment_type||null); setPdfFile(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveBook(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || !canManage) return;
    const allowedTypes=["application/pdf","application/epub+zip","application/x-mobipocket-ebook","application/vnd.amazon.ebook","application/vnd.amazon.mobi8-ebook","application/octet-stream","application/x-fictionbook+xml","image/vnd.djvu","application/vnd.comicbook+zip","application/vnd.comicbook-rar","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.oasis.opendocument.text","application/rtf","text/rtf","text/plain","text/markdown","text/html"];
    if(pdfFile && (pdfFile.size>50*1024*1024 || (pdfFile.type && !allowedTypes.includes(pdfFile.type)))){setNotice("Формат не поддерживается или файл больше 50 МБ.");return;}
    let nextPdfPath=pdfPath,nextAttachmentPath=attachmentPath,nextAttachmentName=attachmentName,nextAttachmentType=attachmentType;
    if(pdfFile){
      const extension=(pdfFile.name.split(".").pop()||"bin").toLowerCase().replace(/[^a-z0-9]/g,"");
      const path=(userId||"")+"/"+crypto.randomUUID()+"."+extension;
      const {error:uploadError}=await supabase.storage.from("literature-pdfs").upload(path,pdfFile,{contentType:pdfFile.type||"application/octet-stream",upsert:false});
      if(uploadError){setNotice("Не удалось загрузить файл: "+uploadError.message);return;}
      if(pdfFile.type==="application/pdf" || extension==="pdf"){nextPdfPath=path;nextAttachmentPath=null;nextAttachmentName=null;nextAttachmentType=null;}
      else {nextAttachmentPath=path;nextAttachmentName=pdfFile.name;nextAttachmentType=pdfFile.type||"application/octet-stream";}
    }
    const payload = { title, author: author || null, genre: genre || null, description: description || null, content: content || null, source_url: sourceUrl || null, pdf_path:nextPdfPath, attachment_path:nextAttachmentPath, attachment_name:nextAttachmentName, attachment_type:nextAttachmentType, published, ...(!editing ? {created_by:userId} : {}) };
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
    if(!error){const paths=[book?.pdf_path,book?.attachment_path].filter(Boolean) as string[];if(paths.length)await supabase.storage.from("literature-pdfs").remove(paths);}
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
        <label className="tool-field"><span>Файл книги или документа (PDF, EPUB, MOBI, AZW/AZW3, FB2, DJVU, CBZ/CBR, DOC/DOCX, ODT, RTF, TXT, MD, HTML; до 50 МБ)</span><input type="file" accept=".pdf,.epub,.mobi,.azw,.azw3,.fb2,.djvu,.cbz,.cbr,.doc,.docx,.odt,.rtf,.txt,.md,.html,.htm,application/pdf,application/epub+zip,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/html" onChange={e=>setPdfFile(e.target.files?.[0]||null)}/></label>
        {(pdfPath||attachmentPath) && <p className="tool-status">Файл уже прикреплён. {pdfFile?"Будет заменён выбранным файлом.":"Оставьте поле пустым, чтобы сохранить текущий файл."}</p>}
        {pdfFile && <p className="tool-status">Выбран файл: {pdfFile.name}</p>}
        <label className="tool-check"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />Опубликовать материал</label>
        <div className="tool-actions"><button className="tool-primary">{editing ? "Сохранить изменения" : "Добавить в библиотеку"}</button>{editing && <button type="button" onClick={resetForm}>Отмена</button>}</div>
      </form>}
      <div className="tool-library-head"><h2>Материалы</h2><span>{books.length} шт.</span></div>
      {loading ? <p className="tool-status">Загрузка…</p> : books.length === 0 ? <p className="tool-empty">Пока материалов нет.</p> : <div className="tool-book-list">{books.map((book) => <article className="tool-book" id={"book-"+book.id} key={book.id}>
        <div className="tool-book-meta">{book.genre || "МАТЕРИАЛ"}{!book.published && <span> · ЧЕРНОВИК</span>}</div>
        <h2>{book.title}</h2>
        {book.author && <p className="tool-book-author">{book.author}</p>}{contributors[book.created_by||""]&&<div className="book-contributor"><span className="book-contributor-avatar">{contributors[book.created_by||""]!.avatar_url?<img src={contributors[book.created_by||""]!.avatar_url!} alt=""/>:(contributors[book.created_by||""]!.display_name||"У").slice(0,1).toUpperCase()}</span><span>Добавил(а): <a href={"/profile/"+encodeURIComponent(contributors[book.created_by||""]!.username)}>{contributors[book.created_by||""]!.display_name}</a> {contributors[book.created_by||""]!.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</span></div>}
        {book.description && <p>{book.description}</p>}
        {book.content && <details><summary>Читать материал</summary><div className="tool-book-content">{book.content}</div></details>}
        {book.pdf_path && <details className="book-pdf-reader"><summary>Читать PDF на сайте</summary><iframe src={supabase?.storage.from("literature-pdfs").getPublicUrl(book.pdf_path).data.publicUrl+"#toolbar=1&navpanes=0"} title={"Чтение: "+book.title} loading="lazy"/></details>}{book.attachment_path && <a className="tool-book-link" href={supabase?.storage.from("literature-pdfs").getPublicUrl(book.attachment_path).data.publicUrl} target="_blank" rel="noreferrer">Скачать файл: {book.attachment_name||"книга"}</a>}
        {book.source_url && <a className="tool-book-link" href={book.source_url} target="_blank" rel="noreferrer">Открыть источник ↗</a>}{signedIn&&<details className="post-share-menu book-share-menu"><summary aria-label="Поделиться книгой" title="Поделиться">↗</summary><div><select value={shareTarget[book.id]||""} onChange={e=>setShareTarget(items=>({...items,[book.id]:e.target.value}))}><option value="">Кому отправить…</option>{people.map(person=><option key={person.user_id} value={person.user_id}>{person.display_name} (@{person.username})</option>)}</select><button className="tool-secondary" type="button" disabled={!shareTarget[book.id]} onClick={()=>shareBook(book)}>Отправить</button></div></details>}
        {canManage && <div className="tool-actions"><button onClick={() => editBook(book)}>Изменить</button>{isAdmin && <button onClick={() => removeBook(book.id)}>Удалить</button>}</div>}
      </article>)}</div>}
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
