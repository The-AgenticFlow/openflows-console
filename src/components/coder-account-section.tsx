// CoderAccountSection: the signed-in user's Coder connection and deployment link.
// Manager provides the deployment URL and account ID without a credential.
"use client";

import { useMutation } from "@tanstack/react-query";

import { api, type ConsoleError } from "@/lib/client/api";
import { useCoderIdentity } from "@/lib/client/queries";
import { useT } from "@/lib/preferences/client";

import { Button, buttonClass } from "./ui/button";
import { IconCheck, IconTerminal } from "./ui/icons";
import { ErrorNotice, Field, NotAvailable, SettingsSection, Skeleton } from "./ui/primitives";

function deploymentLink(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function CoderAccountSection() {
  const { t } = useT();
  const coder = useCoderIdentity();
  const deployment = deploymentLink(coder.data?.account?.deployment);
  const link = useMutation({ mutationFn: () => api.startCoderLink(), onSuccess: (r) => window.location.assign(r.authorization_url) });

  return (
      <div id="coder" className="scroll-mt-20">
        <SettingsSection title={t.account.coder} description={t.account.coderBody}>
          {coder.isPending ? <Skeleton className="h-10" /> : coder.error ? (
            <NotAvailable title={t.account.coder} description={t.account.coderUnavailable} />
          ) : !coder.data.configured ? (
            <p className="text-sm text-muted">{t.account.coderNotRequired}</p>
          ) : coder.data.account ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-lg border border-success/25 bg-success-soft px-4 py-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-success text-on-primary"><IconCheck size={15} strokeWidth={2.5} /></span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t.account.linked}</p>
                  <p className="truncate text-xs text-muted">{t.account.linkedTo} <span className="font-mono">{coder.data.account.deployment}</span></p>
                </div>
              </div>
              <dl className="divide-y divide-border">
                <Field label={t.account.accountId} copy={coder.data.account.id} mono>{coder.data.account.id}</Field>
              </dl>
              {deployment ? (
                <a className={buttonClass("primary")} href={deployment} rel="noreferrer">{t.account.openCoder}</a>
              ) : <p className="text-sm text-muted">{t.account.coderUnavailable}</p>}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border border-warning/25 bg-warning-soft px-4 py-3">
                <IconTerminal size={18} className="mt-0.5 text-warning" />
                <div>
                  <p className="text-sm font-medium">{t.account.notLinked}</p>
                  <p className="mt-0.5 text-sm text-muted">{t.account.coderPrompt}</p>
                </div>
              </div>
              {link.error ? <ErrorNotice error={link.error as ConsoleError} /> : null}
              <Button variant="primary" loading={link.isPending} onClick={() => link.mutate()}>{t.account.coderConnect}</Button>
            </div>
          )}
        </SettingsSection>
      </div>

  );
}
