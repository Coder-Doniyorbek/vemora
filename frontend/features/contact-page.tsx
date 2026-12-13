"use client";

import { ArrowRight, Bot, Check, Clock3, Mail, MessageSquareText, Send, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ErrorState } from "@/components/ui/misc";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/format";

export type ContactVariant = "split" | "channels" | "chat";
type F = { name: string; email: string; subject: string; message: string; website: string };
type Topic = "order" | "price" | "partner" | "other";
type Faq = { id: number; question: string; answer: string };

function useContact() {
  const { t } = useI18n();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [topic, setTopic] = useState<Topic>("order");
  const form = useForm<F>({ defaultValues: { website: "", subject: "" } });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      await api("/contact", { body: { ...v, subject: v.subject?.trim() || t.ct.topics[topic] } });
      setSent(true);
    } catch (e) { setError(errorMessage(e, t)); }
  });
  return { t, sent, error, topic, setTopic, form, submit };
}

function FieldErrors({ c }: { c: ReturnType<typeof useContact> }) {
  const e = c.form.formState.errors;
  const list = [e.name && c.t.ct.errName, e.email && c.t.ct.errEmail, e.message && c.t.ct.errMsg].filter(Boolean) as string[];
  if (!list.length) return null;
  return <ul role="alert" className="space-y-1 rounded-[14px] border border-danger/30 bg-danger/5 px-4 py-2.5 text-[13px] text-danger">{list.map((x) => <li key={x}>• {x}</li>)}</ul>;
}

function Sent() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center rounded-[24px] border border-border bg-surface px-6 py-14 text-center shadow-[var(--shadow-soft)]">
      <span className="grid h-16 w-16 animate-[vimora-pop_.4s_ease-out] place-items-center rounded-full bg-ok text-white"><Check className="h-8 w-8" aria-hidden /></span>
      <h2 className="display mt-5 text-[26px]">{t.ct.sentTitle}</h2>
      <p className="mt-2 text-muted">{t.ct.sentBody}</p>
    </div>
  );
}

function TopicChips({ topic, setTopic, dark }: { topic: Topic; setTopic: (t: Topic) => void; dark?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.ct.topic}>
      {(Object.keys(t.ct.topics) as Topic[]).map((k) => (
        <button key={k} type="button" role="radio" aria-checked={topic === k} onClick={() => setTopic(k)}
          className={cn("rounded-full border px-3.5 py-1.5 text-[13px] transition-all",
            topic === k ? "border-accent bg-accent text-accent-fg shadow-[var(--shadow-soft)]" : dark ? "border-white/20 text-white/80 hover:border-white/50" : "border-border bg-surface hover:border-accent/50")}>{t.ct.topics[k]}</button>
      ))}
    </div>
  );
}

