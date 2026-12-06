"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import DoubleLogo from "../../../components/brand/DoubleLogo";

type Profile = { is_verified: boolean; username: string; display_name: string; avatar_url: string | null; banner_url: string | null; description: string; telegram_url: string; github_url: string; discord_url: string; max_url: string; messages_friends_only: boolean };
const emptyProfile: Profile = { is_verified:false, username:"", display_name:"", avatar_url:null, banner_url:null, description:"", telegram_url:"", github_url:"", discord_url:"", max_url:"", messages_friends_only:false };
const socialRules: [keyof Profile, RegExp, string][] = [
  ["telegram_url", /^https:\/\/(t\.me|telegram\.me)\/[a-zA-Z0-9_]{3,}$/i, "Telegram: ссылка вида https://t.me/username"],
  ["github_url", /^https:\/\/github\.com\/[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})\/?$/i, "GitHub: ссылка вида https://github.com/username"],
  ["discord_url", /^https:\/\/(discord\.com\/users\/[0-9]{17,20}|discord\.gg\/[a-z0-9-]+)\/?$/i, "Discord: ссылка на профиль или сервер"],
  ["max_url", /^https:\/\/max\.ru\/[a-zA-Z0-9_/-]+\/?$/i, "MAX: ссылка вида https://max.ru/..."]
];

