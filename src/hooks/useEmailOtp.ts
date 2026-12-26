import { useState } from 'react';
import { validateEmailAddress } from '../utils/emailContactValidation';
import type { AuthFormState } from './useAuthFormState';

const OTP_LENGTH = 6;

interface Result {
  error: string | null;
  ownerChanged?: true;
}

interface EmailOtpOptions {
  form: AuthFormState;
  exampleEmail: string;
  sendOtp: (email: string) => Promise<Result>;
  verifyOtp: (email: string, code: string) => Promise<Result>;
  trimCode: boolean;
  shortCodeMessage: string;
  sendInfo?: (email: string) => string;
  resendInfo: (email: string) => string;
  clearInfoOnResend: boolean;
  // Another User is signed in now: the screen drops the typed text it holds
  onOwnerChanged?: () => void;
}

export function useEmailOtp(options: EmailOtpOptions) {
  const { form } = options;
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);

  const dropTyped = () => {
    restart();
    form.setStatusMessage(null);
    options.onOwnerChanged?.();
    return false;
  };

  const send = async (email: string, onValid?: () => void) => {
    const validationError = validateEmailAddress(email, options.exampleEmail);
    if (validationError) {
      form.setError(validationError);
      return false;
    }
    form.setError(null);
    form.setStatusMessage(null);
    onValid?.();
    form.setSubmitting(true);
    const { error, ownerChanged } = await options.sendOtp(email);
    form.setSubmitting(false);
    if (ownerChanged) return dropTyped();
    if (error) {
      form.setError(error);
      return false;
    }
    setCode('');
    setSent(true);
    if (options.sendInfo) form.setStatusMessage(options.sendInfo(email));
    return true;
  };

  const verify = async (email: string) => {
    const cleaned = options.trimCode ? code.trim().replace(/\s+/g, '') : code;
    if (cleaned.length < OTP_LENGTH) {
      form.setError(options.shortCodeMessage);
      return false;
    }
    form.setError(null);
    form.setSubmitting(true);
    const { error, ownerChanged } = await options.verifyOtp(email, cleaned);
    form.setSubmitting(false);
    if (ownerChanged) return dropTyped();
    if (error) {
      form.setError(error);
      return false;
    }
    return true;
  };

  const resend = async (email: string) => {
    form.setError(null);
    if (options.clearInfoOnResend) form.setStatusMessage(null);
    form.setSubmitting(true);
    const { error, ownerChanged } = await options.sendOtp(email);
    form.setSubmitting(false);
    if (ownerChanged) return dropTyped();
    if (error) {
      form.setError(error);
      return false;
    }
    form.setStatusMessage(options.resendInfo(email));
    return true;
  };

  const changeCode = (value: string) => {
    setCode(value);
    form.clearErrorOnEdit();
  };

  const restart = () => {
    setSent(false);
    setCode('');
    form.setError(null);
  };

  return { code, setCode, changeCode, sent, send, verify, resend, restart };
}
