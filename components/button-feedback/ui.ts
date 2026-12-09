import { useEffect, type RefObject } from "react";
import { bindPressFeedback, type FeedbackOptions } from "./index.ts";

export const usePressFeedback = (
  ref: RefObject<Element | null>,
  opts: FeedbackOptions = {},
): void => {
  const { player, cue, flashMs, speed } = opts;
  useEffect(
    () =>
      ref.current
        ? bindPressFeedback(ref.current, { player, cue, flashMs, speed })
        : undefined,
    [ref, player, cue, flashMs, speed],
  );
};
