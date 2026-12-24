'use client';

import React from 'react';
import { AutoStickerVideo } from './AutoStickerVideo';

export function ReplayFilm({ className = '' }: { className?: string }) {
  return (
    <div className={className} style={{ maxWidth: 820, margin: '0 auto' }}>
      <AutoStickerVideo />
    </div>
  );
}

export default ReplayFilm;
