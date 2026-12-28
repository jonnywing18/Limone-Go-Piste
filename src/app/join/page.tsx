"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { isValidInviteCodeFormat } from "@/lib/groups/rules";

export default function JoinEntryPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const validFormat = isValidInviteCodeFormat(code.trim());

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pb-10 pt-8">
      <Link href="/" className="text-sm text-snow-muted">
        ← Back
      </Link>
      <div>
        <h1 className="text-2xl font-bold">Join a ski group</h1>
        <p className="mt-1 text-sm text-snow-muted">Enter the six-character code your friend shared with you.</p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (validFormat) router.push(`/join/${code.trim().toUpperCase()}`);
        }}
        className="flex flex-col gap-4"
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
          placeholder="e.g. AB12CD"
          className="h-14 w-full rounded-lg border border-border-strong bg-surface-raised px-4 text-center text-2xl font-bold tracking-[0.3em] placeholder:text-snow-faint focus:border-accent focus:outline-none"
          maxLength={6}
          autoComplete="off"
          autoCapitalize="characters"
        />
        {code.length === 6 && !validFormat && (
          <p className="text-center text-xs text-danger">
            That doesn&apos;t look like a valid code — check for a mixed-up 0/O or 1/I.
          </p>
        )}
        <Button type="submit" size="lg" className="w-full justify-center" disabled={!validFormat}>
          Continue
        </Button>
      </form>
    </main>
  );
}
