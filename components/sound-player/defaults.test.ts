import { expect, it } from "vitest";
import { SOUND_DEFAULTS } from "./index.ts";

it("keeps shared sound defaults unchanged after attempted writes", () => {
  const { maxVoices, tierDb } = SOUND_DEFAULTS;
  const { quiet } = tierDb;
  Reflect.set(SOUND_DEFAULTS, "maxVoices", maxVoices + 1);
  Reflect.set(tierDb, "quiet", quiet + 1);
  expect(SOUND_DEFAULTS.maxVoices).toBe(maxVoices);
  expect(SOUND_DEFAULTS.tierDb.quiet).toBe(quiet);
});
