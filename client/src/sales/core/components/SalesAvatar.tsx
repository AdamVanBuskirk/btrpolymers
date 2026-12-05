import React, { useEffect, useState } from 'react';

interface Props {
  firstName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
  size?: number;
}

export default function SalesAvatar({
  firstName,
  lastName,
  avatarUrl,
  size = 42,
}: Props) {
  const [failed, setFailed] = useState(false);

  const initials = [
    firstName?.trim().charAt(0),
    lastName?.trim().charAt(0),
  ]
    .filter(Boolean)
    .join('')
    .toUpperCase() || 'BT';

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  const showImage =
    typeof avatarUrl === 'string' &&
    avatarUrl.startsWith('https://') &&
    !failed;

  return (
    <span
      className="sales-user-avatar"
      style={{
        width: size,
        height: size,
        minWidth: size,
        fontSize: Math.round(size * 0.34),
      }}
      aria-hidden="true"
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        initials
      )}
    </span>
  );
}