import { useTranslation } from 'react-i18next';
import { registerMessages } from './i18n';
import booking from '../../shared/i18n/locales/en/booking';

registerMessages(
  'booking',
  booking,
  () => import('../../shared/i18n/locales/th/booking'),
);

export const useBookingTranslation = () =>
  useTranslation(['booking', 'common']);

export type BookingT = ReturnType<typeof useBookingTranslation>['t'];
