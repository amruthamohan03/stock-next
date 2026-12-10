"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { StatusBadge } from "@/components/ui/status-badge";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { apiPatch } from "@/lib/api-client";
import { TAX_STATUS_LABEL, submittedDateError, todayIso, type TaxStatus } from "@/lib/income-tax";

/** Badge with the submitted date. Shared by the statement page and the list. */
export function TaxStatusBadge({ status, submittedAt }: { status: TaxStatus; submittedAt?: string }) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <StatusBadge status={status} label={TAX_STATUS_LABEL[status]} />
      {status === "SUBMITTED" && submittedAt && (
        <span className="whitespace-nowrap text-[11px] text-faint">on {submittedAt}</span>
      )}
    </span>
  );
}

/**
 * Asks for the submitted date (today by default, never in the future) before
 * submitting. Shared by the editor and the statement page. `onSubmit` returns
 * an error message to show here, or null when it succeeded.
 */
export function SubmitDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (date: string) => Promise<string | null>;
}) {
  const [date, setDate] = useState(todayIso);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (busy) return;
    setError(null);
    onClose();
  };

  const submit = async () => {
    const invalid = submittedDateError(date);
    if (invalid) return setError(invalid);
    setBusy(true);
    const failed = await onSubmit(date);
    setBusy(false);
    setError(failed);
  };

  return (
    <Modal open={open} onClose={close} title="Submit statement" size="md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-4"
      >
        <div className="space-y-1.5">
          <Label htmlFor="submitted-on">Submitted on</Label>
          <Input
            id="submitted-on"
            type="date"
            value={date}
            max={todayIso()}
            onChange={(e) => {
              setDate(e.target.value);
              setError(null);
            }}
            required
          />
          {error && (
            <p role="alert" className="text-xs text-rose-500">
              {error}
            </p>
          )}
        </div>
        <p className="text-sm text-muted">
          A submitted statement can&apos;t be edited or deleted. Only someone who can approve income tax can
          reopen it as a draft.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={busy}>
            <Send className="h-4 w-4" /> {busy ? "Submitting…" : "Submit"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Status and its one available move on the statement page: submit a draft,
 * or (for users who can approve) reopen a submitted statement as a draft.
 */
export default function StatusActions({
  id,
  status,
  submittedAt,
  canReopen,
  yearLocked,
}: {
  id: number;
  status: TaxStatus;
  submittedAt: string;
  canReopen: boolean;
  yearLocked: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [submitting, setSubmitting] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (date: string) => {
    const result = await apiPatch("/api/income-tax", { id, status: "SUBMITTED", submitted_on: date });
    if (!result.success) return result.message;
    toast.success(result.message);
    setSubmitting(false);
    router.refresh();
    return null;
  };

  const reopen = async () => {
    const ok = await confirm({
      title: "Reopen as a draft?",
      description: "The submitted date is cleared and the statement can be edited again.",
      confirmLabel: "Reopen",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    const result = await apiPatch("/api/income-tax", { id, status: "DRAFT" });
    setBusy(false);
    if (toast.fromResult(result)) router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <TaxStatusBadge status={status} submittedAt={submittedAt} />
      {!yearLocked && status === "DRAFT" && (
        <>
          <Button size="sm" onClick={() => setSubmitting(true)}>
            <Send className="h-4 w-4" /> Submit
          </Button>
          <SubmitDialog open={submitting} onClose={() => setSubmitting(false)} onSubmit={submit} />
        </>
      )}
      {!yearLocked && status === "SUBMITTED" && canReopen && (
        <Button variant="outline" size="sm" onClick={reopen} loading={busy}>
          <RotateCcw className="h-4 w-4" /> Reopen
        </Button>
      )}
    </div>
  );
}
