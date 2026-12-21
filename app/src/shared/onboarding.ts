/**
 * The onboarding resume rule, shared by main (which route to open on launch) and the renderer
 * (which step to show after a reload), so the two can never disagree.
 */
import type { Settings } from './settings';

export type OnboardingStepId = NonNullable<Settings['onboardingStep']>;

/** The saved step to reopen after a restart, or null to start at the beginning. */
export function onboardingResumeStep(step: OnboardingStepId | null | undefined): OnboardingStepId | null {
  return step && step !== 'welcome' ? step : null;
}

/** The onboarding route to open first: the saved step when there is one, else plain `/onboarding`. */
export function onboardingResumeRoute(step: OnboardingStepId | null | undefined): string {
  const resume = onboardingResumeStep(step);
  return resume ? `/onboarding/${resume}` : '/onboarding';
}
