"use client";

import { CheckCircle2, Download, MoreVertical, PlusSquare, Share, Smartphone, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { Sheet } from "@/components/ui/sheet";
import { APP_NAME } from "@/lib/brand";
import { useInstall, type Platform } from "@/lib/use-install";

const SNOOZE_MS = 3 * 86_400_000;
const KEY = { install: "kms:snooze-install", open: "kms:snooze-open-app" } as const;

function snoozed(key: string): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(key) ?? 0) < SNOOZE_MS;
  } catch {
    return false;
  }
}
function snooze(key: string) {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {}
}

/**
 * Home-screen nudge (UX-11). In the browser it asks people to install the app;
 * once they have it (on any device) it points them to the app instead.
 * `welcome` is the first visit right after setting a password.
 */
export function InstallNudge({ installed, welcome, isParent }: { installed: boolean; welcome: boolean; isParent: boolean }) {
  const { ready, platform, standalone, canPrompt, promptInstall } = useInstall();
  const [hidden, setHidden] = useState<{ install: boolean; open: boolean } | null>(null);
  const [justInstalled, setJustInstalled] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => setHidden({ install: snoozed(KEY.install), open: snoozed(KEY.open) }), []);

  if (!ready || !hidden) return null;
  const mobile = platform !== "desktop";

  const allSet = welcome && (
    <Notice tone="success" icon={CheckCircle2} className="mb-4" title="You're all set">
      Your password is saved. Sign in any time with your mobile number and this password.
    </Notice>
  );

  // Already inside the home-screen app.
  if (standalone) return allSet || null;

  if (justInstalled) {
    return (
      <Notice tone="success" icon={CheckCircle2} className="mb-4" title={`${APP_NAME} is installed`}>
        Open it from your home screen — it sits with your other apps.
      </Notice>
    );
  }

  // Has the app somewhere: point there instead of asking to install again.
  if (installed && !welcome) {
    if (hidden.open || (!mobile && !isParent)) return null;
    return (
      <Banner
        icon={<Smartphone className="size-5" aria-hidden />}
        title={mobile ? `Open the ${APP_NAME} app` : `Use the ${APP_NAME} app on your phone`}
        onClose={() => {
          snooze(KEY.open);
          setHidden({ ...hidden, open: true });
        }}
      >
        {mobile ? (
          <>
            It's already on this phone — open it from your home screen for a faster experience and alerts.{" "}
            <Link href="/install" className="font-semibold text-primary underline-offset-4 hover:underline">
              Not there?
            </Link>
          </>
        ) : (
          "You've installed it on your phone. Open it there for daily updates and notifications."
        )}
      </Banner>
    );
  }

  // Installing is a phone thing; desktop just gets the welcome line.
  if (!mobile) return allSet || null;
  if (!welcome && hidden.install) return null;

  async function install() {
    if (canPrompt) {
      if (await promptInstall()) setJustInstalled(true);
    } else setHelp(true);
  }

  return (
    <>
      <section
        aria-labelledby="install-title"
        className="relative mb-4 overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-card sm:p-5"
      >
        <div className="pointer-events-none absolute -end-16 -top-16 size-44 rounded-full bg-primary-soft blur-2xl" aria-hidden />
        {!welcome && (
          <button
            type="button"
            onClick={() => {
              snooze(KEY.install);
              setHidden({ ...hidden, install: true });
            }}
            className="absolute end-2 top-2 inline-flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2"
            aria-label="Not now"
          >
            <X className="size-5" />
          </button>
        )}
        {welcome && (
          <p className="relative mb-3 inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[13px] font-semibold text-success-fg">
            <CheckCircle2 className="size-4" aria-hidden /> Password saved · one last step
          </p>
        )}
        <div className="relative flex items-start gap-3.5 pe-8">
          <LogoMark className="size-12 shrink-0 rounded-[14px] shadow-xs" />
          <div className="min-w-0">
            <h2 id="install-title" className="text-[17px] font-semibold leading-6">
              Install {APP_NAME} on your phone
            </h2>
            <p className="mt-1 text-sm text-muted">
              {isParent
                ? "Diary, test scores, homework and reports in one tap — right next to your other apps."
                : "Open it in one tap from your home screen, like any other app."}
            </p>
          </div>
        </div>
        <Button size="lg" block className="relative mt-4" onClick={install}>
          <Download aria-hidden /> Install app
        </Button>
      </section>

      <InstallSteps open={help} onOpenChange={setHelp} platform={platform} />
    </>
  );
}

function Banner({ icon, title, children, onClose }: { icon: React.ReactNode; title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-xl bg-info-soft p-3.5 text-sm text-info-fg">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-semibold">{title}</p>
        <p className="leading-5 opacity-95">{children}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="-me-1.5 -mt-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
        aria-label="Dismiss"
      >
        <X className="size-[18px]" />
      </button>
    </div>
  );
}

/** Manual steps when the browser has no one-tap install (iPhone, in-app browsers). */
export function InstallSteps({ open, onOpenChange, platform }: { open: boolean; onOpenChange: (o: boolean) => void; platform: Platform }) {
  const ios = platform === "ios";
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`Add ${APP_NAME} to your home screen`}
      description="Takes about 10 seconds."
      footer={<Button onClick={() => onOpenChange(false)}>Got it</Button>}
    >
      <ol className="space-y-3.5 text-[15px]">
        {ios ? (
          <>
            <Step n={1}>
              Opened from WhatsApp? Tap the <b>Safari</b> icon to open this page in Safari.
            </Step>
            <Step n={2}>
              Tap <Share className="inline size-4 align-text-bottom" aria-label="Share" /> <b>Share</b> at the bottom of the screen.
            </Step>
            <Step n={3}>
              Choose <PlusSquare className="inline size-4 align-text-bottom" aria-hidden /> <b>Add to Home Screen</b>, then <b>Add</b>.
            </Step>
          </>
        ) : (
          <>
            <Step n={1}>
              Opened from WhatsApp? Tap <MoreVertical className="inline size-4 align-text-bottom" aria-label="menu" /> and choose <b>Open in Chrome</b>.
            </Step>
            <Step n={2}>
              In Chrome, tap the <MoreVertical className="inline size-4 align-text-bottom" aria-label="menu" /> menu.
            </Step>
            <Step n={3}>
              Tap <b>Install app</b> or <b>Add to Home screen</b>, then <b>Install</b>.
            </Step>
          </>
        )}
        <Step n={4}>Open {APP_NAME} from your home screen from now on.</Step>
      </ol>
    </Sheet>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-soft-fg">{n}</span>
      <span className="pt-0.5 leading-6">{children}</span>
    </li>
  );
}
