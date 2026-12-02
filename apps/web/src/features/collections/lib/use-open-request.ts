"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { useTabsStore } from "@/features/requests/store/tabs-context";
import { api } from "./api";

/** Opens a saved request in a tab (focusing an existing tab if already open). */
export function useOpenSavedRequest() {
  const store = useTabsStore();
  return useCallback(
    async (requestId: string) => {
      if (store.getState().focusSaved(requestId)) return;
      try {
        const r = await api.request(requestId);
        if (store.getState().focusSaved(requestId)) return;
        store.getState().openNewTab({
          name: r.name,
          draft: r.draft,
          savedRequestId: r.id,
          baseVersion: r.version,
          collectionId: r.collectionId,
          authRedacted: r.authRedacted,
          inheritedAuth: r.inheritedAuth,
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not open request");
      }
    },
    [store],
  );
}
