import { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { getCustomerOptions, ICustomerOption } from '@/data/salesOrder';

interface CustomerComboboxProps {
  value: string;
  placeholder?: string;
  onChange: (name: string) => void;
  onSelect: (customer: ICustomerOption) => void;
}

export default function CustomerCombobox({
  value,
  placeholder,
  onChange,
  onSelect,
}: CustomerComboboxProps) {
  const [open, setOpen] = useState(false);
  const options = useMemo(() => getCustomerOptions(), []);

  const filtered = useMemo(() => {
    const kw = value.trim().toLowerCase();
    const list = kw
      ? options.filter((o) => o.name.toLowerCase().includes(kw))
      : options;
    return list.slice(0, 8);
  }, [options, value]);

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-8"
          value={value}
          placeholder={placeholder || '输入或选择客户名称'}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
      </div>
      {open && filtered.length > 0 && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md">
          {filtered.map((o) => (
            <button
              key={o.name}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(o);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm hover:bg-accent"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{o.name}</span>
                {(o.phone || o.address) && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {[o.phone, o.address].filter(Boolean).join(' · ')}
                  </span>
                )}
              </span>
              {o.name === value.trim() && <Check className="h-4 w-4 shrink-0 text-primary" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
