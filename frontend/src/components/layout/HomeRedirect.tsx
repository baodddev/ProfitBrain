import { Navigate } from 'react-router';
import { useMe } from '@/features/me/api';
import { firstAllowedPath } from './nav';

export function HomeRedirect() {
  const { data } = useMe();
  return <Navigate to={firstAllowedPath(data?.permissions ?? [])} replace />;
}
