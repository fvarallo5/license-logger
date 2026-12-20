import { useCallback, useEffect, useState } from "react";
import { friendly, markLesson, reassignLesson } from "../../lib/api";
import { enqueueMutation, flushMutationQueue, isNetworkError, isOnline, pendingCount, subscribeOffline } from "../../lib/offline";
import { supabase } from "../../lib/supabase";
import type { Lesson } from "../../lib/types";

type Mark = "taught" | "no_show" | "cancelled";

export function useLessonActions(reload: () => void, setLessons: (update: (rows: Lesson[] | null) => Lesson[] | null) => void) {
  const [queueN, setQueueN] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const flush = useCallback(async () => {
    await flushMutationQueue({
      mark_lesson: async (payload) => {
        await markLesson(supabase, String(payload.lessonId), payload.status as Mark);
      },
      reassign_lesson: async (payload) => {
        await reassignLesson(supabase, String(payload.lessonId), String(payload.instructorId), (payload.carId as string | null) ?? null);
      },
    });
    setQueueN(await pendingCount());
  }, []);

  useEffect(() => {
    void pendingCount().then(setQueueN);
    return subscribeOffline((detail) => setQueueN(detail.pending));
  }, []);

  useEffect(() => {
    const onOnline = () => {
      void flush().then(reload);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flush, reload]);

  async function mark(lessonId: string, status: Mark) {
    setBusyId(lessonId);
    setErr(null);
    const apply = () => setLessons((prev) => prev?.map((row) => (row.id === lessonId ? { ...row, status } : row)) ?? null);
    try {
      if (!isOnline()) {
        await enqueueMutation({ type: "mark_lesson", payload: { lessonId, status } });
        apply();
        setQueueN(await pendingCount());
        return;
      }
      await markLesson(supabase, lessonId, status);
      reload();
    } catch (error) {
      if (isNetworkError(error)) {
        await enqueueMutation({ type: "mark_lesson", payload: { lessonId, status } });
        apply();
        setQueueN(await pendingCount());
      } else {
        setErr(friendly(error));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function reassign(lessonId: string, instructorId: string, carId: string | null) {
    setBusyId(lessonId);
    setErr(null);
    const apply = () =>
      setLessons(
        (prev) => prev?.map((row) => (row.id === lessonId ? { ...row, instructor_id: instructorId, car_id: carId } : row)) ?? null,
      );
    try {
      if (!isOnline()) {
        await enqueueMutation({ type: "reassign_lesson", payload: { lessonId, instructorId, carId } });
        apply();
        setQueueN(await pendingCount());
        return;
      }
      await reassignLesson(supabase, lessonId, instructorId, carId);
      reload();
    } catch (error) {
      if (isNetworkError(error)) {
        await enqueueMutation({ type: "reassign_lesson", payload: { lessonId, instructorId, carId } });
        apply();
        setQueueN(await pendingCount());
      } else {
        setErr(friendly(error));
      }
    } finally {
      setBusyId(null);
    }
  }

  return { queueN, err, setErr, busyId, mark, reassign, flush };
}
