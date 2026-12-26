import {
  createFreeBooking,
  createPaidBooking,
  findBookingForAttempt,
  type BookingAttempt,
  uploadTransferSlip,
  type CreateFreeBookingParams,
  type CreatePaidBookingParams,
  type DbBookingRow,
} from './bookingsService';
import { guestCancelBooking } from './cancellationService';
import {
  addHostWalkInGuest,
  checkInHostBooking,
  type AddHostWalkInGuestParams,
} from './hostGuestsService';
import { supabase } from '../lib/supabase';
import { getOwnerError } from './serviceHelpers';
import { requestSlipCheck } from './slipCheckService';
import type { Result } from './typedSupabase';

export type BookingResult = Result<{ booking: DbBookingRow | null }>;

export interface CreateFreeBookingInput extends CreateFreeBookingParams {
  // The User who pressed confirm: no Booking is made for another one
  ownerId: string;
}

export interface CreatePaidBookingInput extends Omit<
  CreatePaidBookingParams,
  'transferSlipPath'
> {
  slip: { blob: Blob; filename: string };
  // The User who pressed pay: the Transfer Slip is uploaded only for them
  ownerId: string;
}

export type CreatePaidBookingOutcome = BookingResult & {
  // 'upload' means no Booking was attempted, so the listing needs no refresh
  failedAt: 'upload' | 'create' | null;
  slipCheckQueued: boolean;
};

// Every Booking command goes through this seam; the app uses the Supabase adapter and tests inject a fake
export interface BookingActions {
  createFree(input: CreateFreeBookingInput): Promise<BookingResult>;
  createPaid(input: CreatePaidBookingInput): Promise<CreatePaidBookingOutcome>;
  // Looks for a Booking the server made although its answer was lost
  findExisting(userId: string, attempt: BookingAttempt): Promise<BookingResult>;
  cancel(bookingId: string): Promise<BookingResult>;
  checkIn(bookingId: string): Promise<BookingResult>;
  addWalkIn(params: AddHostWalkInGuestParams): Promise<BookingResult>;
}

export function createSupabaseBookingActions(): BookingActions {
  return {
    async createFree({ ownerId, ...params }) {
      const error = await getOwnerError(
        supabase,
        ownerId,
        'Please sign in before booking.',
      );
      return error ? { booking: null, error } : createFreeBooking(params);
    },

    findExisting: (userId, attempt) => findBookingForAttempt(userId, attempt),

    async createPaid({ slip, ownerId, ...params }) {
      const upload = await uploadTransferSlip(
        ownerId,
        slip.blob,
        slip.filename,
      );
      if (upload.error || !upload.path) {
        return {
          booking: null,
          error:
            upload.error ?? 'Failed to upload Transfer Slip. Please try again.',
          failedAt: 'upload',
          slipCheckQueued: false,
        };
      }

      const result = await createPaidBooking({
        ...params,
        transferSlipPath: upload.path,
      });
      const slipCheckQueued =
        result.booking && !result.error
          ? await requestSlipCheck(result.booking.id)
          : false;
      const failed = Boolean(result.error || !result.booking);
      return {
        booking: result.booking,
        error: result.error,
        failedAt: failed ? 'create' : null,
        slipCheckQueued,
      };
    },

    async cancel(bookingId) {
      // The Guest cannot act on a failed Host email, so notificationError is not shown
      const { booking, error } = await guestCancelBooking(bookingId);
      return { booking, error };
    },

    checkIn: (bookingId) => checkInHostBooking(bookingId),

    addWalkIn: (params) => addHostWalkInGuest(params),
  };
}
