import { useEffect, useState } from 'react';
import { initials } from '@client/lib/format';

interface TeamAvatarProps {
  name: string;
  flagUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-10 w-14 rounded-lg text-sm',
  md: 'h-24 w-full rounded-xl text-2xl',
  lg: 'h-32 w-full rounded-xl text-3xl',
};

export function TeamAvatar({ name, flagUrl, size = 'md', className = '' }: TeamAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [flagUrl]);

  const showImage = Boolean(flagUrl) && !failed;
  const sizeClass = SIZE_CLASSES[size];

  if (showImage) {
    return (
      <img
        src={flagUrl}
        alt={`${name} flag`}
        onError={() => setFailed(true)}
        className={`border border-stone-200 bg-white object-cover ${sizeClass} ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={`${name} initials`}
      className={`font-display flex items-center justify-center border border-stone-200 bg-gradient-to-br from-stone-100 to-stone-200 font-bold text-slate-700 ${sizeClass} ${className}`}
    >
      {initials(name)}
    </div>
  );
}
