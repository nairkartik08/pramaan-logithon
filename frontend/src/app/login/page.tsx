"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useShipmentContext } from "@/hooks/use-shipment-context";
import { api, ApiError } from "@/lib/api";

type AuthMode = "signin" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const { authUser, authLoading, login } = useShipmentContext();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginRedirecting, setLoginRedirecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const submissionPending = useRef(false);

  useEffect(() => {
    if (!authLoading && authUser) router.replace("/cockpit");
  }, [authLoading, authUser, router]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionPending.current) return;
    if (mode === "signup" && password !== confirmPassword) {
      setErrorMessage("Password and confirmation do not match.");
      setSuccessMessage(null);
      return;
    }

    submissionPending.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoginRedirecting(false);
    try {
      if (mode === "signin") {
        await login(username.trim(), password);
        setSuccessMessage("Sign in successful. Opening Cockpit...");
        setLoginRedirecting(true);
        window.setTimeout(() => router.replace("/cockpit"), 500);
      } else {
        await api.register({
          full_name: fullName.trim(),
          company_name: companyName.trim(),
          email: email.trim(),
          username: username.trim(),
          password,
          confirm_password: confirmPassword,
        });
        setMode("signin");
        setPassword("");
        setConfirmPassword("");
        setSuccessMessage("Account created. Sign in with your new credentials.");
      }
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.detail
          : error instanceof Error && error.message
            ? `Authentication request failed: ${error.message}`
            : "Authentication request failed unexpectedly."
      );
    } finally {
      submissionPending.current = false;
      setIsSubmitting(false);
    }
  }

  function selectMode(nextMode: AuthMode) {
    setMode(nextMode);
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoginRedirecting(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#020408] px-4 py-10 text-slate-100">
      <Card className="w-full max-w-md border-border bg-[#050912]">
        <CardHeader className="space-y-4">
          <Link href="/" className="flex items-center gap-3">
            <span aria-hidden="true" className="h-3 w-3 rounded-xs bg-[#FF6B1A]" />
            <span className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.08em] text-[#F8FAFC]">
              PRAMAAN
            </span>
          </Link>
          <div className="space-y-1.5">
            <Badge variant="blue" className="font-mono">Secure access</Badge>
            <CardTitle className="pt-1 text-xl">
              {mode === "signin" ? "Sign in to PRAMAAN" : "Create your PRAMAAN account"}
            </CardTitle>
            <CardDescription>
              {mode === "signin"
                ? "Use your account to access the export readiness workspace."
                : "Register as an Exporter to access the export readiness workspace."}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div
            role="tablist"
            aria-label="Authentication options"
            className="mb-5 grid grid-cols-2 rounded-lg border border-border bg-[#020408] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              aria-disabled={isSubmitting}
              onClick={() => selectMode("signin")}
              disabled={isSubmitting}
              className={`rounded-md px-3 py-2 text-sm transition-colors ${
                mode === "signin" ? "bg-[#101827] text-slate-100" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              aria-disabled={isSubmitting}
              onClick={() => selectMode("signup")}
              disabled={isSubmitting}
              className={`rounded-md px-3 py-2 text-sm transition-colors ${
                mode === "signup" ? "bg-[#101827] text-slate-100" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sign Up
            </button>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="signup-full-name" className="font-mono text-xs text-slate-400">
                    Full name
                  </label>
                  <input
                    id="signup-full-name"
                    name="full_name"
                    type="text"
                    autoComplete="name"
                    maxLength={120}
                    required
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-[#020408] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="signup-company" className="font-mono text-xs text-slate-400">
                    Company name
                  </label>
                  <input
                    id="signup-company"
                    name="company_name"
                    type="text"
                    autoComplete="organization"
                    maxLength={160}
                    required
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-[#020408] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="signup-email" className="font-mono text-xs text-slate-400">
                    Email address
                  </label>
                  <input
                    id="signup-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-[#020408] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <label htmlFor="login-username" className="font-mono text-xs text-slate-400">
                Username
              </label>
              <input
                id="login-username"
                name="username"
                type="text"
                autoComplete="username"
                minLength={mode === "signup" ? 3 : undefined}
                maxLength={64}
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-[#020408] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="login-password" className="font-mono text-xs text-slate-400">
                Password
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                minLength={mode === "signup" ? 8 : undefined}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-[#020408] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
              />
            </div>
            {mode === "signup" && (
              <div className="space-y-1.5">
                <label htmlFor="signup-confirm-password" className="font-mono text-xs text-slate-400">
                  Confirm password
                </label>
                <input
                  id="signup-confirm-password"
                  name="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-[#020408] px-3 text-sm text-slate-100 focus:border-[#60A5FA] focus:outline-none"
                />
              </div>
            )}
            {errorMessage && (
              <p role="alert" className="rounded-lg border border-red-500/30 bg-[#091020] px-3 py-2 text-sm text-red-200">
                {errorMessage}
              </p>
            )}
            {successMessage && (
              <p role="status" className="rounded-lg border border-teal-500/30 bg-[#091020] px-3 py-2 text-sm text-teal-200">
                {successMessage}
              </p>
            )}
            <Button
              type="submit"
              variant="cobalt"
              size="lg"
              className="w-full"
              disabled={isSubmitting || authLoading || loginRedirecting}
            >
              <LockKeyhole className="h-4 w-4" />
              {isSubmitting
                ? mode === "signin"
                  ? "Signing In..."
                  : "Creating Account..."
                : mode === "signin"
                  ? "Sign In"
                  : "Create Account"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
