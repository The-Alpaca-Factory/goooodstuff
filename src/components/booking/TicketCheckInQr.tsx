import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Clock } from 'lucide-react';
import { TICKET_VALID_HOURS, type TicketState } from '../../utils/ticketState';

interface TicketCheckInQrProps {
  bookingId: string;
  ticketCode: string;
  state: TicketState;
  onSimulateScan?: () => void;
}

export function TicketCheckInQr({
  bookingId,
  ticketCode,
  state,
  onSimulateScan,
}: TicketCheckInQrProps) {
  return (
    <section
      aria-label="Check-in QR code"
      className="mt-5 flex flex-col items-center rounded-3xl border border-border bg-card px-5 py-6 text-center"
    >
      {/* QR needs pure white to scan on any theme */}
      <div
        className={`rounded-2xl bg-white p-3 shadow-xs transition-opacity duration-500 ${
          state === 'valid' ? '' : 'opacity-20 grayscale'
        }`}
      >
        <QRCodeSVG
          value={`goooodstuff:ticket:${bookingId}:${ticketCode}`}
          size={208}
          level="M"
          role="img"
          aria-label={`Check-in QR code for ticket ${ticketCode}`}
        />
      </div>

      {state === 'valid' && (
        <>
          <p className="mt-4 text-sm font-semibold text-foreground">
            Show this screen to the host to check in
          </p>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock size={13} aria-hidden="true" />
            Valid for {TICKET_VALID_HOURS} hours
          </p>
          {onSimulateScan && (
            <button
              type="button"
              onClick={onSimulateScan}
              className="mt-3 text-xs font-medium text-muted-foreground underline underline-offset-2 transition hover:text-foreground"
            >
              Simulate host scan
            </button>
          )}
        </>
      )}

      {state === 'expired' && (
        <>
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-3 py-1 text-xs font-bold text-destructive">
            <Clock size={13} aria-hidden="true" />
            Ticket expired
          </span>
          <p className="mt-2 text-sm text-muted-foreground">
            This ticket is no longer valid. Please contact the host if you need
            help.
          </p>
        </>
      )}

      {state === 'checked-in' && (
        <>
          <p className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
            <CheckCircle2 size={16} className="text-success" aria-hidden="true" />
            Checked in
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            You&apos;re all set — enjoy the activity.
          </p>
        </>
      )}
    </section>
  );
}
