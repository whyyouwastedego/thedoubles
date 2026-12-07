"use client";

import { useMemo, useState } from "react";
import DoubleLogo from "../../../components/brand/DoubleLogo";

export default function TextToolsPage() {
  const [value,setValue]=useState("");
  const [notice,setNotice]=useState("");
  const stats=useMemo(()=>({chars:value.length,charsNoSpaces:value.replace(/\s/g,"").length,words:(value.trim().match(/\S+/g)||[]).length,lines:value?value.split(/\r?\n/).length:0}),[value]);
  function apply(label:string,fn:(text:string)=>string){setValue(current=>fn(current));setNotice(label);}
  async function copy(){try{await navigator.clipboard.writeText(value);setNotice("Результат скопирован.");}catch{setNotice("Не удалось скопировать. Выделите текст вручную.");}}
  const actions=[
    ["ВЕРХНИЙ РЕГИСТР",()=>value.toLocaleUpperCase("ru-RU")],
    ["нижний регистр",()=>value.toLocaleLowerCase("ru-RU")],
    ["Каждое Слово",()=>value.toLocaleLowerCase("ru-RU").replace(/(^|[.!?\n]\s*|\s)([а-яёa-z])/giu,(_,a,b)=>a+b.toLocaleUpperCase("ru-RU"))],
    ["Убрать лишние пробелы",()=>value.split(/\r?\n/).map(line=>line.replace(/[\t ]+/g," ").trim()).join("\n").trim()],
    ["Удалить пустые строки",()=>value.split(/\r?\n/).filter(line=>line.trim()).join("\n")],
    ["Сортировать строки",()=>value.split(/\r?\n/).sort((a,b)=>a.localeCompare(b,"ru")).join("\n")],
    ["Убрать дубликаты строк",()=>Array.from(new Set(value.split(/\r?\n/))).join("\n")],
    ["Обратить порядок строк",()=>value.split(/\r?\n/).reverse().join("\n")]
  ] as const;
  return <main className="tool-page tools-hub-page">
    <header className="tool-topbar"><a className="tool-brand" href="/feed"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/tools">Все инструменты</a><a href="/chats">Сообщения</a></nav></header>
    <section className="tool-content tools-content">
      <div className="tools-breadcrumb"><a href="/tools">Инструменты</a><span>/</span><span>Работа с текстом</span></div>
      <div className="tools-hero tools-category-hero"><div className="tools-hero-copy"><div className="tool-eyebrow">THE DOUBLE / TOOLS / TEXT</div><h1>Работа с текстом</h1><p className="tool-intro">Счётчик, очистка, преобразование и сортировка текста. Всё выполняется локально в браузере.</p></div><div className="tools-hero-aside" aria-hidden="true"><span>TEXT WORKSPACE</span><strong>08 <i>/</i> ACTIONS</strong><small>LOCAL · PRIVATE · FAST</small></div></div>
      <section className="text-tools-panel">
        <div className="text-tools-stats"><span><strong>{stats.chars}</strong> символов</span><span><strong>{stats.charsNoSpaces}</strong> без пробелов</span><span><strong>{stats.words}</strong> слов</span><span><strong>{stats.lines}</strong> строк</span></div>
        <label className="text-tools-label" htmlFor="text-tools-input">Текст для обработки</label>
        <textarea id="text-tools-input" className="tool-textarea text-tools-input" value={value} onChange={e=>{setValue(e.target.value);setNotice("");}} placeholder="Вставьте или напишите текст здесь…" spellCheck={false}/>
        <div className="text-tools-actions">{actions.map(([label,fn])=><button type="button" className="tool-secondary" key={label} onClick={()=>apply(label+" — готово.",fn)}>{label}</button>)}</div>
        <div className="text-tools-footer"><span role="status">{notice||"Текст никуда не отправляется и не сохраняется на сервере."}</span><div><button type="button" className="tool-secondary" onClick={()=>{setValue("");setNotice("Поле очищено.");}}>Очистить</button><button type="button" className="tool-primary" onClick={()=>void copy()} disabled={!value}>Копировать результат</button></div></div>
      </section>
    </section>
  </main>;
}
