import {
  createFreeBooking,
  createPaidBooking,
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
import { requestSlipCheck } from './slipCheckService';
import type { Result } from './typedSupabase';

export type BookingResult = Result<{ booking: DbBookingRow | null }>;

export interface CreatePaidBookingInput extends Omit<
  CreatePaidBookingParams,
  'transferSlipPath'
> {
  slip: { blob: Blob; filename: string };
}

export type CreatePaidBookingOutcome = BookingResult & {
  // 'upload' means no Booking was attempted, so the listing needs no refresh
  failedAt: 'upload' | 'create' | null;
  slipCheckQueued: boolean;
};

// Every Booking command goes through this seam; the app uses the Supabase adapter and tests inject a fake
export interface BookingActions {
  createFree(params: CreateFreeBookingParams): Promise<BookingResult>;
  createPaid(input: CreatePaidBookingInput): Promise<CreatePaidBookingOutcome>;
  cancel(bookingId: string): Promise<BookingResult>;
  checkIn(bookingId: string): Promise<BookingResult>;
  addWalkIn(params: AddHostWalkInGuestParams): Promise<BookingResult>;
}

export function createSupabaseBookingActions(): BookingActions {
  return {
    createFree: (params) => createFreeBooking(params),

    async createPaid({ slip, ...params }) {
      const upload = await uploadTransferSlip(slip.blob, slip.filename);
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
