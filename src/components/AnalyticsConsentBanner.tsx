import React, { useEffect, useState } from 'react';
import { ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import type { DemographicAgeGroup, DemographicGender } from '../types/analytics.ts';
import {
  getAnalyticsConsent,
  onConsentChange,
  setAnalyticsConsent,
  submitVoluntaryDemographics,
  type AnalyticsConsentState,
} from '../lib/analyticsTracker.ts';

const GENDER_OPTIONS: DemographicGender[] = [
  'Male',
  'Female',
  'Other',
  'Prefer Not to Say',
  'Not Provided',
];

const AGE_OPTIONS: DemographicAgeGroup[] = [
  'Under 18',
  '18–24',
  '25–34',
  '35–44',
  '45–54',
  '55+',
  'Not Provided',
];

export function AnalyticsConsentBanner({
  onAccepted,
}: {
  onAccepted?: () => void;
}) {
  const [consent, setConsent] = useState<AnalyticsConsentState>(() => getAnalyticsConsent());
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [gender, setGender] = useState<DemographicGender>('Not Provided');
  const [ageGroup, setAgeGroup] = useState<DemographicAgeGroup>('Not Provided');
  const [explicitDemoConsent, setExplicitDemoConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    return onConsentChange(() => setConsent(getAnalyticsConsent()));
  }, []);

  const handleAccept = () => {
    setAnalyticsConsent('accepted');
    setConsent('accepted');
    onAccepted?.();
  };

  const handleDecline = () => {
    setAnalyticsConsent('declined');
    setConsent('declined');
  };

  const handleSaveDemographics = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    if (consent !== 'accepted') {
      setAnalyticsConsent('accepted');
      setConsent('accepted');
      onAccepted?.();
    }
    const res = await submitVoluntaryDemographics({
      gender,
      ageGroup,
      consentGranted: explicitDemoConsent,
    });
    setSaving(false);
    if (res.ok) {
      setFeedback(
        explicitDemoConsent
          ? 'Thank you. Your optional, anonymized preferences have been saved.'
          : 'Your demographic consent has been withdrawn and cleared.'
      );
      setTimeout(() => {
        setDemoModalOpen(false);
        setFeedback(null);
      }, 1400);
    } else {
      setFeedback(res.error || 'Unable to save preferences.');
    }
  };

  return (
    <>
      {consent === 'unset' && (
        <div
          role="region"
          aria-label="Analytics Privacy Notice"
          className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:max-w-lg z-40 bg-white border border-[#263B59]/20 shadow-lg p-4 md:p-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 shrink-0 border border-[#C8A96B]/50 bg-[#F7F8FA] flex items-center justify-center text-[#263B59]">
              <ShieldCheck className="w-4 h-4 text-[#C8A96B]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#263B59]">
                Privacy-First Website Analytics
              </p>
              <p className="text-[11px] text-[#78818C] leading-relaxed mt-1">
                BrokersAdda.in uses anonymized, first-party analytics to understand property discovery trends without storing your phone number, email, or exact IP address.
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={handleAccept}
                  className="px-4 py-1.5 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] transition-colors"
                >
                  Accept Analytics
                </button>
                <button
                  type="button"
                  onClick={handleDecline}
                  className="px-3.5 py-1.5 border border-[#E8EBEF] text-[#252B33] text-xs font-medium hover:bg-[#F7F8FA] transition-colors"
                >
                  Essential Only
                </button>
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(true)}
                  className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-[#263B59] hover:text-[#C8A96B] transition-colors"
                >
                  <SlidersHorizontal className="w-3 h-3" /> Optional Profile
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {demoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#252B33]/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDemoModalOpen(false)}
        >
          <div
            className="bg-white border border-[#E8EBEF] max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E8EBEF] pb-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[#C8A96B]">
                  100% Voluntary & Anonymized
                </p>
                <h2 className="text-base font-semibold text-[#263B59] mt-0.5">
                  Optional Audience Insights
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDemoModalOpen(false)}
                className="p-1 text-[#78818C] hover:text-[#263B59]"
                aria-label="Close preferences modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#78818C] leading-relaxed">
              BrokersAdda.in never guesses or infers your gender or age. If you choose to share this voluntarily, it is stored anonymously and shown only in aggregated reports (minimum 5 visitors per group).
            </p>

            <form onSubmit={handleSaveDemographics} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Gender (Optional)</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as DemographicGender)}
                  className="w-full h-10 px-3 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
                >
                  {GENDER_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#252B33] mb-1">Age Group (Optional)</label>
                <select
                  value={ageGroup}
                  onChange={(e) => setAgeGroup(e.target.value as DemographicAgeGroup)}
                  className="w-full h-10 px-3 text-xs border border-[#E8EBEF] bg-white focus:outline-none focus:border-[#263B59]"
                >
                  {AGE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-start gap-2 text-[11px] text-[#252B33] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={explicitDemoConsent}
                  onChange={(e) => setExplicitDemoConsent(e.target.checked)}
                  className="mt-0.5 accent-[#263B59]"
                />
                <span>
                  I explicitly consent to share these anonymized preferences for aggregated platform insights (uncheck to withdraw & delete).
                </span>
              </label>

              {feedback && (
                <div className="border border-[#263B59]/20 bg-[#F7F8FA] px-3 py-2 text-xs text-[#263B59]">
                  {feedback}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(false)}
                  className="px-4 py-2 border border-[#E8EBEF] text-xs font-medium text-[#78818C] hover:text-[#263B59]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#263B59] text-white text-xs font-medium hover:bg-[#1c2d45] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : explicitDemoConsent ? 'Save Preferences' : 'Withdraw & Clear'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
