export type WizardPhaseId =
  | 'host_profile'
  | 'workshop_info'
  | 'pricing_publish';

export type WizardStepId =
  | 'categories'
  | 'host_info'
  | 'online_profiles'
  | 'about'
  | 'meeting_point'
  | 'photos'
  | 'duration'
  | 'itinerary'
  | 'included'
  | 'dates'
  | 'pricing'
  | 'discounts'
  | 'payment'
  | 'preview'
  | 'published';

export interface WizardPhaseMeta {
  id: WizardPhaseId;
  segment: '01' | '02' | '03';
  label: string;
  labelKey:
    | 'wizard.phases.host_profile'
    | 'wizard.phases.workshop_info'
    | 'wizard.phases.pricing_publish';
  steps: readonly WizardStepId[];
}

export interface WizardStepMeta {
  id: WizardStepId;
  number: number;
  phaseId: WizardPhaseId;
  isTerminal?: boolean;
}

export const WIZARD_PHASES: readonly WizardPhaseMeta[] = [
  {
    id: 'host_profile',
    segment: '01',
    label: 'Host profile',
    labelKey: 'wizard.phases.host_profile',
    steps: ['categories', 'host_info', 'online_profiles'],
  },
  {
    id: 'workshop_info',
    segment: '02',
    label: 'Workshop info',
    labelKey: 'wizard.phases.workshop_info',
    steps: [
      'about',
      'meeting_point',
      'photos',
      'duration',
      'itinerary',
      'included',
      'dates',
    ],
  },
  {
    id: 'pricing_publish',
    segment: '03',
    label: 'Pricing & publish',
    labelKey: 'wizard.phases.pricing_publish',
    steps: ['pricing', 'discounts', 'payment', 'preview', 'published'],
  },
] as const;

export const WIZARD_STEPS: readonly WizardStepMeta[] = [
  { id: 'categories', number: 1, phaseId: 'host_profile' },
  { id: 'host_info', number: 2, phaseId: 'host_profile' },
  { id: 'online_profiles', number: 3, phaseId: 'host_profile' },
  { id: 'about', number: 4, phaseId: 'workshop_info' },
  { id: 'meeting_point', number: 5, phaseId: 'workshop_info' },
  { id: 'photos', number: 6, phaseId: 'workshop_info' },
  { id: 'duration', number: 7, phaseId: 'workshop_info' },
  { id: 'itinerary', number: 8, phaseId: 'workshop_info' },
  { id: 'included', number: 9, phaseId: 'workshop_info' },
  { id: 'dates', number: 10, phaseId: 'workshop_info' },
  { id: 'pricing', number: 11, phaseId: 'pricing_publish' },
  { id: 'discounts', number: 12, phaseId: 'pricing_publish' },
  { id: 'payment', number: 13, phaseId: 'pricing_publish' },
  { id: 'preview', number: 14, phaseId: 'pricing_publish' },
  { id: 'published', number: 15, phaseId: 'pricing_publish', isTerminal: true },
] as const;

const STEP_META_BY_ID: Record<WizardStepId, WizardStepMeta> =
  Object.fromEntries(WIZARD_STEPS.map((step) => [step.id, step])) as Record<
    WizardStepId,
    WizardStepMeta
  >;

const PHASE_META_BY_ID: Record<WizardPhaseId, WizardPhaseMeta> =
  Object.fromEntries(WIZARD_PHASES.map((phase) => [phase.id, phase])) as Record<
    WizardPhaseId,
    WizardPhaseMeta
  >;

const PHASE_ORDER: readonly WizardPhaseId[] = [
  'host_profile',
  'workshop_info',
  'pricing_publish',
];

const LEGACY_STEP_MAP: Record<string, WizardStepId> = {
  '1': 'about',
  '2': 'dates',
  '3': 'pricing',
};

export function isWizardStepId(value: unknown): value is WizardStepId {
  return typeof value === 'string' && value in STEP_META_BY_ID;
}

export function getStepMeta(stepId: WizardStepId): WizardStepMeta {
  return STEP_META_BY_ID[stepId];
}

export function getPhaseMeta(phaseId: WizardPhaseId): WizardPhaseMeta {
  return PHASE_META_BY_ID[phaseId];
}

export function getPhaseForStep(stepId: WizardStepId): WizardPhaseMeta {
  return PHASE_META_BY_ID[STEP_META_BY_ID[stepId].phaseId];
}

export function getFlowSteps(includeHostProfile: boolean): WizardStepId[] {
  if (includeHostProfile) {
    return WIZARD_STEPS.map((s) => s.id);
  }
  return WIZARD_STEPS.filter((s) => s.phaseId !== 'host_profile').map(
    (s) => s.id,
  );
}

export function getPhaseProgress(
  stepId: WizardStepId,
  includeHostProfile: boolean,
): Record<WizardPhaseId, number> {
  const activeMeta = STEP_META_BY_ID[stepId];
  const activePhaseIndex = PHASE_ORDER.indexOf(activeMeta.phaseId);
  const progress: Record<WizardPhaseId, number> = {
    host_profile: 0,
    workshop_info: 0,
    pricing_publish: 0,
  };

  for (let i = 0; i < PHASE_ORDER.length; i++) {
    const phaseId = PHASE_ORDER[i];
    if (i < activePhaseIndex) {
      progress[phaseId] = 1;
      continue;
    }
    if (i > activePhaseIndex) {
      progress[phaseId] = 0;
      continue;
    }
    // Active phase: fill proportionally across non-terminal steps so Preview fills segment 03
    const phase = PHASE_META_BY_ID[phaseId];
    const countedSteps = phase.steps.filter(
      (id) => !STEP_META_BY_ID[id].isTerminal,
    );
    const idx = countedSteps.indexOf(stepId);
    if (idx === -1) {
      progress[phaseId] = 1;
    } else {
      progress[phaseId] = (idx + 1) / countedSteps.length;
    }
  }

  // Returning hosts already have a Host profile, so segment 01 starts complete
  if (!includeHostProfile && progress.host_profile === 0) {
    progress.host_profile = 1;
  }

  return progress;
}

export function resolveInitialWizardStep(
  param: string | number | null | undefined,
  includeHostProfile: boolean,
): WizardStepId {
  const flow = getFlowSteps(includeHostProfile);
  const defaultStep = flow[0];

  if (param === null || param === undefined || param === '') {
    return defaultStep;
  }

  const raw = String(param).trim();
  const mapped = LEGACY_STEP_MAP[raw];
  if (mapped && flow.includes(mapped)) {
    return mapped;
  }

  if (isWizardStepId(raw) && flow.includes(raw)) {
    return raw;
  }

  return defaultStep;
}

export function getNextStepId(
  current: WizardStepId,
  includeHostProfile: boolean,
): WizardStepId | null {
  const flow = getFlowSteps(includeHostProfile);
  const idx = flow.indexOf(current);
  if (idx === -1 || idx + 1 >= flow.length) return null;
  return flow[idx + 1];
}

export function getPrevStepId(
  current: WizardStepId,
  includeHostProfile: boolean,
): WizardStepId | null {
  const flow = getFlowSteps(includeHostProfile);
  const idx = flow.indexOf(current);
  if (idx <= 0) return null;
  return flow[idx - 1];
}
