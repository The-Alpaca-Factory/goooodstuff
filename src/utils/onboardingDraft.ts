import { SIGN_IN_METHODS, type SignInMethod } from './signInMethod';

export type OnboardingEntryStep =
  | 'signup'
  | 'verify'
  | 'password'
  | 'name'
  | 'role'
  | 'account';

export interface OnboardingDraft {
  name: string;
  email: string;
  step?: OnboardingEntryStep;
  authMethod?: SignInMethod;
  // The User who typed it; absent for a visitor
  userId?: string;
  // userId came from a saved session that had not yet given a User
  unconfirmed?: true;
}

const VALID_STEPS = new Set<OnboardingEntryStep>([
  'signup',
  'verify',
  'password',
  'name',
  'role',
  'account',
]);

export function readOnboardingDraft(state: unknown): OnboardingDraft | null {
  if (!state || typeof state !== 'object') return null;
  const raw = state as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name : '';
  const email = typeof raw.email === 'string' ? raw.email : '';
  const step =
    typeof raw.step === 'string' &&
    VALID_STEPS.has(raw.step as OnboardingEntryStep)
      ? (raw.step as OnboardingEntryStep)
      : undefined;
  const authMethod = SIGN_IN_METHODS.find(
    (method) => method === raw.authMethod,
  );

  const userId = typeof raw.userId === 'string' ? raw.userId : undefined;

  if (!name && !email && !step && !authMethod) return null;
  return {
    name,
    email,
    ...(step ? { step } : {}),
    ...(authMethod ? { authMethod } : {}),
    ...(userId ? { userId } : {}),
    ...(userId && raw.unconfirmed === true ? { unconfirmed: true } : {}),
  };
}
