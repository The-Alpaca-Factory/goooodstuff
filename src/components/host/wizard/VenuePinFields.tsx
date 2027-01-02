import { Suspense, useRef, useState } from 'react';
import { useSelector } from '@tanstack/react-form';
import { MapPin } from 'lucide-react';
import type { MapPin as Pin } from '../../../../shared/types';
import {
  findGoogleMapsUrl,
  googleMapsUrlForPin,
  isPinOnlyGoogleMapsUrl,
} from '../../../../shared/utils/googleMapsLink';
import { getSafeGoogleMapsUrl } from '../../../../shared/utils/url';
import { lazyPage } from '../../../i18n/lazyPage';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { readGoogleMapsLink } from '../../../services/placeSearchService';
import { AddressAutocompleteField } from '../studioProfile/AddressAutocompleteField';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

// MapLibre is large, so it loads only when a map opens
const VenueMap = lazyPage(() => import('./VenueMap'));

type LinkState = 'idle' | 'loading' | 'found' | 'noPin' | 'failed';

export interface VenuePinFieldsProps {
  form: ListingFormApi;
}

export function VenuePinFields({ form }: VenuePinFieldsProps) {
  const { t } = useHostListingTranslation();
  const pin = useSelector(form.store, (state) => state.values.venuePin ?? null);
  const [mapRequested, setMapRequested] = useState(false);
  const [linkState, setLinkState] = useState<LinkState>('idle');
  const lastLink = useRef(0);
  const mapOpen = Boolean(pin) || mapRequested;
  const linkMessage =
    linkState === 'idle' ? '' : t(`wizard.meetingPoint.link.${linkState}`);

  const setVenue = (nextPin: Pin | null, googleMapsUrl: string) => {
    form.setFieldValue('venuePin', nextPin, { dontValidate: true });
    form.setFieldValue('googleMapsUrl', googleMapsUrl, { dontValidate: true });
    // This venue replaces the Studio's, and must not become the Studio's default without a choice
    form.setFieldValue('useStudioLocation', false, { dontValidate: true });
    form.setFieldValue('saveLocationAsStudioDefault', false, {
      dontValidate: true,
    });
    clearListingErrors(form, 'meetingPoint', 'googleMapsUrl');
  };

  const setAddress = (value: string) => {
    form.setFieldValue('meetingPoint', value, { dontValidate: true });
    if (value.trim()) {
      clearListingErrors(form, 'meetingPoint', 'googleMapsUrl');
    }
  };

  const changeAddress = async (next: string) => {
    const link = ++lastLink.current;
    const url = findGoogleMapsUrl(next);
    if (!url) {
      setLinkState('idle');
      setAddress(next);
      return;
    }
    setLinkState('loading');
    const place = await readGoogleMapsLink(url);
    if (link !== lastLink.current) return;
    if (!place) {
      setLinkState('failed');
      setVenue(null, url);
      setMapRequested(true);
      return;
    }
    if (place.name) setAddress(place.name);
    setVenue(place.pin, url);
    setLinkState(place.pin ? 'found' : 'noPin');
    setMapRequested(true);
  };

  const movePin = (nextPin: Pin) => {
    const current = form.getFieldValue('googleMapsUrl');
    const keepsLink =
      getSafeGoogleMapsUrl(current) && !isPinOnlyGoogleMapsUrl(current);
    setVenue(nextPin, keepsLink ? current : googleMapsUrlForPin(nextPin));
    setLinkState('idle');
  };

  const removePin = () => {
    setVenue(null, '');
    setLinkState('idle');
    setMapRequested(false);
  };

  return (
    <>
      <form.Field name="meetingPoint">
        {(field) => (
          <AddressAutocompleteField
            id="wizard-meeting-point"
            label={t('wizard.meetingPoint.addressInputLabel')}
            placeholder={t('wizard.meetingPoint.linkOrPlacePlaceholder')}
            searchingLabel={t('wizard.meetingPoint.searching')}
            noResultsLabel={t('wizard.meetingPoint.noResults')}
            value={field.state.value}
            error={fieldError(field.state.meta.errors)}
            // After a link, the list would cover the map
            suggest={linkState === 'idle'}
            onChange={(next) => void changeAddress(next)}
            onSelectPin={(pin) => setVenue(pin, googleMapsUrlForPin(pin))}
          />
        )}
      </form.Field>

      <p
        role="status"
        className={
          linkMessage ? 'text-[12px] text-muted-foreground' : 'sr-only'
        }
      >
        {linkMessage}
      </p>

      {mapOpen ? (
        <div className="space-y-2">
          <Suspense
            fallback={
              <div className="h-52 animate-pulse rounded-[16px] bg-secondary" />
            }
          >
            <VenueMap pin={pin} onChange={movePin} />
          </Suspense>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] text-muted-foreground">
              {t('wizard.meetingPoint.mapHint')}
            </p>
            {pin && (
              <button
                type="button"
                onClick={removePin}
                className="min-h-11 text-[13px] font-semibold text-foreground underline"
              >
                {t('wizard.meetingPoint.removePin')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setMapRequested(true)}
          className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-foreground underline"
        >
          <MapPin size={15} aria-hidden="true" />
          {t('wizard.meetingPoint.openMap')}
        </button>
      )}
    </>
  );
}