function FormCard({ c, title }: { c: ReturnType<typeof useContact>; title?: string }) {
  const { t, form, submit, error, topic, setTopic } = c;
  if (c.sent) return <Sent />;
  return (
    <form onSubmit={submit} noValidate className="rounded-[24px] border border-border bg-surface p-6 shadow-[var(--shadow-soft)] sm:p-8">
      {title && <h2 className="mb-5 flex items-center gap-2 text-[18px] font-semibold"><MessageSquareText className="h-5 w-5 text-accent" aria-hidden />{title}</h2>}
      <p className="mb-2 text-[13px] font-medium">{t.ct.topic}</p>
      <TopicChips topic={topic} setTopic={setTopic} />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label={t.pages.name}>{(id) => <Input id={id} autoComplete="name" {...form.register("name", { required: true, maxLength: 200 })} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="email" {...form.register("email", { required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ })} />}</Field>
      </div>
      <div className="mt-4"><Field label={t.pages.message}>{(id) => <Textarea id={id} rows={5} {...form.register("message", { required: true, minLength: 10, maxLength: 5000 })} />}</Field></div>
      <input type="text" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden {...form.register("website")} />
      <div className="mt-4"><FieldErrors c={c} /></div>
      {error && <div className="mt-4"><ErrorState message={error} /></div>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-[12.5px] text-muted"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />{t.ct.privacy}</p>
        <Button type="submit" size="lg" loading={form.formState.isSubmitting}><Send className="h-4 w-4" aria-hidden />{t.pages.sendMessage}</Button>
      </div>
    </form>
  );
}

function Channels({ email, telegram, dark }: { email?: string; telegram?: string; dark?: boolean }) {
  const { t } = useI18n();
  const items = [
    telegram && { href: `https://t.me/${telegram.replace(/^@/, "")}`, ext: true, Icon: Send, title: "Telegram", value: telegram, hint: t.ct.tgHint, tint: 2 },
    email && { href: `mailto:${email}`, ext: false, Icon: Mail, title: "Email", value: email, hint: t.ct.mailHint, tint: 0 },
    { href: "/#composer", ext: false, Icon: Bot, title: t.ct.aiTitle, value: "", hint: t.ct.aiHint, tint: 4 },
    { href: "/custom-order", ext: false, Icon: Sparkles, title: t.ct.customTitle, value: "", hint: t.ct.customHint, tint: 1 },
  ].filter(Boolean) as { href: string; ext: boolean; Icon: typeof Send; title: string; value: string; hint: string; tint: number }[];
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map(({ href, ext, Icon, title, value, hint, tint }) => (
        <li key={title}>
          <a href={href} {...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className={cn("group flex h-full items-start gap-3 rounded-[18px] p-4 transition-all hover:-translate-y-0.5",
              dark ? "border border-white/10 bg-white/[0.05] hover:bg-white/[0.1]" : "border border-border bg-surface shadow-[var(--shadow-soft)] hover:border-accent/50")}>
            <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-[14px]", dark ? "bg-accent text-accent-fg" : "text-accent")} style={dark ? undefined : { background: `var(--tint-${tint})` }}><Icon className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{title}</span>
              {value && <span className={cn("block truncate text-[14px]", dark ? "text-[#e8b98f]" : "text-accent")}>{value}</span>}
              <span className={cn("block text-[12.5px]", dark ? "text-white/55" : "text-muted")}>{hint}</span>
            </span>
            <ArrowRight className={cn("mt-1 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5", dark ? "text-white/50" : "text-muted")} aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  );
}

function ChatForm({ c, bare }: { c: ReturnType<typeof useContact>; bare?: boolean }) {
  const { t, form, submit, error, topic, setTopic } = c;
  if (c.sent) return <Sent />;
  const Them = ({ children }: { children: React.ReactNode }) => (
    <div className="flex items-end gap-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink font-[family-name:var(--font-display)] text-[14px] text-ink-fg">V</span>
      <p className="max-w-[80%] rounded-[18px] rounded-bl-[6px] bg-surface px-4 py-2.5 text-[14.5px] shadow-[var(--shadow-soft)]">{children}</p>
    </div>
  );
  const field = "w-full rounded-[18px] rounded-br-[6px] border border-accent/30 bg-tint-0/60 px-4 py-2.5 text-[14.5px] placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/10";
  return (
    <form onSubmit={submit} noValidate className={bare ? "space-y-4" : "space-y-4 rounded-[28px] border border-border bg-[radial-gradient(120%_80%_at_100%_0%,var(--glow),transparent)] bg-raised/40 p-5 sm:p-7"}>
      <div className={cn("flex items-center gap-3 border-b border-border pb-4", bare && "hidden")}>
        <span className="relative grid h-11 w-11 place-items-center rounded-full bg-ink font-[family-name:var(--font-display)] text-[17px] text-ink-fg">V<span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-bg bg-ok" /></span>
        <div><p className="font-semibold">VEMORA</p><p className="flex items-center gap-1 text-[12.5px] text-muted"><Clock3 className="h-3 w-3" aria-hidden />{t.ct.reply}</p></div>
      </div>
      <Them>{t.ct.chatHello}</Them>
      <Them>{t.ct.chatName}</Them>
      <div className="flex justify-end"><input aria-label={t.pages.name} autoComplete="name" className={cn(field, "max-w-[320px]")} placeholder={t.pages.name} {...form.register("name", { required: true, maxLength: 200 })} /></div>
      <Them>{t.ct.chatEmail}</Them>
      <div className="flex justify-end"><input aria-label="Email" type="email" autoComplete="email" className={cn(field, "max-w-[320px]")} placeholder="email@example.com" {...form.register("email", { required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ })} /></div>
      <Them>{t.ct.chatTopic}</Them>
      <div className="flex justify-end"><TopicChips topic={topic} setTopic={setTopic} /></div>
      <Them>{t.ct.chatMsg}</Them>
      <div className="flex items-end gap-2">
        <textarea aria-label={t.pages.message} rows={3} className={cn(field, "flex-1 resize-none")} placeholder={t.pages.message} {...form.register("message", { required: true, minLength: 10, maxLength: 5000 })} />
        <button type="submit" disabled={form.formState.isSubmitting} aria-label={t.pages.sendMessage} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg shadow-[var(--shadow-lift)] transition-transform hover:scale-105 disabled:opacity-60"><Send className="h-5 w-5" aria-hidden /></button>
      </div>
      <input type="text" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden {...form.register("website")} />
      <FieldErrors c={c} />
      {error && <ErrorState message={error} />}
    </form>
  );
}

type SupportCard = { slug: string; name: string; mode: string; price: { type: string; label: string | null; unit?: string | null } | null };
type Turn = { role: "user" | "assistant"; content: string; services?: SupportCard[]; links?: string[]; handoff?: boolean; offTopic?: boolean };
type SupportRes = { reply: string; on_topic: boolean; services: SupportCard[]; links: string[]; handoff: boolean; ai_available: boolean };

function AiChat({ onTeam }: { onTeam: (text: string) => void }) {
  const { t, locale } = useI18n();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current; if (el?.scrollTo) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }, [turns, busy]);

  async function ask(q: string) {
    const msg = q.trim();
    if (!msg || busy) return;
    const history = turns.slice(-8).map(({ role, content }) => ({ role, content }));
    setTurns((x) => [...x, { role: "user", content: msg }]);
    setText("");
    setBusy(true);
    try {
      const r = await api<SupportRes>("/support/chat", { body: { message: msg, language: locale, history } });
      setTurns((x) => [...x, { role: "assistant", content: r.reply, services: r.services, links: r.links, handoff: r.handoff, offTopic: !r.on_topic }]);
    } catch (e) {
      const limited = e instanceof ApiError && e.status === 429;
      setTurns((x) => [...x, { role: "assistant", content: limited ? t.ct.limit : errorMessage(e, t), handoff: true }]);
    } finally { setBusy(false); }
  }
  const lastUser = [...turns].reverse().find((x) => x.role === "user")?.content ?? "";
  const price = (c: SupportCard) => !c.price || c.price.type === "CUSTOM_QUOTE" || !c.price.label ? t.services.customQuote
    : `${c.price.type === "STARTING_FROM" && locale !== "uz" ? `${t.pr.fromWord} ` : ""}${c.price.label}${c.price.type === "STARTING_FROM" && locale === "uz" ? ` ${t.pr.fromWord}` : ""}${c.price.unit ? ` / ${c.price.unit}` : ""}`;

  return (
    <div className="flex h-[clamp(320px,calc(100dvh-330px),500px)] flex-col">
      <div ref={box} className="flex-1 space-y-3 overflow-y-auto px-1 pb-2" aria-live="polite">
        <Bubble>{t.ct.aiHello}</Bubble>
        {turns.length === 0 && (
          <div className="flex flex-wrap justify-end gap-2 pl-12">
            {t.ct.quick.map((q) => <button key={q} type="button" onClick={() => void ask(q)} className="rounded-full border border-accent/30 bg-surface px-3.5 py-1.5 text-[13px] text-accent transition-colors hover:bg-tint-0">{q}</button>)}
          </div>
        )}
        {turns.map((m, i) => m.role === "user" ? (
          <div key={i} className="flex justify-end"><p className="max-w-[80%] whitespace-pre-line rounded-[18px] rounded-br-[6px] bg-accent px-3.5 py-2 text-[14px] text-accent-fg shadow-[var(--shadow-soft)]">{m.content}</p></div>
        ) : (
          <div key={i} className="space-y-2">
            <Bubble muted={m.offTopic}>{m.content}</Bubble>
            {!!m.services?.length && (
              <div className="grid gap-2 pl-12 sm:grid-cols-2">
                {m.services.map((c) => (
                  <Link key={c.slug} href={`/services/${c.slug}`} className="group rounded-[14px] border border-border bg-surface px-3.5 py-2.5 transition-all hover:-translate-y-0.5 hover:border-accent/50">
                    <span className="block truncate text-[13.5px] font-semibold group-hover:text-accent">{c.name}</span>
                    <span className="block truncate text-[12.5px] text-muted">{price(c)}</span>
                  </Link>
                ))}
              </div>
            )}
            {(!!m.links?.length || m.handoff) && (
              <div className="flex flex-wrap gap-2 pl-12">
                {m.links?.map((l) => <Link key={l} href={l} className="inline-flex items-center gap-1 rounded-full bg-tint-0 px-3 py-1 text-[12.5px] font-medium text-accent hover:underline">{(t.ct.linkNames as Record<string, string>)[l] ?? l}<ArrowRight className="h-3 w-3" aria-hidden /></Link>)}
                {m.handoff && <button type="button" onClick={() => onTeam(lastUser)} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-[12.5px] font-medium text-ink-fg"><UserRound className="h-3.5 w-3.5" aria-hidden />{t.ct.toTeam}</button>}
              </div>
            )}
          </div>
        ))}
        {busy && <Bubble><span className="flex h-5 items-center gap-1">{[0, 1, 2].map((d) => <span key={d} className="h-1.5 w-1.5 animate-[vimora-dot_1s_ease-in-out_infinite] rounded-full bg-muted" style={{ animationDelay: `${d * 0.15}s` }} />)}</span></Bubble>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void ask(text); }} className="mt-2 flex items-end gap-2 border-t border-border pt-3">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} placeholder={t.ct.aiPh} aria-label={t.ct.aiPh}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ask(text); } }}
          className="max-h-28 min-h-[44px] flex-1 resize-none rounded-[22px] border border-border bg-surface px-4 py-2.5 text-[14px] focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent/10" />
        <button type="submit" disabled={busy || !text.trim()} aria-label={t.pages.sendMessage} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg shadow-[var(--shadow-lift)] transition-transform hover:scale-105 disabled:opacity-50"><Send className="h-5 w-5" aria-hidden /></button>
      </form>
      <p className="mt-1.5 text-center text-[11px] text-muted">{t.ct.aiNote}</p>
    </div>
  );
}

