import '../ui/tokens.css';
import './guide.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { reportError } from '../lib/hooks/bridge';
import { ensureDevBridge } from '../lib/hooks/devBridge';
import { GuideApp } from './GuideApp';

async function boot(): Promise<void> {
  await ensureDevBridge();
  const container = document.getElementById('root');
  if (!container) throw new Error('Guide window is missing its #root element.');
  createRoot(container).render(
    <StrictMode>
      <GuideApp />
    </StrictMode>,
  );
}

boot().catch((error: unknown) => reportError('guide:boot', error));
