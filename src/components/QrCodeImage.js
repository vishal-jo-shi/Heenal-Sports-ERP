'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import QRCode from 'qrcode';

export default function QrCodeImage({ value, size = 128, className = '' }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: size
    }).then(url => {
      if (active) setDataUrl(url);
    }).catch(error => {
      console.error('Failed generating variation QR image:', error);
      if (active) setDataUrl('');
    });
    return () => { active = false; };
  }, [size, value]);

  if (!dataUrl) return <span className="text-xs text-red-600">QR unavailable</span>;
  return <Image src={dataUrl} alt={`QR code ${value}`} width={size} height={size} unoptimized className={className} />;
}
