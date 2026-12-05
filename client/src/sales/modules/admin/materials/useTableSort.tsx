import React, { useState } from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';

type SortValue = string | number;
export function useTableSort<T>(columns: Record<string, (row: T) => SortValue>) {
  const [sort, setSort] = useState({ key: 'order', ascending: true });
  function toggle(key: string) {
    setSort(old => ({ key, ascending: old.key === key ? !old.ascending : true }));
  }
  function compare(a: T, b: T) {
    const x = columns[sort.key](a), y = columns[sort.key](b);
    const result = typeof x === 'number' && typeof y === 'number'
      ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
    return (sort.ascending ? result : -result) || String(columns.name(a)).localeCompare(String(columns.name(b)));
  }
  function header(key: string, label: string) {
    const active = sort.key === key;
    const Icon = active ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown;
    return <th scope="col" aria-sort={active ? (sort.ascending ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => toggle(key)} style={{display:'inline-flex', alignItems:'center', gap:6, border:0, padding:0, background:'transparent', color:'inherit', font:'inherit', cursor:'pointer'}}>
        {label}<Icon size={13} aria-hidden="true" style={{opacity: active ? 1 : 0.45}}/>
      </button>
    </th>;
  }
  return { compare, header };
}
