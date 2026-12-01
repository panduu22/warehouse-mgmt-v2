"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  KeyRound,
  ShieldAlert,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { formatIST } from "@/lib/dateUtils";

export interface ResetTargetUser {
  _id: string;
  name?: string;
  email: string;
  role: string;
}

interface AdminResetPasswordModalProps {
  user: ResetTargetUser | null;
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AdminResetPasswordModal({
  user,
  open,
  onClose,
  onSuccess,
}: AdminResetPasswordModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Clear temporary password from memory whenever dialog closes or target user changes
  useEffect(() => {
    if (!open) {
      setSubmitting(false);
      setError("");
      setTemporaryPassword(null);
      setExpiresAt(null);
      setCopied(false);
    }
  }, [open, user?._id]);

  if (!user) return null;

  const handleConfirmReset = async () => {
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/users/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user._id }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to reset password.");
      } else {
        setTemporaryPassword(data.temporaryPassword);
        setExpiresAt(data.expiresAt);
        onSuccess?.();
      }
    } catch {
      setError("Network error while resetting password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Could not copy automatically. Please copy the password manually.");
    }
  };

  const handleClose = () => {
    setTemporaryPassword(null);
    setExpiresAt(null);
    setError("");
    setCopied(false);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) handleClose();
      }}
    >
      <DialogContent className="sm:max-w-md p-6 rounded-2xl border border-border bg-card shadow-2xl">
        {!temporaryPassword ? (
          <>
            <DialogHeader className="space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-bold text-foreground">
                    Confirm Password Reset
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    Generate a one-time temporary password for this account.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-4 my-2">
              {/* Selected user details */}
              <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Name
                  </span>
                  <span className="font-bold text-foreground text-right">
                    {user.name || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Email
                  </span>
                  <span className="font-bold text-foreground text-right break-all">
                    {user.email}
                  </span>
                </div>
                <div className="flex justify-between gap-2 items-center">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Role
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-primary/10 text-primary">
                    {user.role}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Resetting this password immediately invalidates the user&apos;s current password and any prior temporary password. The temporary password will expire in <strong>24 hours</strong> and can only be viewed once.
                </p>
              </div>

              {error && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            <DialogFooter className="mt-2 sm:justify-end gap-2 bg-transparent border-0 p-0 m-0">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleConfirmReset}
                disabled={submitting}
                className="bg-primary text-primary-foreground hover:bg-primary/90 font-bold gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    Reset Password
                  </>
                )}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader className="space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-bold text-foreground">
                    Temporary Password Ready
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    Share this privately with {user.name || user.email}.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-4 my-2">
              <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-4 text-center space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground block">
                  One-Time Temporary Password
                </span>
                <div className="font-mono text-2xl font-black tracking-wider text-foreground select-all bg-background rounded-lg py-2.5 px-3 border border-border">
                  {temporaryPassword}
                </div>
                <Button
                  type="button"
                  onClick={handleCopy}
                  variant="outline"
                  className="w-full font-bold gap-2"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      Copied to Clipboard
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Copy Temporary Password
                    </>
                  )}
                </Button>
              </div>

              {expiresAt && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
                  <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>
                    Valid for 24 hours (expires{" "}
                    <strong className="text-foreground">
                      {formatIST(expiresAt, { dateStyle: "medium", timeStyle: "short" })}
                    </strong>
                    )
                  </span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                <strong>Important:</strong> This temporary password is shown only once and will not be visible after closing this dialog. The user will be required to set a new password immediately upon login.
              </div>
            </div>

            <DialogFooter className="mt-2 sm:justify-end bg-transparent border-0 p-0 m-0">
              <Button type="button" onClick={handleClose} className="font-bold">
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
