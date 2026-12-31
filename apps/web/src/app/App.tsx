import { useEffect, useState } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useIsFetching,
  useIsMutating,
} from '@tanstack/react-query';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Leaf } from 'lucide-react';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from '../lib/auth.js';
import { ThemeProvider } from '../lib/theme.js';
import { router } from './router.js';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function GlobalLoadingBar() {
  const isFetching = useIsFetching();
  const isMutating = useIsMutating();
  if (isFetching + isMutating === 0) return null;

  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-mint-100/80"
    >
      <div className="arogya-progress-bar h-full w-1/3 rounded-full bg-forest-700" />
    </div>
  );
}

function CenterNavLoader() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    const onPulse = () => {
      setVisible(true);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(false), 420);
    };
    window.addEventListener('arogya:nav-pulse', onPulse);
    return () => {
      window.removeEventListener('arogya:nav-pulse', onPulse);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="center-nav-loader"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.92 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-surface/90 shadow-elevated backdrop-blur-sm">
            <div className="relative flex h-11 w-11 items-center justify-center">
              <span
                aria-hidden="true"
                className="arogya-ring-spin absolute inset-0 rounded-full border-2 border-mint-300 border-t-forest-700"
              />
              <span className="arogya-leaf-pulse flex h-7 w-7 items-center justify-center rounded-full bg-mint-50 text-forest-700">
                <Leaf className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <GlobalLoadingBar />
          <CenterNavLoader />
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
