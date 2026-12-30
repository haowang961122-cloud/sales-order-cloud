import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ErrorBoundary } from 'react-error-boundary';
import { ErrorFallback } from '@/components/ErrorFallback';
import App from './app';
import AccessGate from '@/components/AccessGate';
import { Toaster } from '@/components/ui/sonner';
import './index.css';

const rootElement = document.getElementById('root')!;
// 丢掉 index.html 里的兜底占位，交给 React 渲染
document.getElementById('boot-fallback')?.remove();

createRoot(rootElement).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.MIAODA_CLIENT_BASE_PATH || '/'}>
      <ErrorBoundary FallbackComponent={ErrorFallback}>
        <AccessGate>
          <App />
          <Toaster />
        </AccessGate>
      </ErrorBoundary>
    </BrowserRouter>
  </StrictMode>,
);
