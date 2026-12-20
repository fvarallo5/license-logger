import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { attentionCounts, attentionItems, friendly } from "./api";
import { ATTENTION_REFRESH_MS, attentionTotal, signOffCount, sortAttention, type AttentionCount, type AttentionItem } from "./attention";
import { supabase } from "./supabase";

type AttentionState = {
  items: AttentionItem[];
  counts: AttentionCount[];
  total: number;
  signOffs: number;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const AttentionContext = createContext<AttentionState | null>(null);

export function AttentionProvider({ schoolId, children }: { schoolId: string; children: ReactNode }) {
  const [items, setItems] = useState<AttentionItem[]>([]);
  const [counts, setCounts] = useState<AttentionCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [nextCounts, nextItems] = await Promise.all([attentionCounts(supabase, schoolId), attentionItems(supabase, schoolId)]);
      setCounts(nextCounts);
      setItems(sortAttention(nextItems));
      setError(null);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), ATTENTION_REFRESH_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const value: AttentionState = {
    items,
    counts,
    total: attentionTotal(counts),
    signOffs: signOffCount(counts),
    loading,
    error,
    refresh,
  };
  return <AttentionContext.Provider value={value}>{children}</AttentionContext.Provider>;
}

export function useAttention(): AttentionState {
  const value = useContext(AttentionContext);
  if (!value) throw new Error("useAttention outside AttentionProvider");
  return value;
}
