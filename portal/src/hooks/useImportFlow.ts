import { useCallback, useRef, useState } from "react";
import type { Preview } from "@/models";
import { api } from "@/services/endpoints";
import { uploadFile } from "@/services/uploads";
import { newIdempotencyKey } from "@/services/http";
import { toFailure, type Failure } from "./remote";

export type ImportPhase = "idle" | "uploading" | "preview" | "committing" | "committed";

export interface ImportState {
  phase: ImportPhase;
  sourceId?: string;
  fileName?: string;
  preview?: Preview;
  jobId?: string;
  error?: Failure;
}

export interface UseImportFlow {
  state: ImportState;
  /** Upload then preview (two calls). The file stays on the server only until the import is decided. */
  start: (sourceId: string, file: File) => Promise<void>;
  /** Commit. A second call while one is in flight, or after it was accepted, does nothing. */
  confirm: (allowPartial: boolean) => Promise<void>;
  reset: () => void;
}

export function useImportFlow(): UseImportFlow {
  const [state, setState] = useState<ImportState>({ phase: "idle" });
  const committing = useRef(false);
  const idemKey = useRef<string | null>(null);
  const latest = useRef(state);
  latest.current = state;

  const start = useCallback(async (sourceId: string, file: File): Promise<void> => {
    idemKey.current = null;
    setState({ phase: "uploading", sourceId, fileName: file.name });
    try {
      const importId = await uploadFile(api, sourceId, file);
      const preview = await api.previewImport(importId);
      setState({ phase: "preview", sourceId, fileName: file.name, preview });
    } catch (e) {
      setState({ phase: "idle", error: toFailure(e) });
    }
  }, []);

  const confirm = useCallback(async (allowPartial: boolean): Promise<void> => {
    const { preview } = latest.current;
    if (!preview || committing.current) return;
    committing.current = true;
    idemKey.current ??= newIdempotencyKey(); // reused when the same confirmation is retried
    setState((s) => ({ ...s, phase: "committing", error: undefined }));
    try {
      const accepted = await api.commitImport(preview.importId, preview.previewVersion, allowPartial, idemKey.current);
      setState((s) => ({ ...s, phase: "committed", jobId: accepted.jobId }));
    } catch (e) {
      committing.current = false;
      setState((s) => ({ ...s, phase: "preview", error: toFailure(e) }));
    }
  }, []);

  const reset = useCallback(() => {
    committing.current = false;
    idemKey.current = null;
    setState({ phase: "idle" });
  }, []);

  return { state, start, confirm, reset };
}
