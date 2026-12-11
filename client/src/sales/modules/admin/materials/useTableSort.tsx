import React, { useState } from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';

type SortValue = string | number;
export function useTableSort<T>(columns: Record<string, (row: T) => SortValue>) {
  const defaultKey = columns.order ? 'order' : columns.name ? 'name' : Object.keys(columns)[0];
  const [sort, setSort] = useState({ key: defaultKey, ascending: true });
  const activeKey = columns[sort.key] ? sort.key : defaultKey;
  function toggle(key: string) {
    setSort(old => ({ key, ascending: (columns[old.key] ? old.key : defaultKey) === key ? !old.ascending : true }));
  }
  function compare(a: T, b: T) {
    const accessor = columns[activeKey];
    if (!accessor) return 0;
    const x = accessor(a), y = accessor(b);
    const result = typeof x === 'number' && typeof y === 'number'
      ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
    return (sort.ascending ? result : -result) || (columns.name ? String(columns.name(a)).localeCompare(String(columns.name(b))) : 0);
  }
  function header(key: string, label: string) {
    const active = activeKey === key;
    const Icon = active ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown;
    return <th scope="col" aria-sort={active ? (sort.ascending ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => toggle(key)} style={{display:'inline-flex', alignItems:'center', gap:6, border:0, padding:0, background:'transparent', color:'inherit', font:'inherit', cursor:'pointer'}}>
        {label}<Icon size={13} aria-hidden="true" style={{opacity: active ? 1 : 0.45}}/>
      </button>
    </th>;
  }
  return { compare, header };
}
