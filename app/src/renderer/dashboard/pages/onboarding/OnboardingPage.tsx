/**
 * First-run setup, shown full-window without the sidebar until `settings.onboarded` is true.
 * Six calm steps, one job each: words and controls on the left, a lit scene on the right. The current step lives in state and is mirrored to the route
 * (`/onboarding/permissions`) and persisted to `settings.onboardingStep` so a reload or restart
 * lands on the same step.
 */

import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { onboardingResumeStep } from '@shared/onboarding';
import { navigate, routePath } from "../../../lib/router";
import type { PageComponentProps } from "../../shell/Page";
import { useSettings, useUpdateSettings } from "../../state/settings-store";
import { AiStep } from "./AiStep";
import { DoneStep } from "./DoneStep";
import { Growth } from "./Growth";
import { LeafyStep } from "./LeafyStep";
import { OnboardingBrand } from "./OnboardingBrand";
import { OnboardingHero } from "./OnboardingHero";
import { OnboardingMusic } from "./OnboardingMusic";
import { PermissionsStep } from "./PermissionsStep";
import { LightField } from "../../../ui/light/LightField";
import { usePresentation } from "../../app-context";
import { useVoiceSnapshot } from "../../hooks/useVoice";
import { StageProvider } from "./Stage";
import { StepNavProvider, type StepNav } from "./step-frame";
import {
  nextStep, previousStep, progressFraction, stepFromSection, stepSection,
  type StepId,
} from "./steps";
import { TryStep } from "./TryStep";
import { WelcomeStep } from "./WelcomeStep";
import "./onboarding.css";
import "./onboarding-steps.css";
import "./onboarding-hero.css";

const STEP_COMPONENTS: Readonly<Record<StepId, ComponentType>> = {
  welcome: WelcomeStep,
  permissions: PermissionsStep,
  ai: AiStep,
  try: TryStep,
  leafy: LeafyStep,
  done: DoneStep,
};

export function OnboardingPage({ route }: PageComponentProps) {
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const initialStep = route.section ? stepFromSection(route.section) : stepFromSection(onboardingResumeStep(settings.onboardingStep));
  const [step, setStep] = useState<StepId>(initialStep);
  const [moved, setMoved] = useState(false);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const { reduceMotion } = usePresentation();
  const voice = useVoiceSnapshot();
  /** The opening plays once, before the first step, unless already viewed or skipped. */
  const [intro, setIntro] = useState(
    () => route.section === null && !settings.skipOnboardingIntro && !settings.onboardingStep,
  );

  useEffect(() => {
    const resume = onboardingResumeStep(settings.onboardingStep);
    if (!route.section && resume) {
      navigate(routePath("onboarding", stepSection(resume)), { replace: true });
    }
  }, [route.section, settings.onboardingStep]);

  const enterFromIntro = useCallback(() => {
    setIntro(false);
    void updateSettings({ skipOnboardingIntro: true });
  }, [updateSettings]);

  const goTo = useCallback((target: StepId | null) => {
    if (!target) return;
    setStep(target);
    setMoved(true);
    const scroller = document.getElementById("main");
    if (scroller) scroller.scrollTop = 0;
    navigate(routePath("onboarding", stepSection(target)), { replace: true });
    void updateSettings({ onboardingStep: target, skipOnboardingIntro: true });
  }, [updateSettings]);

  const nav = useMemo<StepNav>(
    () => ({ step, focusHeading: moved, goNext: () => goTo(nextStep(step)), goBack: () => goTo(previousStep(step)) }),
    [step, moved, goTo],
  );

  if (intro) {
    return (
      <div className="onb onb--intro">
        <div className="onb__strip onb__strip--overlay drag-region" />
        <OnboardingBrand />
        <OnboardingMusic />
        <OnboardingHero onEnter={enterFromIntro} />
      </div>
    );
  }

  const StepComponent = STEP_COMPONENTS[step];
  return (
    <div className="onb" data-step={step}>
      <div className="onb__strip drag-region" />
      <OnboardingBrand />
      <OnboardingMusic />
      <main id="main" className="onb__scroll scroll-y" tabIndex={-1}>
        <div className="onb__column">
          <Growth step={step} />
          <StageProvider value={stage}>
            <StepNavProvider value={nav}>
              <div key={step} className="onb-step">
                <StepComponent />
              </div>
            </StepNavProvider>
          </StageProvider>
        </div>
      </main>
      <div className="onb-stage">
        <LightField className="onb-stage__light" quiet dawn={progressFraction(step)} listening={voice?.phase === "listening"} reducedMotion={reduceMotion} />
        <div ref={setStage} className="onb-stage__scene" />
      </div>
    </div>
  );
}
