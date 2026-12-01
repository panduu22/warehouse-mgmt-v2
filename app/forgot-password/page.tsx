"use client";

import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";

export default function ForgotPasswordPage() {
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
        <div className="mb-6 text-center flex flex-col items-center">
          <div className="mb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/adithyatech-logo.png"
              alt="AdithyaTech"
              className="h-12 object-contain"
            />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-4">
            <ShieldAlert className="w-6 h-6 text-amber-400" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight mb-2">
            Password Recovery
          </h1>
        </div>

        <div className="p-5 rounded-2xl bg-white/5 border border-white/10 text-center space-y-3 mb-6">
          <p className="text-white/90 text-sm leading-relaxed font-medium">
            Please contact your SUPER_ADMIN to reset your password. You will receive a temporary password to access your account.
          </p>
        </div>

        <Link
          href="/login"
          className="w-full flex items-center justify-center gap-2 bg-white text-black py-3.5 px-4 rounded-xl font-bold transition-all hover:bg-white/90 hover:scale-[1.02] active:scale-[0.98] shadow-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          Return to Login
        </Link>
      </div>

      <div className="absolute bottom-6 text-center text-white/30 text-xs font-medium uppercase tracking-[0.2em]">
        &copy; 2026 ADITHYA TECH
      </div>
    </div>
  );
}
