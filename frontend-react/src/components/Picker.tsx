import { Combobox } from '@base-ui/react/combobox';
import { Select } from '@base-ui/react/select';
import { Check, ChevronDown, Layers, Package, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ProductItem } from '../types/api';

type Choice<T> = { value: T; label: string; detail?: string };

interface PickerProps<T> {
  label: string;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
  icon?: ReactNode;
  className?: string;
}

export function Picker<T extends string>({
  label, value, options, onChange, icon, className = '',
}: PickerProps<T>) {
  return (
    <Select.Root<T> items={options} value={value} modal={false}
      onValueChange={(next) => { if (next !== null) onChange(next); }}>
      <Select.Trigger aria-label={label} className={`picker ${className}`}>
        {icon}
        <Select.Value className="picker-value" />
        <ChevronDown className="picker-chevron" size={14} aria-hidden />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="picker-positioner" sideOffset={7} align="end"
          alignItemWithTrigger={false} collisionPadding={10}>
          <Select.Popup className="picker-popover">
            <Select.List className="picker-list">
              {options.map((option) => (
                <Select.Item key={option.value} value={option.value} className="picker-option">
                  <Select.ItemText>{option.label}</Select.ItemText>
                  {option.detail && <span className="picker-meta">{option.detail}</span>}
                  <Select.ItemIndicator className="picker-check"><Check size={16} /></Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

interface ProductPickerProps {
  id?: string;
  value: string;
  products: ProductItem[];
  onChange: (id: string) => void;
  disabled?: boolean;
  includeAll?: boolean;
}

export function ProductPicker({ id, value, products, onChange, disabled, includeAll }: ProductPickerProps) {
  const options: Choice<string>[] = products.map(({ product_id, name }) => ({
    value: product_id, label: name, detail: product_id,
  }));
  if (includeAll) options.unshift({ value: '', label: 'All products' });

  return (
    <Combobox.Root<Choice<string>>
      items={options}
      value={options.find((item) => item.value === value) ?? null}
      isItemEqualToValue={(item, current) => item.value === current.value}
      onValueChange={(item) => { if (item) onChange(item.value); }}
      filter={(item, query) => `${item.label} ${item.value}`.toLowerCase().includes(query.trim().toLowerCase())}
      disabled={disabled || products.length === 0}
      autoHighlight
    >
      <Combobox.Trigger id={id} aria-label={id ? undefined : 'Product'} className="picker product-trigger">
        <Package size={16} aria-hidden />
        <span className="picker-value"><Combobox.Value placeholder="Select product" /></span>
        <ChevronDown className="picker-chevron" size={14} aria-hidden />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner className="picker-positioner" sideOffset={7} align="start" collisionPadding={10}>
          <Combobox.Popup className="picker-popover product-popover">
            <div className="picker-search">
              <Search size={16} aria-hidden />
              <Combobox.Input placeholder="Search by product or SKU" aria-label="Search by product or SKU" />
            </div>
            <Combobox.Empty className="picker-empty">No matching products</Combobox.Empty>
            <Combobox.List className="picker-list">
              {(item: Choice<string>) => (
                <Combobox.Item className="picker-option" key={item.value} value={item}>
                  {!item.value && <Layers size={15} aria-hidden />}
                  <span>{item.label}</span>
                  <span className="picker-meta">{item.detail}</span>
                  <Combobox.ItemIndicator className="picker-check"><Check size={16} /></Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
