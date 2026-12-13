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
  return createElement(
    AuthSessionContext.Provider,
    { value },
    createElement(AccountContext.Provider, { value }, children),
  );
}
