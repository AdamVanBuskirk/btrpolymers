import React from 'react';
import SalesInteractiveCard from './SalesInteractiveCard';

interface Props {
  title: string;
  description: string;
  icon: React.ReactNode;
  to: string;
}

export default function SalesResourceCard({
  title,
  description,
  icon,
  to,
}: Props) {
  return (
    <SalesInteractiveCard
      to={to}
      className="sales-resource-card"
    >

      <div className="sales-resource-icon">
        {icon}
      </div>

      <h3>{title}</h3>

      <p>{description}</p>


    </SalesInteractiveCard>
  );
}