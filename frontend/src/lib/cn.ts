import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * Khai báo token tùy chỉnh trong `styles/tokens.css` để tailwind-merge xếp đúng nhóm.
 * Thiếu khai báo thì `text-label` bị coi là màu chữ và bị `text-muted` xóa mất.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['title', 'section', 'label', 'caption', 'readout'],
      radius: ['tag', 'control', 'panel'],
      shadow: ['lift', 'overlay'],
    },
  },
});

/** Ghép class Tailwind; class sau ghi đè class trước cùng nhóm (vd. "px-2" với "px-4"). */
export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));