function Bubble({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <div className="flex items-end gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-ink-fg"><Sparkles className="h-3.5 w-3.5" aria-hidden /></span>
      <div className={cn("max-w-[84%] whitespace-pre-line rounded-[18px] rounded-bl-[6px] px-3.5 py-2 text-[14px] leading-relaxed shadow-[var(--shadow-soft)]", muted ? "border border-warn/30 bg-tint-5" : "bg-surface")}>{children}</div>
    </div>
  );
}

function SupportPanel({ c }: { c: ReturnType<typeof useContact> }) {
  const { t } = c;
  const [tab, setTab] = useState<"ai" | "team">("ai");
  const toTeam = (text: string) => { if (text) c.form.setValue("message", text); setTab("team"); };
  return (
    <div className="rounded-[26px] border border-border bg-[radial-gradient(120%_80%_at_100%_0%,var(--glow),transparent)] bg-raised/40 p-3.5 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="relative grid h-10 w-10 place-items-center rounded-full bg-ink text-ink-fg">{tab === "ai" ? <Sparkles className="h-4 w-4" aria-hidden /> : <span className="font-[family-name:var(--font-display)] text-[16px]">V</span>}<span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-bg bg-ok" /></span>
          <div><p className="text-[14.5px] font-semibold leading-tight">{tab === "ai" ? t.ct.aiName : "VEMORA"}</p><p className="flex items-center gap-1 text-[12px] text-muted"><Clock3 className="h-3 w-3" aria-hidden />{tab === "ai" ? t.ct.aiStatus : t.ct.reply}</p></div>
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-full border border-border bg-surface p-1" role="tablist">
          {([["ai", t.ct.aiTab, Sparkles], ["team", t.ct.teamTab, UserRound]] as const).map(([k, label, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn("inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors", tab === k ? "bg-ink text-ink-fg" : "text-muted hover:text-fg")}><Icon className="h-3.5 w-3.5" aria-hidden />{label}</button>
          ))}
        </div>
      </div>
      {tab === "ai" ? <AiChat onTeam={toTeam} /> : <ChatForm c={c} bare />}
    </div>
  );
}

