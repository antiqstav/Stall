"use client";
import { useLayoutEffect, useRef } from "react";

/** A ref that always holds the latest value, updated after render (for stable callbacks). */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}
