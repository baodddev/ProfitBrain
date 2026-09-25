import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { inputClass } from './Input';

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(inputClass, 'pr-8', className)} {...props} />;
}