export function ContactPageView({ variant = "split", email, telegram, faq = [] }: { variant?: ContactVariant; email?: string; telegram?: string; faq?: Faq[] }) {
  const c = useContact();
  const { t } = c;

  if (variant === "split") {
    return (
      <div className="mx-auto max-w-[1180px] px-5 py-12 sm:px-8 sm:py-16">
        <div className="grid overflow-hidden rounded-[32px] border border-border shadow-[var(--shadow-lift)] lg:grid-cols-[1fr_1.2fr]">
          <aside className="relative bg-ink p-8 text-white sm:p-10">
            <div className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgba(232,185,143,.35),transparent)]" aria-hidden />
            <p className="eyebrow !text-[#e8b98f]">{t.ct.eyebrow}</p>
            <h1 className="display mt-3 text-[36px] text-white sm:text-[46px]">{t.ct.title}</h1>
            <p className="mt-4 max-w-[42ch] text-white/65">{t.ct.sub}</p>
            <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[13px]"><Clock3 className="h-4 w-4 text-[#e8b98f]" aria-hidden />{t.ct.reply}</p>
            <h2 className="mt-10 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/50">{t.ct.channels}</h2>
            <div className="mt-3"><Channels email={email} telegram={telegram} dark /></div>
          </aside>
          <div className="bg-bg p-5 sm:p-8"><FormCard c={c} title={t.ct.write} /></div>
        </div>
      </div>
    );
  }

  if (variant === "channels") {
    return (
      <div className="pb-16">
        <section className="warm-glow">
          <div className="mx-auto max-w-[1180px] px-5 pb-10 pt-14 text-center sm:px-8">
            <p className="eyebrow">{t.ct.eyebrow}</p>
            <h1 className="display mx-auto mt-3 max-w-[18ch] text-[38px] sm:text-[54px]">{t.ct.title}</h1>
            <p className="mx-auto mt-4 max-w-[52ch] text-muted">{t.ct.sub}</p>
          </div>
        </section>
        <div className="mx-auto max-w-[1180px] px-5 sm:px-8">
          <Channels email={email} telegram={telegram} />
          <div className="mt-8 grid gap-8 lg:grid-cols-[1.3fr_1fr]">
            <FormCard c={c} title={t.ct.write} />
            <aside>
              <h2 className="text-[18px] font-semibold">{t.ct.faqTitle}</h2>
              <ul className="mt-4 space-y-2">
                {faq.slice(0, 4).map((f) => (
                  <li key={f.id}>
                    <details className="group rounded-[16px] border border-border bg-surface px-4 py-3 open:shadow-[var(--shadow-soft)]">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[14.5px] font-medium [&::-webkit-details-marker]:hidden">{f.question}<span className="text-accent transition-transform group-open:rotate-45">+</span></summary>
                      <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{f.answer}</p>
                    </details>
                  </li>
                ))}
              </ul>
              <Link href="/faq" className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-accent hover:underline">{t.ct.faqAll}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-[1180px] gap-8 px-5 py-8 sm:px-8 sm:py-10 lg:grid-cols-[1fr_1.15fr] lg:items-start">
      <div className="lg:sticky lg:top-24">
        <p className="eyebrow">{t.ct.eyebrow}</p>
        <h1 className="display mt-2 text-[34px] sm:text-[44px]">{t.ct.title}</h1>
        <p className="mt-3 max-w-[46ch] text-muted">{t.ct.sub}</p>
        <div className="mt-6"><Channels email={email} telegram={telegram} /></div>
      </div>
      <SupportPanel c={c} />
    </div>
  );
}
