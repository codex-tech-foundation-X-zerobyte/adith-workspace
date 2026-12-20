import { ImageResponse } from 'next/og';

// PWA icons generated from the ADITH mark, so no binary assets live in the repo.
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = [180, 192, 512].includes(Number((await params).size)) ? Number((await params).size) : 512;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', background: '#0F0F10', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width={size * 0.82} height={size * 0.82 * (450 / 830)} viewBox="340 100 830 450">
          <path d="M771 120 L908 313 L835 339 L773 252 L665 401 L533 446 Z" fill="#F2F4F8" />
          <path d="M370 527 C520 465 690 415 830 366 C990 310 1100 270 1128 232 C1148 205 1130 188 1060 187 C1000 186 930 195 884 207 C985 204 1078 206 1076 244 C1060 300 930 360 830 398 C740 432 686 480 633 527 Z" fill="#3DD6C3" />
          <path d="M962 387 L1065 527 L946 527 L877 421 Z" fill="#3DD6C3" opacity="0.8" />
        </svg>
      </div>
    ),
    { width: size, height: size, headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
  );
}
