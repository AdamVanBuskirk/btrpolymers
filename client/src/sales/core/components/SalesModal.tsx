import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import './sales-modal.scss';
interface Props {
  title: string; description?: string; size?: 'small' | 'medium' | 'large' | 'full';
  busy?: boolean; onClose: () => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  footer: React.ReactNode; children: React.ReactNode;
}
export default function SalesModal({title, description, size='medium', busy=false, onClose, onSubmit, footer, children}: Props) {
  const ref=useRef<HTMLDialogElement>(null);
  const heading=useId();
  useEffect(()=>{
    const dialog=ref.current!;
    const previous=document.activeElement as HTMLElement | null;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    dialog.showModal();
    return ()=>{dialog.close();document.body.style.overflow=overflow;previous?.focus({preventScroll:true});};
  },[]);
  return <dialog ref={ref} className={`sales-modal sales-modal--${size}`} aria-labelledby={heading}
    onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <form className="sales-modal-form sales-admin-form" onSubmit={onSubmit} aria-busy={busy}>
      <header className="sales-modal-header"><div><h2 id={heading}>{title}</h2>{description&&<p>{description}</p>}</div>
        <button type="button" className="sales-modal-close" disabled={busy} onClick={onClose} aria-label="Close dialog"><X size={22}/></button>
      </header>
      <div className="sales-modal-body"><fieldset disabled={busy}>{children}</fieldset></div>
      <footer className="sales-modal-footer">{footer}</footer>
    </form>
  </dialog>;
}
