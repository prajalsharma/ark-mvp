"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { LogoutButton } from "@/components/auth/LogoutButton";
import type { Database } from "@/types/database.types";
import styles from "./role.module.css";

type Role = "INDIVIDUAL" | "ORG_ADMIN";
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

export function RoleSelectionForm() {
  const router = useRouter();
  const [selected, setSelected] = useState<Role | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleContinue() {
    if (!selected) return;
    setIsSubmitting(true);
    setError(null);

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    // ORG_ADMIN requires org metadata, collected on the next screen.
    if (selected === "ORG_ADMIN") {
      router.push("/onboarding/org");
      return;
    }

    // INDIVIDUAL onboarding uses the transactional function only.
    const { data: rpcData, error: rpcError } = await runOnboardingRpc(supabase, {
      p_role: selected,
      p_org_legal_name: null,
      p_org_display_name: null,
      p_org_domain: null,
    });

    if (rpcError) {
      console.error("Onboarding RPC error:", rpcError);
      if (rpcError.message?.includes("does not exist")) {
        setError("Database setup required. Please run SETUP_DATABASE.sql in Supabase Dashboard.");
      } else if (rpcError.message?.includes("Profile not found")) {
        setError("Profile not found. Please sign out and sign in again.");
      } else {
        setError(`Could not save: ${rpcError.message || "Unknown error"}`);
      }
      setIsSubmitting(false);
      return;
    }

    console.log("Onboarding completed:", rpcData);
    router.push("/vault");
  }

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <LogoutButton />
      </div>
      <div className={styles.card}>
        <h1 className={styles.title}>How will you use Arkova?</h1>
        <p className={styles.subtitle}>Choose the account type that best describes you.</p>

        <div className={styles.options}>
          <button
            type="button"
            className={`${styles.option} ${selected === "INDIVIDUAL" ? styles.selected : ""}`}
            onClick={() => setSelected("INDIVIDUAL")}
          >
            <span className={styles.optionTitle}>Individual</span>
            <span className={styles.optionDesc}>Anchor and verify your own documents</span>
          </button>

          <button
            type="button"
            className={`${styles.option} ${selected === "ORG_ADMIN" ? styles.selected : ""}`}
            onClick={() => setSelected("ORG_ADMIN")}
          >
            <span className={styles.optionTitle}>Organisation</span>
            <span className={styles.optionDesc}>Manage credentials across a team or company</span>
          </button>
        </div>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!selected || isSubmitting}
          onClick={handleContinue}
          className={styles.continueButton}
        >
          {isSubmitting ? "Saving…" : "Continue"}
        </button>
      </div>
    </main>
  );
}
