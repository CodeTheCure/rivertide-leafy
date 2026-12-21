import { describe, expect, it } from 'vitest';
import { onboardingResumeRoute, onboardingResumeStep } from '../../src/shared/onboarding';

describe('onboarding resume rule', () => {
  it('resumes a saved step except the first one', () => {
    expect(onboardingResumeStep('try')).toBe('try');
    expect(onboardingResumeStep('done')).toBe('done');
    expect(onboardingResumeStep('welcome')).toBeNull();
    expect(onboardingResumeStep(null)).toBeNull();
    expect(onboardingResumeStep(undefined)).toBeNull();
  });

  it('builds the route main opens on launch', () => {
    expect(onboardingResumeRoute('ai')).toBe('/onboarding/ai');
    expect(onboardingResumeRoute('welcome')).toBe('/onboarding');
    expect(onboardingResumeRoute(null)).toBe('/onboarding');
  });
});
