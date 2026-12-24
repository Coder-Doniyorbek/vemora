"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Bot, CalendarClock, ChevronDown, CircleDollarSign, ClipboardList, FileText, Globe, History, Mail, Send, MapPin, MessageSquare, PenLine, Receipt, Sparkles, Star, StickyNote, Upload, UserRound, Wrench } from "lucide-react";
import Link from "next/link";
import { contactLine, telegramUrl } from "@/features/admin/contact";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Card, Chips, Pill } from "@/components/admin/kit";
import { FileChip, Money, StageRail, StatusBadge } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Confirm, Dialog, ErrorState, LoadingRows } from "@/components/ui/misc";
import { PrettySelect } from "@/components/ui/pretty-select";
import { useAgo } from "@/features/admin/order-table";
import { DeliverableUpload, MoneyTools, NotesEditor, QuoteBuilder, StatusChanger } from "@/features/admin/order-tools";
import { AdminHandoverPanel, requirementLabel } from "@/features/local/handover";
import { MessageThread } from "@/features/messages";
import { Timeline } from "@/features/timeline";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { cn, date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { OrderDetail } from "@/types/api";

const CAPS = ["document_writing", "translation", "data_transformation", "code_generation", "summarization"];
type Tab = "summary" | "messages" | "files" | "payments" | "timeline";
type Step = { key: keyof ReturnType<typeof useSteps>; tone: "accent" | "wait" | "ok" | "danger" };

function useSteps() {
  const { t } = useI18n();
  return t.ad.od.next;
}

function nextStep(status: string): Step {
  if (["SUBMITTED", "UNDER_REVIEW"].includes(status)) return { key: "quote", tone: "accent" };
  if (status === "QUOTATION_PENDING") return { key: "waitQuote", tone: "wait" };
  if (["QUOTATION_ACCEPTED", "DEPOSIT_PENDING"].includes(status)) return { key: "waitDeposit", tone: "wait" };
  if (["PAID", "PARTIALLY_PAID", "QUEUED", "MANUAL_PROCESSING", "REVISION_REQUESTED"].includes(status)) return { key: "work", tone: "accent" };
  if (status === "AI_PROCESSING") return { key: "aiRunning", tone: "wait" };
  if (status === "AI_REVIEW_REQUIRED") return { key: "aiReview", tone: "accent" };
  if (["COMPLETED_PENDING_FINAL_PAYMENT", "FINAL_PAYMENT_PENDING"].includes(status)) return { key: "waitFinal", tone: "wait" };
  if (status === "READY_FOR_DELIVERY") return { key: "release", tone: "accent" };
  if (["DELIVERED", "CLOSED"].includes(status)) return { key: "done", tone: "ok" };
  return { key: "stopped", tone: "danger" };
}

export default function AdminOrderPage() {
  const { t, locale } = useI18n();
  const D = t.ad.od;
  const ago = useAgo();
  const { id } = useParams<{ id: string }>();
  const { data: me } = useMe();
  const can = (p: string) => !!me?.permissions.includes(p);
  const q = useQuery({ queryKey: ["admin-order", id, locale], queryFn: () => api<OrderDetail>(`/admin/orders/${id}?lang=${locale}`), refetchInterval: 20_000 });
  const [tab, setTab] = useState<Tab>("summary");
  const [aiOpen, setAiOpen] = useState(false);
  const [cap, setCap] = useState("auto");
  const [instr, setInstr] = useState("");
  const [statusOpen, setStatusOpen] = useState(false);
  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => api(path, { method: "POST", body: body ?? {} }),
    onSuccess: () => { void q.refetch(); toast.success(t.common.saved); },
    onError: (e) => toast.error(errorMessage(e, t)),
  });
  if (q.isLoading) return <LoadingRows rows={8} />;
  if (q.error || !q.data) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} />;
  const o = q.data;
  const refresh = () => void q.refetch();
  const approvedUnreleased = o.deliverables.filter((d) => d.approved_at && !d.released_at);
  const working = ["QUEUED", "MANUAL_PROCESSING", "REVISION_REQUESTED", "AI_REVIEW_REQUIRED", "AI_PROCESSING"].includes(o.status);
  const canQuote = can("quotations.manage") && ["SUBMITTED", "UNDER_REVIEW", "QUOTATION_PENDING"].includes(o.status);
  const step = nextStep(o.status);
  const contact = (o as unknown as { contact_info?: Record<string, string> }).contact_info ?? {};
  const paidPct = o.total_minor > 0 ? Math.min(100, Math.round((o.paid_minor / o.total_minor) * 100)) : 0;
  const qst = D.qst as Record<string, string>;
  const fiSt = t.ad.fi.st as Record<string, string>;
  const fiKind = t.ad.fi.kinds as Record<string, string>;
  const customerName = o.customer?.full_name || (o.customer ? contactLine(o.customer) : "") || "—";

  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden />{t.admin.orders}</Link>

      {/* header */}
      <section className="mb-4 rounded-[22px] border border-border bg-surface p-5 shadow-[var(--shadow-soft)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
              <span className="tabular-nums">#{o.order_number}</span>
              {o.is_custom && <Pill tone="info"><PenLine />{t.admin.custom}</Pill>}
              {o.is_local && <Pill tone="accent"><MapPin />{t.ax.local}{o.area ? ` · ${o.area.name}` : ""}</Pill>}
              {o.ai_assisted && <Pill><Bot />AI</Pill>}
            </p>
            <h1 className="display mt-1 text-[26px] leading-tight">{o.title}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
              {o.customer && <Link href={`/admin/customers/${o.customer.id}`} className="inline-flex items-center gap-1.5 font-medium text-fg hover:text-accent"><UserRound className="h-3.5 w-3.5" aria-hidden />{customerName}</Link>}
              <span aria-hidden>·</span><span>{o.service_name ?? t.admin.custom}</span>
              <span aria-hidden>·</span><span title={date(o.created_at, locale, true)}>{ago(o.created_at)}</span>
            </p>
          </div>
          <StatusBadge status={o.status} staff />
        </div>
        <div className="mt-4"><StageRail status={o.status} /></div>
      </section>

      {/* next step */}
      <section className={cn("mb-4 flex flex-wrap items-center gap-3 rounded-[18px] border px-4 py-3",
        step.tone === "accent" ? "border-accent/50 bg-tint-0/60" : step.tone === "ok" ? "border-ok/30 bg-tint-1/50" : step.tone === "danger" ? "border-danger/30 bg-danger/5" : "border-border bg-surface")}>
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-[12px]", step.tone === "accent" ? "bg-accent text-accent-fg" : step.tone === "ok" ? "bg-ok text-white" : step.tone === "danger" ? "bg-danger text-white" : "bg-raised text-muted")}>
          {step.tone === "wait" ? <CalendarClock className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted">{D.nextTitle}</p>
          <p className="text-[14px] font-medium">{D.next[step.key]}</p>
        </div>
        {step.key === "quote" && canQuote && <QuoteBuilder order={o} onDone={refresh} />}
        {step.key === "aiReview" && o.ai_executions?.[0] && <Button asChild size="sm"><Link href={`/admin/ai/${o.ai_executions[0].id}`}>{t.admin.review}</Link></Button>}
        {step.key === "release" && !o.is_local && can("deliverables.manage") && (
          <Confirm title={t.admin.release} body={`${approvedUnreleased.length} file(s)`} confirmLabel={t.admin.release} onConfirm={() => action.mutateAsync({ path: `/admin/orders/${o.id}/release` })}
            trigger={<Button size="sm">{t.admin.release}</Button>} />
        )}
        {step.key === "waitDeposit" && <Button size="sm" variant="outline" onClick={() => setTab("messages")}><MessageSquare className="h-4 w-4" aria-hidden />{D.writeCustomer}</Button>}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="min-w-0">
          <div className="mb-3">
            <Chips label={t.dash.order} value={tab} onChange={setTab} items={[
              { key: "summary", label: t.dash.tabs.summary, icon: <ClipboardList /> },
              { key: "messages", label: t.dash.tabs.messages, icon: <MessageSquare /> },
              { key: "files", label: t.dash.tabs.files, icon: <FileText />, count: o.attachments.length + o.deliverables.length || undefined },
              { key: "payments", label: t.dash.tabs.payments, icon: <Receipt />, count: o.payments.length || undefined },
              { key: "timeline", label: t.dash.tabs.timeline, icon: <History /> },
            ]} />
          </div>

          {tab === "summary" && (
            <div className="space-y-4">
              <Card title={D.request} icon={<ClipboardList />}>
                <p className="whitespace-pre-line text-[14.5px] leading-relaxed">{o.description || "—"}</p>
                {Object.keys(o.requirements).length > 0 && (
                  <dl className="mt-4 grid gap-3 rounded-[14px] bg-bg/70 p-3.5 text-[13px] sm:grid-cols-2">
                    {Object.entries(o.requirements).map(([k, v]) => { const [kl, vl] = requirementLabel(t, k, v); return <div key={k}><dt className="text-[11.5px] text-muted">{kl}</dt><dd className="font-medium">{vl}</dd></div>; })}
                  </dl>
                )}
                <dl className="mt-4 grid gap-3 border-t border-border pt-4 text-[13px] sm:grid-cols-3">
                  <Info icon={<Globe />} label={t.custom.language} value={o.preferred_language.toUpperCase()} />
                  <Info icon={<CalendarClock />} label={t.custom.deadline} value={o.deadline ? date(o.deadline, locale) : "—"} />
                  {Object.entries(contact).filter(([, v]) => v).map(([k, v]) => <Info key={k} icon={<Mail />} label={(D.contact as Record<string, string>)[k] ?? k} value={v} />)}
                </dl>
                {o.attachments.length > 0 && <div className="mt-4 grid gap-2 sm:grid-cols-2">{o.attachments.map((a) => <FileChip key={a.id} file={a} />)}</div>}
              </Card>

              {o.quotations.length > 0 && (
                <Card title={t.dash.quotation} icon={<Receipt />} bodyClass="p-0">
                  <ul className="divide-y divide-border">
                    {o.quotations.map((qq) => (
                      <li key={qq.id} className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="flex flex-wrap items-center gap-2 text-[13px]">
                            <Pill tone={qq.status === "ACCEPTED" ? "ok" : qq.status === "PENDING" ? "accent" : qq.status === "REJECTED" ? "danger" : "muted"}>{qst[qq.status] ?? qq.status}</Pill>
                            <span className="text-muted">{qq.source === "ENGINE" ? D.auto : D.manual} · {date(qq.created_at, locale, true)}</span>
                          </span>
                          <span className="text-right">
                            <Money minor={qq.total_minor} currency={qq.currency} className={cn("text-[15px] font-semibold", qq.total_minor === 0 && "text-danger")} />
                            <span className="block text-[11.5px] text-muted">{t.common.deposit}: <Money minor={qq.deposit_minor} currency={qq.currency} /></span>
                          </span>
                        </div>
                        {qq.line_items.length > 0 && (
                          <ul className="mt-2 space-y-0.5 text-[12.5px] text-muted">
                            {qq.line_items.map((li, i) => <li key={i} className="flex justify-between gap-3"><span className="truncate">{li.description} × {li.quantity}</span><Money minor={li.total_minor} currency={qq.currency} /></li>)}
                          </ul>
                        )}
                        {qq.total_minor === 0 && <p className="mt-2 text-[12px] text-danger">{D.zeroWarn}</p>}
                        {qq.rejection_reason && <p className="mt-2 text-[12.5px] italic text-muted">“{qq.rejection_reason}”</p>}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {(o.ai_executions?.length ?? 0) > 0 && (
                <Card title={t.admin.executions} icon={<Bot />} bodyClass="p-0">
                  <ul className="divide-y divide-border text-[13px]">
                    {o.ai_executions!.map((ex) => (
                      <li key={ex.id}><Link href={`/admin/ai/${ex.id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-tint-0/30">
                        <span>#{ex.attempt} · {ex.capability ?? "auto"} · <span className="text-muted">{ago(ex.created_at)}</span></span>
                        <Pill tone={ex.status === "REVIEW_REQUIRED" ? "accent" : ex.status === "FAILED" ? "danger" : ex.status === "APPROVED" ? "ok" : "muted"}>{(t.ad.ai.st as Record<string, string>)[ex.status] ?? ex.status}</Pill>
                      </Link></li>
                    ))}
                  </ul>
                </Card>
              )}

              {o.review_rating && (
                <Card title={t.admin.reviews} icon={<Star />} action={<Button size="sm" variant="outline" onClick={() => action.mutate({ path: `/admin/orders/${o.id}/review-visibility`, body: { public: !o.review_public } })}>{o.review_public ? t.admin.hide : t.admin.makePublic}</Button>}>
                  <p className="tracking-wider text-accent">{"★".repeat(o.review_rating)}<span className="text-border">{"★".repeat(5 - o.review_rating)}</span></p>
                  <p className="mt-1 text-[14px]">{o.review_text}</p>
                </Card>
              )}

              {can("orders.manage") && <NotesEditor order={o} onDone={refresh} />}
            </div>
          )}
          {tab === "messages" && <Card title={D.chatWith.replace("{name}", customerName)} icon={<MessageSquare />}><MessageThread orderId={o.id} staff /></Card>}
          {tab === "files" && (
            <div className="space-y-4">
              <Card title={D.customerFiles} icon={<FileText />}>{o.attachments.length ? <div className="grid gap-2 sm:grid-cols-2">{o.attachments.map((a) => <FileChip key={a.id} file={a} />)}</div> : <p className="text-[13.5px] text-muted">{D.noFiles}</p>}</Card>
              <Card title={t.dash.deliverables} icon={<Upload />}>
                {o.deliverables.length ? (
                  <ul className="space-y-2">
                    {o.deliverables.map((d) => (
                      <li key={d.id} className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">{d.attachment && <FileChip file={{ ...d.attachment, name: d.title }} />}</div>
                        <Pill tone={d.released_at ? "ok" : d.approved_at ? "accent" : "muted"}>{d.released_at ? D.released : d.approved_at ? D.approved : D.draft}</Pill>
                        {!d.released_at && can("deliverables.manage") && <Confirm danger title={t.common.delete} confirmLabel={t.common.delete} onConfirm={() => api(`/admin/orders/${o.id}/deliverables/${d.id}`, { method: "DELETE" }).then(refresh).catch((e) => toast.error(errorMessage(e, t)))}
                          trigger={<Button variant="ghost" size="sm">{t.common.delete}</Button>} />}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-[13.5px] text-muted">{D.noResults}</p>}
              </Card>
              {(o.ai_outputs?.length ?? 0) > 0 && <Card title={t.admin.aiOutputs} icon={<Bot />}><div className="grid gap-2 sm:grid-cols-2">{o.ai_outputs!.map((a) => <FileChip key={a.id} file={a} />)}</div></Card>}
            </div>
          )}
          {tab === "payments" && (
            <Card title={t.dash.payments} icon={<Receipt />} bodyClass="p-0">
              {o.payments.length === 0 ? <p className="px-5 py-6 text-[13.5px] text-muted">{t.ad.fi.noPayments}</p> : (
                <ul className="divide-y divide-border">{o.payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <span className="min-w-0 text-[13px]"><span className="font-medium capitalize">{p.provider.toLowerCase()}</span> <span className="text-muted">· {fiKind[p.kind] ?? p.kind} · {p.reference} · {date(p.created_at, locale, true)}</span>
                      {p.provider_transaction_id && <span className="block text-[11.5px] text-muted">txn {p.provider_transaction_id}</span>}</span>
                    <span className="flex items-center gap-2"><Money minor={p.amount_minor} currency={p.currency} className="font-semibold" /><Pill tone={p.status === "SUCCEEDED" ? "ok" : p.status === "FAILED" ? "danger" : "muted"}>{fiSt[p.status] ?? p.status}</Pill></span>
                  </li>
                ))}</ul>
              )}
            </Card>
          )}
          {tab === "timeline" && <Card title={t.dash.tabs.timeline} icon={<History />}><Timeline events={o.events} staff /></Card>}
        </div>

        {/* side */}
        <aside className="space-y-4">
          {o.handover && <AdminHandoverPanel order={o} onDone={refresh} />}

          <Card title={D.money} icon={<CircleDollarSign />}>
            {o.total_minor > 0 ? (
              <>
                <div className="flex items-end justify-between gap-2">
                  <span><span className="block text-[11.5px] text-muted">{t.common.total}</span><Money minor={o.total_minor} currency={o.currency} className="text-[22px] font-semibold" /></span>
                  <span className="text-[12px] tabular-nums text-muted">{paidPct}%</span>
                </div>
                <span className="mt-2 block h-2 overflow-hidden rounded-full bg-raised"><span className={cn("block h-full rounded-full", paidPct === 100 ? "bg-ok" : "bg-accent")} style={{ width: `${paidPct}%` }} /></span>
                <dl className="mt-3 space-y-1.5 text-[13px]">
                  <Row k={t.common.deposit} v={<Money minor={o.deposit_minor} currency={o.currency} />} />
                  <Row k={t.common.paid} v={<Money minor={o.paid_minor} currency={o.currency} className="text-ok" />} />
                  <Row k={t.common.remaining} v={<Money minor={o.remaining_minor} currency={o.currency} className="font-semibold" />} />
                </dl>
              </>
            ) : <p className="text-[13px] text-muted">{D.noPriceYet}</p>}
            {can("finance.manage") && <div className="mt-3 border-t border-border pt-3"><MoneyTools order={o} onDone={refresh} /></div>}
          </Card>

          {canQuote && step.key !== "quote" && <Card title={t.dash.quotation} icon={<Receipt />}><p className="mb-3 text-[12.5px] text-muted">{D.requote}</p><QuoteBuilder order={o} onDone={refresh} /></Card>}

          {(working || (o.status === "READY_FOR_DELIVERY" && !o.is_local)) && (can("deliverables.manage") || can("ai.operate")) && (
            <Card title={D.work} icon={<Wrench />}>
              {working && can("ai.operate") && o.status !== "AI_PROCESSING" && (
                <Button variant="outline" className="mb-3 w-full" onClick={() => setAiOpen(true)}><Bot className="h-4 w-4" aria-hidden />{t.admin.startAi}</Button>
              )}
              {o.status === "AI_PROCESSING" && <p className="mb-3 flex items-center gap-2 text-[13px] text-muted"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" />{t.status.AI_PROCESSING}…</p>}
              {can("deliverables.manage") && o.status !== "READY_FOR_DELIVERY" && (
                <>
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">{D.uploadResult}</p>
                  <DeliverableUpload order={o} onDone={refresh} />
                </>
              )}
              {working && o.status !== "AI_PROCESSING" && can("deliverables.manage") && (
                <div className="mt-4 border-t border-border pt-4">
                  <p className="mb-2 text-[12px] text-muted">{t.admin.completeHint}</p>
                  <Button className="w-full" disabled={!approvedUnreleased.length && !o.is_local} loading={action.isPending} onClick={() => action.mutate({ path: `/admin/orders/${o.id}/complete` })}>{t.admin.completeWork}</Button>
                  {!approvedUnreleased.length && !o.is_local && <p className="mt-1.5 text-[11.5px] text-muted">{D.needResult}</p>}
                </div>
              )}
            </Card>
          )}

          {o.customer && (
            <Card title={t.admin.customer} icon={<UserRound />}>
              <Link href={`/admin/customers/${o.customer.id}`} className="flex items-center gap-3 hover:text-accent">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-tint-0 text-[13px] font-semibold uppercase text-accent">{customerName[0]}</span>
                <span className="min-w-0"><span className="block truncate text-[13.5px] font-medium">{customerName}</span><span className="block truncate text-[12px] text-muted">{contactLine(o.customer)}</span></span>
              </Link>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="outline" className="flex-1" onClick={() => setTab("messages")}><MessageSquare className="h-4 w-4" aria-hidden />{D.write}</Button>
                {telegramUrl(o.customer) ? <Button size="sm" variant="ghost" asChild><a href={telegramUrl(o.customer)!} target="_blank" rel="noopener noreferrer"><Send className="h-4 w-4" aria-hidden />Telegram</a></Button>
                  : !o.customer.telegram_only && <Button size="sm" variant="ghost" asChild><a href={`mailto:${o.customer.email}`}><Mail className="h-4 w-4" aria-hidden />Email</a></Button>}
              </div>
            </Card>
          )}

          {can("orders.manage") && (
            <section className="rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
              <button type="button" onClick={() => setStatusOpen(!statusOpen)} aria-expanded={statusOpen} className="flex w-full items-center justify-between gap-2 px-5 py-3 text-left text-[13.5px] font-semibold">
                <span className="flex items-center gap-2"><StickyNote className="h-4 w-4 text-accent" aria-hidden />{t.admin.changeStatus}</span>
                <ChevronDown className={cn("h-4 w-4 text-muted transition-transform", statusOpen && "rotate-180")} aria-hidden />
              </button>
              {statusOpen && <div className="border-t border-border px-5 py-4"><p className="mb-3 text-[12px] text-muted">{D.statusHint}</p><StatusChanger order={o} onDone={refresh} /></div>}
            </section>
          )}
        </aside>
      </div>

      <Dialog open={aiOpen} onOpenChange={setAiOpen} title={t.admin.startAi}
        footer={<Button loading={action.isPending} onClick={() => action.mutate({ path: `/admin/orders/${o.id}/ai/start`, body: { capability: cap === "auto" ? null : cap, instructions: instr || null } }, { onSuccess: () => setAiOpen(false) })}><Bot className="h-4 w-4" aria-hidden />{t.admin.startAi}</Button>}>
        <div className="space-y-4">
          <Field label={t.admin.capability}>{(fid) => <PrettySelect id={fid} value={cap} onValueChange={setCap} options={[{ value: "auto", label: D.capAuto }, ...CAPS.map((c) => ({ value: c, label: (D.caps as Record<string, string>)[c] ?? c }))]} />}</Field>
          <Field label={t.admin.instructions} optional={t.common.optional}>{(fid) => <Textarea id={fid} value={instr} onChange={(e) => setInstr(e.target.value)} rows={4} />}</Field>
        </div>
      </Dialog>
    </>
  );
}

function Info({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 text-muted [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>
      <div className="min-w-0"><dt className="text-[11.5px] text-muted">{label}</dt><dd className="truncate font-medium">{value}</dd></div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>;
}
