"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";

export function InviteCard({ inviteCode }: { inviteCode: string }) {
  const { logEvent } = useSession();
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}/join/${inviteCode}` : `/join/${inviteCode}`;

  useEffect(() => {
    QRCode.toDataURL(inviteUrl, { margin: 1, width: 220, color: { dark: "#0b0f14", light: "#f5f7fa" } })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [inviteUrl]);

  async function handleShare() {
    logEvent("invite_shared", { method: typeof navigator !== "undefined" && "share" in navigator ? "web-share" : "copy" });
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: "Join my GoPiste group", text: `Join my ski group with code ${inviteCode}`, url: inviteUrl });
        return;
      } catch {
        // User cancelled the share sheet — fall through to clipboard copy.
      }
    }
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col items-center gap-4 rounded-lg border border-border-strong bg-surface-raised p-5 text-center">
      <p className="text-xs uppercase tracking-wide text-snow-muted">Invite friends</p>
      <p className="text-4xl font-black tracking-[0.2em]">{inviteCode}</p>
      {qrDataUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qrDataUrl} alt={`QR code for invite ${inviteCode}`} width={160} height={160} className="rounded-lg" />
      )}
      <Button onClick={handleShare} className="w-full justify-center">
        {copied ? "Link copied!" : "Share invite"}
      </Button>
    </div>
  );
}
