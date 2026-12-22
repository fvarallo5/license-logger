import { useCallback, useEffect, useState } from "react";
import { commitLessonMark, friendly, reassignLesson, type LessonMarkPayload } from "../../lib/api";
import { enqueueMutation, flushMutationQueue, isNetworkError, isOnline, pendingCount, subscribeOffline } from "../../lib/offline";
import { supabase } from "../../lib/supabase";
import type { Lesson } from "../../lib/types";

type Mark = "taught" | "no_show" | "cancelled";

/** Online save, or one queue item that carries the mark and any skills together. */
export async function submitLessonMark(lesson: Lesson, status: Mark, skillIds: string[], zone: string): Promise<"queued" | "saved"> {
  const payload: LessonMarkPayload = {
    lessonId: lesson.id,
    status,
    skillIds: status === "taught" ? skillIds : [],
    driveId: lesson.drive_id ?? null,
    newDriveId: crypto.randomUUID(),
    studentId: lesson.student_id,
    startedAt: lesson.start_at,
    endedAt: lesson.end_at,
    zone,
  };
  const run = () => commitLessonMark(supabase, payload);
  const queued: Record<string, unknown> = { ...payload };
  if (!isOnline()) {
    await enqueueMutation({ type: "mark_lesson", payload: queued });
    return "queued";
  }
  try {
    await run();
    return "saved";
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    await enqueueMutation({ type: "mark_lesson", payload: queued });
    return "queued";
  }
}

export function useLessonActions(reload: () => void, setLessons: (update: (rows: Lesson[] | null) => Lesson[] | null) => void) {
  const [queueN, setQueueN] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const flush = useCallback(async () => {
    await flushMutationQueue({
      mark_lesson: async (payload) => {
        await commitLessonMark(supabase, payload as unknown as LessonMarkPayload);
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

  async function mark(lesson: Lesson, status: Mark, skillIds: string[] = [], zone = "UTC"): Promise<boolean> {
    setBusyId(lesson.id);
    setErr(null);
    const apply = () => setLessons((prev) => prev?.map((row) => (row.id === lesson.id ? { ...row, status } : row)) ?? null);
    try {
      const result = await submitLessonMark(lesson, status, skillIds, zone);
      if (result === "queued") {
        apply();
        setQueueN(await pendingCount());
      } else {
        reload();
      }
      return true;
    } catch (error) {
      setErr(friendly(error));
      return false;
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
