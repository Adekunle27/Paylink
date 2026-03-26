import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '../lib/auth';

export default function Home() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (user) {
      router.push(user.role === 'trader' ? '/dashboard' : '/login');
    } else {
      router.push('/login');
    }
  }, [user, loading, router]);

  return null;
}
