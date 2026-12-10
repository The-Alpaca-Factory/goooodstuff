export interface PasswordRuleStatus {
  minLength: boolean;
  hasUpperAndLower: boolean;
  hasNumber: boolean;
  isValid: boolean;
}

export function evaluatePasswordRules(password: string): PasswordRuleStatus {
  const minLength = password.length >= 8;
  const hasUpperAndLower = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);

  return {
    minLength,
    hasUpperAndLower,
    hasNumber,
    isValid: minLength && hasUpperAndLower && hasNumber,
  };
}

export function passwordsMatch(
  password: string,
  confirmPassword: string,
): boolean {
  return password.length > 0 && password === confirmPassword;
}
