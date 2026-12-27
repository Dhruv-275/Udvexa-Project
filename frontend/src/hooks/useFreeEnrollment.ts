import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { messageOf } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { authService } from '@/services/auth';
import { contentService } from '@/services/content';

export function useFreeEnrollment() {
  const { user, setUser } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const enrollFree = async (course: { id: string; slug: string; title: string }) => {
    if (!user || user.role !== 'student') {
      navigate('/student/login', { state: { from: pathname } });
      return;
    }
    if (busyId === course.id) return;
    setBusyId(course.id);
    try {
      const res = await contentService.enrollFree({ courseId: course.id });
      const freshUser = await authService.me().catch(() => null);
      if (freshUser) setUser(freshUser);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['student'] }),
        client.invalidateQueries({ queryKey: ['lessons'] }),
        client.invalidateQueries({ queryKey: ['me'] }),
      ]);
      toast(res.message || `${course.title} unlocked!`);
      navigate(`/student/courses/${course.slug}`);
    } catch (err) {
      toast(messageOf(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return { enrollFree, busyId };
}
