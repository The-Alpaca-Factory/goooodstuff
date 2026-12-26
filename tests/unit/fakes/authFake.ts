import { createElement, type ReactNode } from 'react';
import {
  AccountContext,
  AuthSessionContext,
  type AccountValue,
  type AuthSessionValue,
} from '../../../src/store/auth';

export type AuthFakeValue = AuthSessionValue & AccountValue;

export function AuthFake({
  value,
  children,
}: {
  value: AuthFakeValue;
  children: ReactNode;
}) {
  // Added in place: tests change this object between renders
  value.getUserId ??= () => value.user?.id ?? null;
  return createElement(
    AuthSessionContext.Provider,
    { value },
    createElement(AccountContext.Provider, { value }, children),
  );
}
