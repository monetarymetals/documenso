import { Button } from '@documenso/ui/primitives/button';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@documenso/ui/primitives/command';
import { Label } from '@documenso/ui/primitives/label';
import { Popover, PopoverContent, PopoverTrigger } from '@documenso/ui/primitives/popover';
import { Trans, useLingui } from '@lingui/react/macro';
import { CheckIcon, ChevronDownIcon, PlusIcon } from 'lucide-react';
import { useId, useState } from 'react';

type Props = {
  sections: string[];
  value: string;
  onChange: (section: string) => void;
};

export const FieldRuleSectionPicker = ({ sections, value, onChange }: Props) => {
  const { t } = useLingui();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const name = query.trim();
  const options = value && !sections.includes(value) ? [value, ...sections] : sections;
  const matches = options.filter((section) => section.toLowerCase().includes(name.toLowerCase()));
  const canCreate = name && !matches.some((section) => section.toLowerCase() === name.toLowerCase());
  const select = (section: string) => {
    onChange(section);
    setOpen(false);
  };
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-foreground/70 text-xs">
        <Trans>Shared section (optional)</Trans>
      </Label>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setQuery('');
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            id={id}
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={t`Shared section`}
            className="w-full justify-between gap-2 bg-background px-3 font-normal"
          >
            <span className="truncate">{value || t`No shared section`}</span>
            <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="z-[1001] w-[var(--radix-popover-trigger-width)] p-0">
          <Command shouldFilter={false}>
            <CommandInput
              placeholder={t`Find or create a section`}
              value={query}
              maxLength={100}
              onValueChange={setQuery}
            />
            <CommandList>
              <CommandGroup>
                {(!name ? ['', ...matches] : matches).map((section) => (
                  <CommandItem key={section} value={`section-${section}`} onSelect={() => select(section)}>
                    <CheckIcon
                      className={section === value ? 'mr-2 size-4 shrink-0' : 'invisible mr-2 size-4 shrink-0'}
                    />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{section || t`No shared section`}</span>
                  </CommandItem>
                ))}
                {canCreate && (
                  <CommandItem value="create" onSelect={() => select(name)}>
                    <PlusIcon className="mr-2 size-4 shrink-0" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <Trans>Create “{name}”</Trans>
                    </span>
                  </CommandItem>
                )}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
};
