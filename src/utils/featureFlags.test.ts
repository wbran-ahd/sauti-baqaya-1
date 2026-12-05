import test from "node:test";
import assert from "node:assert/strict";
import {
  FEATURE_FLAG_DEFINITIONS,
  isFeatureEnabled,
} from "./featureFlags";

test("feature flags have safe defaults and known definitions", () => {
  const voice = FEATURE_FLAG_DEFINITIONS.find((f) => f.name === "voiceConfirmationCard");
  assert.ok(voice);
  assert.equal(voice!.defaultEnabled, true);
  assert.equal(isFeatureEnabled("voiceConfirmationCard"), true);
  assert.equal(isFeatureEnabled("sessionReplay"), false);
});

test("isFeatureEnabled honors explicit overrides", () => {
  assert.equal(
    isFeatureEnabled("sessionReplay", { sessionReplay: true }),
    true
  );
  assert.equal(
    isFeatureEnabled("voiceConfirmationCard", { voiceConfirmationCard: false }),
    false
  );
});
