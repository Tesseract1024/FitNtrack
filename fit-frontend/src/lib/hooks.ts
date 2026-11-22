'use client';

import { useQuery } from '@tanstack/react-query';
import { get } from './api';
import type { SessionUser } from './types';

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => get<SessionUser>('auth/me'), staleTime: 5 * 60_000 });
