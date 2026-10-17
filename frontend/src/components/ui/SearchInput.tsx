import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { Input } from './Input';

interface SearchInputProps {
  value: string;
  onSearch: (value: string) => void;
  placeholder: string;
  label: string;
}

/** Ô tìm kiếm gõ tới đâu lọc tới đó (trễ 300 ms). */
export function SearchInput({ value, onSearch, placeholder, label }: SearchInputProps) {
  const [text, setText] = useState(value);
  const debounced = useDebouncedValue(text.trim(), 300);

  useEffect(() => {
    if (debounced !== value) onSearch(debounced);
  }, [debounced, value, onSearch]);

  return (
    <div className="relative w-full max-w-xs">
      <Search
        aria-hidden
        className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        maxLength={200}
        onChange={(e) => setText(e.target.value)}
        className="pl-9"
      />
    </div>
  );
}
