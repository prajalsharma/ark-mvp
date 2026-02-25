"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { LogoutButton } from "@/components/auth/LogoutButton";
import type { Database } from "@/types/database.types";
import styles from "./org.module.css";

const orgSchema = z.object({
  legal_name: z.string().min(1, "Legal name is required").max(255),
  display_name: z.string().min(1, "Display name is required").max(255),
  domain: z
    .string()
    .max(253)
    .regex(
      /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i,
      "Enter a valid domain (e.g. acme.com)"
    )
    .optional()
    .or(z.literal("")),
});

type OrgInput = z.infer<typeof orgSchema>;
type OnboardingRpcResult = Database["public"]["Functions"]["complete_onboarding"]["Returns"];
type OnboardingRpcArgs = Database["public"]["Functions"]["complete_onboarding"]["Args"];
type OnboardingRpcError = { message?: string } | null;

async function runOnboardingRpc(
  supabase: ReturnType<typeof createClient>,
  args: OnboardingRpcArgs
): Promise<{ data: OnboardingRpcResult | null; error: OnboardingRpcError }> {
  const preferred = await supabase.rpc("update_profile_onboarding", args);
  if (!preferred.error) {
    return { data: (preferred.data ?? null) as OnboardingRpcResult | null, error: null };
  }

  if (!preferred.error.message?.includes("does not exist")) {
    return { data: null, error: preferred.error };
  }

  const fallback = await supabase.rpc("complete_onboarding", args);
  if (!fallback.error) {
    return { data: (fallback.data ?? null) as OnboardingRpcResult | null, error: null };
  }

  return { data: null, error: fallback.error };
}

export function OrgOnboardingForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OrgInput>({
    resolver: zodResolver(orgSchema),
  });

  async function onSubmit(values: OrgInput) {
    setServerError(null);
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    const { data: rpcData, error } = await runOnboardingRpc(supabase, {
      p_role: "ORG_ADMIN",
      p_org_legal_name: values.legal_name,
      p_org_display_name: values.display_name,
      p_org_domain: values.domain || null,
    });

    if (error) {
      console.error("Org onboarding error:", error);
      if (error.message?.includes("does not exist")) {
        setServerError("Database setup required. Please run SETUP_DATABASE.sql in Supabase Dashboard.");
      } else if (error.message?.includes("already_set")) {
        setServerError("Your organisation has already been registered.");
      } else if (error.message?.includes("Profile not found")) {
        setServerError("Profile not found. Please sign out and sign in again.");
      } else {
        setServerError(`Could not save: ${error.message || "Unknown error"}`);
      }
      return;
    }

    console.log("Org onboarding completed:", rpcData);

    if (rpcData?.requires_review) {
      router.push("/org/pending-review");
      return;
    }

    router.push("/vault");
  }

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <LogoutButton />
      </div>
      <div className={styles.card}>
        <h1 className={styles.title}>Register your organisation</h1>
        <p className={styles.subtitle}>Provide your organisation details to get started.</p>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="legal_name" className={styles.label}>
              Legal name <span className={styles.required}>*</span>
            </label>
            <input
              id="legal_name"
              type="text"
              autoComplete="organization"
              className={styles.input}
              placeholder="Acme Corporation Ltd."
              {...register("legal_name")}
            />
            {errors.legal_name && <p className={styles.fieldError}>{errors.legal_name.message}</p>}
          </div>

          <div className={styles.field}>
            <label htmlFor="display_name" className={styles.label}>
              Display name <span className={styles.required}>*</span>
            </label>
            <input
              id="display_name"
              type="text"
              className={styles.input}
              placeholder="Acme"
              {...register("display_name")}
            />
            {errors.display_name && <p className={styles.fieldError}>{errors.display_name.message}</p>}
          </div>

          <div className={styles.field}>
            <label htmlFor="domain" className={styles.label}>
              Domain <span className={styles.optional}>(optional)</span>
            </label>
            <input
              id="domain"
              type="text"
              className={styles.input}
              placeholder="acme.com"
              {...register("domain")}
            />
            {errors.domain && <p className={styles.fieldError}>{errors.domain.message}</p>}
            <p className={styles.hint}>Used to verify employee email addresses.</p>
          </div>

          {serverError && (
            <p className={styles.serverError} role="alert">
              {serverError}
            </p>
          )}

          <button type="submit" disabled={isSubmitting} className={styles.submitButton}>
            {isSubmitting ? "Submitting…" : "Continue"}
          </button>
        </form>
      </div>
    </main>
  );
}
