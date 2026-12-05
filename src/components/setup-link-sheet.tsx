"use client";

import { Check, CheckCircle2, Copy, MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { formatPhone, whatsappLink } from "@/lib/phone";
import { APP_NAME } from "@/lib/brand";
import { parentInviteMessage, type InviteLang } from "@/lib/parent-invite";

export type SetupLinkInfo = { name: string; phone: string; setupLink: string | null; created?: boolean };

const WA_GREEN = "bg-[#1fa855] text-white shadow-xs hover:brightness-95";

/**
 * Shown after creating an account (FR-AUTH-02). The creator copies the link
 * or opens their own WhatsApp with a pre-written message — no paid API.
 * Parents get the invitation in English and Urdu as two separate messages.
 */
export function SetupLinkSheet({
  info,
  academyName,
  onClose,
  continueLabel,
  audience = "staff",
}: {
  info: SetupLinkInfo | null;
  academyName: string;
  onClose: () => void;
  continueLabel?: string;
  audience?: "parent" | "staff";
}) {
  const [copied, setCopied] = useState(false);
  if (!info) return null;
  const firstName = info.name.split(" ")[0];
  const parent = audience === "parent";

  async function copy() {
    try {
      await navigator.clipboard.writeText(info!.setupLink!);
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy — long-press the link to copy it");
    }
  }

  const staffMessage = info.setupLink
    ? `Assalam-o-Alaikum ${firstName}! Your ${academyName} account on ${APP_NAME} is ready.\n\nTap this link to set your password (valid for 7 days):\n${info.setupLink}\n\nThen sign in with your mobile number ${formatPhone(info.phone)}.`
    : "";

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={info.setupLink ? "Share the setup link" : "Account ready"}
      description={
        info.setupLink
          ? `${info.name} uses this link once to set a password. It expires in 7 days.`
          : `${info.name} already has a password and can sign in with ${formatPhone(info.phone)}.`
      }
      footer={
        !info.setupLink ? (
          <Button onClick={onClose}>Done</Button>
        ) : parent ? (
          <>
            <Button variant={continueLabel ? "primary" : "secondary"} onClick={onClose}>{continueLabel ?? "Done"}</Button>
            <Button variant="secondary" onClick={copy}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy link"}
            </Button>
          </>
        ) : (
          <>
            {continueLabel && <Button variant="ghost" onClick={onClose}>{continueLabel}</Button>}
            <Button variant="secondary" onClick={copy}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy link"}
            </Button>
            <a
              href={whatsappLink(info.phone, staffMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className={cn("inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-[15px] font-semibold", WA_GREEN)}
            >
              <MessageCircle className="size-[18px]" aria-hidden /> Share on WhatsApp
            </a>
          </>
        )
      }
    >
      {info.setupLink && (
        <div className="space-y-4">
          <div className="break-all rounded-lg border border-dashed border-border-strong bg-surface-2 p-3 font-mono text-[13px] leading-5 text-muted select-all">
            {info.setupLink}
          </div>
          {/* key: a fresh link (next parent) starts with nothing marked as sent */}
          {parent && <ParentWhatsApp key={info.setupLink} phone={info.phone} link={info.setupLink} />}
          <Notice tone="info">Only share this with {firstName}. Anyone with the link can set the password.</Notice>
        </div>
      )}
    </Sheet>
  );
}

/** Two pre-typed WhatsApp messages: send English, come back, send Urdu. */
function ParentWhatsApp({ phone, link }: { phone: string; link: string }) {
  const [sent, setSent] = useState<Record<InviteLang, boolean>>({ en: false, ur: false });
  const options: { lang: InviteLang; label: string; hint: string }[] = [
    { lang: "en", label: "English", hint: "Message 1" },
    { lang: "ur", label: "اردو", hint: "Message 2" },
  ];

  return (
    <section aria-labelledby="wa-title">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 id="wa-title" className="text-sm font-semibold">Send on WhatsApp</h3>
        <span className="text-[13px] text-muted">{formatPhone(phone)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {options.map(({ lang, label, hint }) => (
          <a
            key={lang}
            href={whatsappLink(phone, parentInviteMessage(lang, link))}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setSent((s) => ({ ...s, [lang]: true }))}
            className={cn(
              "flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-2.5 text-center transition-[filter,background-color] active:scale-[0.98]",
              sent[lang] ? "border border-success/40 bg-success-soft text-success-fg hover:brightness-[0.97]" : WA_GREEN,
            )}
          >
            <span className="flex items-center gap-1.5 text-[15px] font-semibold" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
              {sent[lang] ? <CheckCircle2 className="size-[18px]" aria-hidden /> : <MessageCircle className="size-[18px]" aria-hidden />}
              {label}
            </span>
            <span className={cn("text-xs", sent[lang] ? "opacity-90" : "text-white/85")}>{sent[lang] ? "Opened · tap to resend" : hint}</span>
          </a>
        ))}
      </div>
      <p className="mt-2 text-[13px] leading-5 text-muted">
        Send both, so every parent can read it. WhatsApp opens with the message typed — just tap send, then come back for the second.
      </p>
    </section>
  );
}
