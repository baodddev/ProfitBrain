import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '@/api/errors';

/** Gán lỗi validate 400 của server vào field tương ứng. Trả false nếu không gán được gì (để hiện toast). */
export function applyServerErrors<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  if (!(err instanceof ApiError) || err.status !== 400) return false;
  let applied = false;
  for (const [key, messages] of Object.entries(err.fieldErrors)) {
    if ((fields as readonly string[]).includes(key) && messages[0]) {
      setError(key as Path<T>, { message: messages[0] });
      applied = true;
    }
  }
  return applied;
}
