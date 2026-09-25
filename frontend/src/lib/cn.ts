import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Ghép class Tailwind; class sau ghi đè class trước cùng nhóm (vd. "px-2" với "px-4"). */
export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));