export default function AccountSettingsPage() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [notice, setNotice] = useState("Загружаем настройки…");
  const [saving, setSaving] = useState(false);
  const [verification,setVerification] = useState<{status:string;admin_note?:string|null}|null>(null);
  const [verifyReason,setVerifyReason] = useState("");
  const [verifyEvidence,setVerifyEvidence] = useState("");

  useEffect(() => {
    const client = supabase;
    if (!client) { setNotice("Supabase не подключён."); return; }
    client.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.replace("/account"); return; }
      setUserId(data.user.id);
      const { data: row, error } = await client.from("profiles").select("username,display_name,avatar_url,banner_url,description,telegram_url,github_url,discord_url,max_url,is_verified,messages_friends_only").eq("user_id", data.user.id).maybeSingle();
      if (error) setNotice("Не удалось загрузить профиль: " + error.message);
      else if (row) setProfile({ ...emptyProfile, ...row, description: row.description || "", telegram_url: row.telegram_url || "", github_url: row.github_url || "", discord_url: row.discord_url || "", max_url: row.max_url || "", messages_friends_only: row.messages_friends_only === true });
      else setNotice("Заполните профиль.");
      const {data:request}=await client.from("verification_requests").select("status,admin_note").eq("user_id",data.user.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
      setVerification(request||null);
    });
  }, [router]);

  async function uploadMedia(file: File | undefined, field: "avatar_url" | "banner_url") {
    if (!supabase || !userId || !file) return;
    if (!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)) { setNotice("Поддерживаются JPG, PNG, WebP и GIF."); return; }
    const limit = field === "avatar_url" ? 3 : 8;
    if (file.size > limit * 1024 * 1024) { setNotice("Размер файла не должен превышать " + limit + " МБ."); return; }
    setSaving(true);
    const path = userId + "/" + field + "-" + Date.now() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const { error } = await supabase.storage.from("community-media").upload(path, file);
    if (error) setNotice("Не удалось загрузить изображение: " + error.message);
    else {
      const url = supabase.storage.from("community-media").getPublicUrl(path).data.publicUrl;
      setProfile(p => ({ ...p, [field]: url }));
      setNotice("Изображение загружено. Сохраните изменения.");
    }
    setSaving(false);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || !userId) return;
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(profile.username)) { setNotice("Никнейм: 3–24 символа, латиница, цифры и _."); return; }
    if (!profile.display_name.trim() || profile.display_name.length > 48 || profile.description.length > 500) { setNotice("Проверьте имя и описание (до 500 символов)."); return; }
    for (const [field, rule, message] of socialRules) {
      const value = String(profile[field] || "").trim();
      if (value && !rule.test(value)) { setNotice(message); return; }
    }
    setSaving(true);
    const payload = { user_id:userId, username:profile.username.trim(), display_name:profile.display_name.trim(), avatar_url:profile.avatar_url, banner_url:profile.banner_url, description:profile.description.trim() || null, telegram_url:profile.telegram_url.trim() || null, github_url:profile.github_url.trim() || null, discord_url:profile.discord_url.trim() || null, max_url:profile.max_url.trim() || null, messages_friends_only:profile.messages_friends_only };
    const { error } = await supabase.from("profiles").upsert(payload, { onConflict:"user_id" });
    if (error) setNotice("Не удалось сохранить: " + error.message);
    else router.push("/profile/"+encodeURIComponent(profile.username));
    setSaving(false);
  }

  async function signOut() {
    if (!supabase) return;
    setSaving(true);
    const { error } = await supabase.auth.signOut();
    if (error) setNotice("Не удалось выйти: " + error.message);
    else router.replace("/account");
    setSaving(false);
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/account">Мой профиль</a><a href="/tools">Все разделы</a></nav></header>
    <section className="tool-content account-content">
      <div className="tool-eyebrow">THE DOUBLE / PROFILE SETTINGS</div><h1>Настройка профиля</h1>
      <form className="tool-panel profile-panel" onSubmit={save}>
        <label className="tool-field"><span>Баннер профиля (до 8 МБ)</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => uploadMedia(e.target.files?.[0], "banner_url")}/></label>
        {profile.banner_url && <img className="settings-banner-preview" src={profile.banner_url} alt="Предпросмотр баннера"/>}
        <label className="tool-field"><span>Аватар (до 3 МБ)</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => uploadMedia(e.target.files?.[0], "avatar_url")}/></label>
        <label className="tool-field"><span>Имя пользователя (3–24 символа)</span><input required minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" value={profile.username} onChange={e => setProfile(p => ({...p,username:e.target.value}))}/></label>
        <label className="tool-field"><span>Отображаемое имя</span><input required maxLength={48} value={profile.display_name} onChange={e => setProfile(p => ({...p,display_name:e.target.value}))}/></label>
        <label className="tool-field"><span>О себе (до 500 символов)</span><textarea rows={4} maxLength={500} value={profile.description} onChange={e => setProfile(p => ({...p,description:e.target.value}))} placeholder="Расскажите о себе…"/></label>
        <h2 className="profile-settings-subtitle">Верификация профиля</h2>
        <section className="profile-verification-box">
          {profile.is_verified ? <p>✓ Ваш профиль подтверждён.</p> : verification?.status==="pending" ? <p>Заявка на рассмотрении администраторами.</p> : <>
            {verification?.status==="rejected" && <p>Предыдущая заявка отклонена. {verification.admin_note||""}</p>}
            <p>Подайте заявку на подтверждение профиля. Укажите публичные подтверждения.</p>
            <label className="tool-field"><span>Причина (30–2000 символов)</span><textarea rows={4} minLength={30} maxLength={2000} required value={verifyReason} onChange={e=>setVerifyReason(e.target.value)} placeholder="Почему профиль следует подтвердить?"/></label>
            <label className="tool-field"><span>Ссылка на подтверждение (необязательно)</span><input type="url" value={verifyEvidence} onChange={e=>setVerifyEvidence(e.target.value)} placeholder="https://"/></label>
            <button type="button" className="tool-secondary" disabled={saving||verifyReason.trim().length<30} onClick={async()=>{if(!supabase||!userId)return;setSaving(true);const {error}=await supabase.from("verification_requests").insert({user_id:userId,reason:verifyReason.trim(),evidence_url:verifyEvidence.trim()||null});if(error)setNotice(error.code==="23505"?"Заявка уже на рассмотрении.":error.message);else{setVerification({status:"pending"});setNotice("Заявка отправлена администраторам.");}setSaving(false);}}>Отправить заявку</button>
          </>}
        </section>
        <h2 className="profile-settings-subtitle">Социальные сети</h2>
        <label className="tool-field"><span>Telegram — ссылка на профиль</span><input type="url" placeholder="https://t.me/username" value={profile.telegram_url} onChange={e => setProfile(p => ({...p,telegram_url:e.target.value}))}/></label>
        <label className="tool-field"><span>GitHub</span><input type="url" placeholder="https://github.com/username" value={profile.github_url} onChange={e => setProfile(p => ({...p,github_url:e.target.value}))}/></label>
        <label className="tool-field"><span>Discord — ссылка на профиль или сервер</span><input type="url" placeholder="https://discord.com/users/..." value={profile.discord_url} onChange={e => setProfile(p => ({...p,discord_url:e.target.value}))}/></label>
        <label className="tool-field"><span>MAX (необязательно)</span><input type="url" placeholder="https://max.ru/..." value={profile.max_url} onChange={e => setProfile(p => ({...p,max_url:e.target.value}))}/></label>
        <h2 className="profile-settings-subtitle">Приватность сообщений</h2>
        <section className="profile-message-privacy">
          <label>
            <input type="checkbox" checked={profile.messages_friends_only} onChange={event => setProfile(p => ({...p, messages_friends_only:event.target.checked}))}/>
            <span><strong>Сообщения только от друзей</strong><small>Новые пользователи не смогут начать с вами личный диалог, пока вы не добавите друг друга в друзья. Существующие переписки сохранятся, но писать в них смогут только друзья.</small></span>
          </label>
        </section>
                <button className="tool-primary tool-wide" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить изменения"}</button>
        <button type="button" className="tool-secondary tool-wide profile-signout" disabled={saving} onClick={signOut}>Выйти из аккаунта</button>
        <p className="tool-status" aria-live="polite">{notice}</p>
      </form>
    </section>
  </main>;
}
