import { FeatureRunner } from "./types.js";
import { PinExtractRunner } from "./runner-pin-extract.js";
import { DropdownRunner } from "./runner-dropdown.js";
import { ButtonsRunner } from "./runner-buttons.js";
import { SearchRunner } from "./runner-search.js";
import { ManualSelectRunner } from "./runner-manual-select.js";
import { StateLinksRunner } from "./runner-state-links.js";

export const RUNNERS: FeatureRunner[] = [
  PinExtractRunner,
  DropdownRunner,
  ButtonsRunner,
  SearchRunner,
  ManualSelectRunner,
  StateLinksRunner
];

export function getRunner(featureId: string) {
  const r = RUNNERS.find((x) => x.id === featureId);
  if (!r) throw new Error(`Unknown featureId: ${featureId}`);
  return r;
}
