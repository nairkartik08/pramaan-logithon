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
  const { authUser, authLoading, login, setUserRole } = useShipmentContext();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [accountRole, setAccountRole] = useState<"Exporter" | "Compliance Reviewer" | "Policy Admin" | "CHA">("Exporter");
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
    if (!authLoading && authUser) {
      if (authUser.role === "Policy Admin") {
        setUserRole("Policy Admin");
        router.replace("/admin-policy");
      } else {
        router.replace("/cockpit");
      }
    }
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
        const isAdmin = accountRole === "Policy Admin";
        if (isAdmin) setUserRole("Policy Admin");
        window.setTimeout(() => router.replace(isAdmin ? "/admin-policy" : "/cockpit"), 500);
      } else {
        await api.register({
          full_name: fullName.trim(),
          company_name: companyName.trim(),
          email: email.trim(),
          username: username.trim(),
          password,
          confirm_password: confirmPassword,
          role: accountRole,
        } as Parameters<typeof api.register>[0]);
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
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-10 text-slate-800">
      <Card className="w-full max-w-md border-border bg-white">
        <CardHeader className="space-y-4">
          <Link href="/" className="flex items-center gap-3">
            <span aria-hidden="true" className="h-3 w-3 rounded-xs bg-[#FF6B1A]" />
            <span className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.08em] text-[#111827]">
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
            className="mb-5 grid grid-cols-2 rounded-lg border border-border bg-white p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              aria-disabled={isSubmitting}
              onClick={() => selectMode("signin")}
              disabled={isSubmitting}
              className={`rounded-md px-3 py-2 text-sm transition-colors ${
                mode === "signin" ? "bg-blue-50 text-slate-800" : "text-slate-600 hover:text-slate-700"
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
                mode === "signup" ? "bg-blue-50 text-slate-800" : "text-slate-600 hover:text-slate-700"
              }`}
            >
              Sign Up
            </button>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="signup-full-name" className="font-mono text-xs text-slate-600">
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
                    className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-slate-800 focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="signup-company" className="font-mono text-xs text-slate-600">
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
                    className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-slate-800 focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="signup-email" className="font-mono text-xs text-slate-600">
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
                    className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-slate-800 focus:border-[#60A5FA] focus:outline-none"
                  />
                </div>
              </>
            )}
            {mode === "signup" && (
              <div className="space-y-1.5">
                <label htmlFor="signup-role" className="font-mono text-xs text-slate-600">
                  Account Role
                </label>
                <select
                  id="signup-role"
                  value={accountRole}
                  onChange={(e) => setAccountRole(e.target.value as "Exporter" | "Compliance Reviewer" | "Policy Admin" | "CHA")}
                  className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-slate-800 focus:border-[#60A5FA] focus:outline-none"
                >
                  <option value="Exporter">Exporter</option>
                  <option value="Compliance Reviewer">Compliance Reviewer</option>
                  <option value="CHA">CHA</option>
                  <option value="Policy Admin">Policy Admin</option>
                </select>
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="login-username" className="font-mono text-xs text-slate-600">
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
                className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-slate-800 focus:border-[#60A5FA] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="login-password" className="font-mono text-xs text-slate-600">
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
                className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-slate-800 focus:border-[#60A5FA] focus:outline-none"
              />
            </div>
            {mode === "signup" && (
              <div className="space-y-1.5">
                <label htmlFor="signup-confirm-password" className="font-mono text-xs text-slate-600">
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
                  className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-slate-800 focus:border-[#60A5FA] focus:outline-none"
                />
              </div>
            )}
            {errorMessage && (
              <p role="alert" className="rounded-lg border border-red-500/30 bg-slate-50 px-3 py-2 text-sm text-red-900">
                {errorMessage}
              </p>
            )}
            {successMessage && (
              <p role="status" className="rounded-lg border border-teal-500/30 bg-slate-50 px-3 py-2 text-sm text-teal-900">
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

          <div className="pt-3 border-t border-border space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-600">
              Quick Demo Sign-In
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { label: "Exporter", user: "demo_exporter", role: "Exporter" },
                  { label: "Compliance Reviewer", user: "demo_reviewer", role: "Compliance Reviewer" },
                  { label: "CHA", user: "demo_cha", role: "CHA" },
                  { label: "Policy Admin", user: "demo_admin", role: "Policy Admin" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.role}
                  type="button"
                  disabled={isSubmitting}
                  onClick={async () => {
                    setIsSubmitting(true);
                    setErrorMessage(null);
                    const pwd = "DemoPassword@123";
                    try {
                      try {
                        await api.register({
                          full_name: `Demo ${preset.label}`,
                          company_name: "PRAMAAN Demo",
                          email: `${preset.user}@pramaan.demo`,
                          username: preset.user,
                          password: pwd,
                          confirm_password: pwd,
                          role: preset.role,
                        } as Parameters<typeof api.register>[0]);
                      } catch {
                        // Already registered
                      }
                      await login(preset.user, pwd);
                      if (preset.role === "Policy Admin") setUserRole("Policy Admin");
                      router.replace(preset.role === "Policy Admin" ? "/admin-policy" : "/cockpit");
                    } catch (err) {
                      setErrorMessage(err instanceof Error ? err.message : "Quick sign-in failed.");
                    } finally {
                      setIsSubmitting(false);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded border border-border bg-white text-xs text-slate-700 hover:border-[#60A5FA] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}



