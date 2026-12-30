"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { clearHelperFileSession } from "@/components/helper/file-session";
import { setSigningOut } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { noteSessionEnd } from "@/lib/session-end";
import { clearUnsent } from "@/lib/unsent-text";

/** "Çıkış yap" (user menu and the phone's menu): one path, so both end on the same page with the same notice. */
export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  const qc = useQueryClient();
  return async () => {
    // KVKK (HB-23 review, condition 10): the helper's file hand-over and stages go before the session does
    await clearHelperFileSession().catch(() => undefined);
    // clearing the cache makes the mounted shell ask again: those 401s are not an expired session
    setSigningOut(true);
    try {
      await api.auth.logout();
    } catch (e) {
      setSigningOut(false); // offline: still signed in
      throw e;
    }
    clearUnsent(); // #303: nothing this person typed stays for the next one
    noteSessionEnd(null);
    qc.clear();
    router.push("/login?reason=signed_out"); // "Çıkış yaptınız." (sign-in.md §6.2)
    router.refresh();
  };
}
