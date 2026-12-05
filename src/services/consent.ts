/**
 * UMP consent (spec §15). Before the ads SDK starts: update the consent info, show the consent
 * form when it is required, and start the SDK only when `canRequestAds`. Settings shows "Ad
 * privacy options" only when the privacy options are required (`privacyRequired`).
 *
 * Works on a minimal `ConsentApi` (the shape of the library's `AdsConsent`, or the mock), so the
 * native module is only touched by the ads service once ads start. Never throws.
 */
import { logger } from '@/utils/logger';

/** The fields of the library's `AdsConsentInfo` this app reads. */
export interface ConsentInfo {
  canRequestAds: boolean;
  /** `AdsConsentPrivacyOptionsRequirementStatus`: 'REQUIRED' | 'NOT_REQUIRED' | 'UNKNOWN'. */
  privacyOptionsRequirementStatus: string;
}

export interface ConsentApi {
  requestInfoUpdate(): Promise<ConsentInfo>;
  loadAndShowConsentFormIfRequired(): Promise<ConsentInfo>;
  showPrivacyOptionsForm(): Promise<ConsentInfo>;
  getConsentInfo(): Promise<ConsentInfo>;
}

export interface ConsentState {
  canRequestAds: boolean;
  privacyRequired: boolean;
}

export const NO_CONSENT: ConsentState = { canRequestAds: false, privacyRequired: false };

export const consentStateOf = (info: ConsentInfo): ConsentState => ({
  canRequestAds: info.canRequestAds === true,
  privacyRequired: info.privacyOptionsRequirementStatus === 'REQUIRED',
});

/** The stored consent (from an earlier session) when the update or the form fails. */
async function storedConsent(api: ConsentApi): Promise<ConsentState> {
  try {
    return consentStateOf(await api.getConsentInfo());
  } catch (error: unknown) {
    logger.warn('Consent info unavailable', error);
    return NO_CONSENT;
  }
}

/**
 * Updates the consent info and shows the consent form if it is required. Offline, an earlier
 * session's consent still counts (the UMP SDK keeps it); with none, ads stay off.
 */
export async function gatherConsent(api: ConsentApi): Promise<ConsentState> {
  try {
    await api.requestInfoUpdate();
  } catch (error: unknown) {
    logger.warn('Consent info update failed', error);
    return storedConsent(api);
  }
  try {
    return consentStateOf(await api.loadAndShowConsentFormIfRequired());
  } catch (error: unknown) {
    logger.warn('Consent form failed', error);
    return storedConsent(api);
  }
}

/** Settings → Ad privacy options: shows the privacy options form, then the new consent. */
export async function showPrivacyOptionsForm(api: ConsentApi): Promise<ConsentState> {
  try {
    return consentStateOf(await api.showPrivacyOptionsForm());
  } catch (error: unknown) {
    logger.warn('Privacy options form failed', error);
    return storedConsent(api);
  }
}
