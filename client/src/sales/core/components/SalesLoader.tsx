import React from 'react';
import './sales-loader.scss';

type Props = { mode?: 'page' | 'panel' | 'screen' };
export default function SalesLoader({ mode = 'page' }: Props) {
  return <div className={`btr-loader btr-loader--${mode}`} role="status" aria-label="Loading" aria-live="polite">
    <img className="btr-loader-motion" src={`${process.env.PUBLIC_URL || ''}/images/btr-loading.gif`} alt="" />
    <img className="btr-loader-still" src={`${process.env.PUBLIC_URL || ''}/images/btr-loading.png`} alt="" />
  </div>;
}
