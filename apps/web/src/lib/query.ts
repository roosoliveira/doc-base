import { QueryClient } from '@tanstack/vue-query';
import { isApiError } from '@/api/client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, e) => !(isApiError(e) && ['not_found', 'forbidden', 'unauthorized', 'invalid'].includes(e.code)) && count < 2,
    },
  },
});
