"use client";

import { useLayoutEffect, useRef } from "react";

// A later choice owns the field, even if the URL changes back to the same value.
// Invalidating a result is local to the editor and does not cancel server work.
export function useSelectionTask(selection?: unknown) {
  const current = useRef<symbol | null>(null);

  useLayoutEffect(() => () => {
    current.current = null;
  }, [selection]);

  function begin() {
    const token = Symbol();
    current.current = token;
    return () => current.current === token;
  }

  function invalidate() {
    current.current = null;
  }

  return { begin, invalidate };
}
