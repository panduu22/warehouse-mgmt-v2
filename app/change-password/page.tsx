"use client";

import { useState } from "react";
import { Loader2, Lock, AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { useSession, signOut } from "next-auth/react";
import { validatePasswordStrength } from "@/lib/passwordValidation";

export default function ChangePasswordPage() {
  const { data: session, status, update } = useSession();
  const isTempReset = Boolean((session?.user as any)?.isTemporaryPasswordReset);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const strength = validatePasswordStrength(newPassword);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!isTempReset && !currentPassword) {
      setError("Please enter your current password.");
      return;
    }

    if (!newPassword || !confirmPassword) {
      setError("Please fill out all required fields.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    if (!strength.isValid) {
      setError(strength.error || "Please choose a stronger password.");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isTempReset ? {} : { currentPassword }),
          newPassword,
          confirmPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to update password. Please try again.");
      } else if (data.requireRelogin || isTempReset) {
        // Temporary password flow: end temporary session and require fresh login with new permanent password
        await signOut({ redirect: false });
        window.location.href = "/login?passwordUpdated=1";
      } else {
        // Legacy/normal flow: refresh JWT/session and continue to permitted landing page
        await update();
        const role = (session?.user as any)?.role;
        window.location.href =
          role === "SUPER_ADMIN" || role === "WAREHOUSE_ADMIN"
            ? "/dashboard"
            : "/stock";
      }
    } catch (err) {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (status === "loading") {
    return (
      <div
        className="min-h-screen relative flex items-center justify-center p-4 overflow-hidden bg-black"
        style={{
          backgroundImage: "url('/adithyatech-bg.png')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      >
        <Loader2 className="w-10 h-10 text-white animate-spin" />
      </div>
    );
  }

  return (
    <div
      className="min-h-screen relative flex items-center justify-center p-4 overflow-hidden bg-black"
      style={{
        backgroundImage: "url('/adithyatech-bg.png')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      <div className="relative z-10 w-full max-w-md p-8 rounded-3xl backdrop-blur-xl bg-black/40 border border-white/10 shadow-[0_0_40px_rgba(0,0,0,0.5)]">

        <div className="mb-8 text-center flex flex-col items-center">
          <div className="mb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/adithyatech-logo.png"
              alt="AdithyaTech"
              className="h-12 object-contain"
            />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight mb-1">
            {isTempReset ? "Set Your New Password" : "Action Required"}
          </h1>
          <p className="text-white/60 text-sm">
            {isTempReset
              ? "Your administrator has reset your password. Please create a new password to continue."
              : "Please change your password to continue"}
          </p>
        </div>

        {error && (
          <div className="mb-6 flex items-center gap-2 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-medium">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-5">
          {!isTempReset && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-white/70 px-1 uppercase tracking-wider block">
                Current Password
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-white/40">
                  <Lock className="w-5 h-5" />
                </span>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-white/5 text-white placeholder-white/30 rounded-xl pl-11 pr-4 py-3 border border-white/10 focus:border-white/20 focus:ring-2 focus:ring-white/10 font-bold text-sm outline-none transition-all"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-white/70 px-1 uppercase tracking-wider block">
              New Password
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-white/40">
                <Lock className="w-5 h-5" />
              </span>
              <input
                type={showNewPassword ? "text" : "password"}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-white/5 text-white placeholder-white/30 rounded-xl pl-11 pr-11 py-3 border border-white/10 focus:border-white/20 focus:ring-2 focus:ring-white/10 font-bold text-sm outline-none transition-all"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-white/40 hover:text-white/70 transition-colors"
                aria-label={showNewPassword ? "Hide password" : "Show password"}
              >
                {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-white/70 px-1 uppercase tracking-wider block">
              Confirm New Password
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-white/40">
                <Lock className="w-5 h-5" />
              </span>
              <input
                type={showConfirmPassword ? "text" : "password"}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-white/5 text-white placeholder-white/30 rounded-xl pl-11 pr-11 py-3 border border-white/10 focus:border-white/20 focus:ring-2 focus:ring-white/10 font-bold text-sm outline-none transition-all"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-white/40 hover:text-white/70 transition-colors"
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Password strength checklist */}
          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1.5 text-xs">
            <p className="text-white/60 font-semibold uppercase tracking-wider text-[10px] mb-1">
              Password Requirements
            </p>
            {[
              { ok: strength.checks.minLength, label: "At least 8 characters" },
              { ok: strength.checks.hasUppercase, label: "At least 1 uppercase letter (A-Z)" },
              { ok: strength.checks.hasLowercase, label: "At least 1 lowercase letter (a-z)" },
              { ok: strength.checks.hasNumber, label: "At least 1 number (0-9)" },
            ].map((rule) => (
              <div
                key={rule.label}
                className={`flex items-center gap-2 ${
                  rule.ok ? "text-emerald-400" : "text-white/45"
                }`}
              >
                <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${rule.ok ? "text-emerald-400" : "text-white/25"}`} />
                <span>{rule.label}</span>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full relative mt-2 flex items-center justify-center gap-3 bg-white text-black py-3.5 px-4 rounded-xl font-bold transition-all hover:bg-white/90 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-70 disabled:hover:scale-100 shadow-lg cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-5 h-5 animate-spin text-black" />
            ) : (
              isTempReset ? "Save New Password" : "Update Password"
            )}
          </button>
        </form>

      </div>

      <div className="absolute bottom-6 text-center text-white/30 text-xs font-medium uppercase tracking-[0.2em]">
        &copy; 2026 ADITHYA TECH
      </div>
    </div>
  );
}
