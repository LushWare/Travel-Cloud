import { useMemo, useState } from 'react';
import { Check, ChevronsUpDown, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { COUNTRIES } from '@/data/countries';

interface CountryCodeSelectProps {
  value: string;
  onChange: (countryCode: string) => void;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}

export default function CountryCodeSelect({
  value,
  onChange,
  disabled = false,
  className = '',
  'aria-label': ariaLabel = 'Country calling code',
}: CountryCodeSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selectedCountry = COUNTRIES.find((country) => country.code === value);

  const filteredCountries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const digits = query.replace(/\D/g, '');
    if (!query) return COUNTRIES;

    return COUNTRIES.filter((country) =>
      country.name.toLocaleLowerCase().includes(query) ||
      country.code.toLocaleLowerCase().includes(query) ||
      country.phoneCode.toLocaleLowerCase().includes(query) ||
      (digits.length > 0 && country.phoneCode.replace(/\D/g, '').startsWith(digits))
    );
  }, [search]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) setSearch('');
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={<Button
          type="button"
          variant="outline"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          disabled={disabled}
          className={`h-8 justify-between px-2.5 font-normal ${className || 'w-full'}`}
        />}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true">{selectedCountry?.flag ?? '🌍'}</span>
          <span className="truncate">{selectedCountry?.name ?? 'Select country'}</span>
          {selectedCountry && <span className="shrink-0 text-muted-foreground">{selectedCountry.phoneCode}</span>}
        </span>
        <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] gap-0 p-0" align="start">
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            aria-label="Search country or calling code"
            placeholder="Search country or +code..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div role="listbox" aria-label="Countries" className="max-h-64 overflow-y-auto p-1">
          {filteredCountries.length ? filteredCountries.map((country) => (
            <button
              key={country.code}
              type="button"
              role="option"
              aria-selected={value === country.code}
              onClick={() => {
                onChange(country.code);
                handleOpenChange(false);
              }}
              className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
            >
              <span aria-hidden="true">{country.flag}</span>
              <span className="min-w-0 flex-1 truncate">{country.name}</span>
              <span className="text-xs text-muted-foreground">{country.code}</span>
              <span className="w-10 text-right font-medium">{country.phoneCode}</span>
              {value === country.code && <Check aria-hidden="true" className="size-4 text-primary" />}
            </button>
          )) : (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No countries found</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}