import { recordScenarioRuns } from '../scenarioRan.ts';

recordScenarioRuns(process.env.KIT_SCENARIO_LOG as string, /\bSC-\d{3}\b/);
