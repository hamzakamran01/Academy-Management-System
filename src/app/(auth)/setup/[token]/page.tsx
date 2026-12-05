import { LinkIcon } from "lucide-react";
import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { APP_NAME } from "@/lib/brand";
import { formatPhone } from "@/lib/phone";
import { findSetupToken } from "@/server/modules/auth";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "Set your password", robots: { index: false } };

export default async function SetupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = token.length >= 20 && token.length <= 100 ? await findSetupToken(token) : null;

  if (!found) {
    return (
      <EmptyState
        className="py-6"
        icon={LinkIcon}
        title="This link has expired"
        description="Setup links work once and last 7 days. Ask the academy office to send you a new one."
        action={<ButtonLink href="/login" variant="secondary">Go to sign in</ButtonLink>}
      />
    );
  }

  const parentWelcome = found.isParent && !found.isReset;
  const phone = <span className="font-semibold text-fg">{formatPhone(found.phone)}</span>;
  return (
    <>
      {parentWelcome && (
        <ol className="mb-5 flex items-center gap-2 text-[13px] font-medium" aria-label="Getting started">
          <li className="flex items-center gap-1.5 text-primary" aria-current="step">
            <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-fg">1</span>
            Set password
          </li>
          <li className="h-px flex-1 bg-border" aria-hidden />
          <li className="flex items-center gap-1.5 text-muted">
            <span className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-xs font-bold ring-1 ring-border">2</span>
            Install app
          </li>
        </ol>
      )}
      <h1 className="text-2xl font-bold tracking-tight">
        {found.isReset ? "Reset your password" : parentWelcome ? "Welcome, dear parent" : `Welcome to ${APP_NAME}`}
      </h1>
      <p className="mt-1.5 text-[15px] text-muted">
        {parentWelcome ? (
          <>Create a password to follow your child's diary, test scores and homework. You'll sign in with {phone} and this password.</>
        ) : (
          <>Create a password for {phone}. You'll use it with your mobile number to sign in.</>
        )}
      </p>
      <SetupForm token={token} phone={found.phone} strong={found.strong} />
    </>
  );
}
