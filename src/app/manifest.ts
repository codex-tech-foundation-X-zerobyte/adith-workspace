import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ADITH Workspace',
    short_name: 'ADITH',
    description: 'Advancing Digital Innovation Through Humanity. One workspace for every company in the group.',
    id: '/',
    start_url: '/workspace',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0F0F10',
    theme_color: '#0F0F10',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icons/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Enter workspace', url: '/workspace', icons: [{ src: '/icons/192', sizes: '192x192' }] },
      { name: 'Careers', url: '/careers', icons: [{ src: '/icons/192', sizes: '192x192' }] },
    ],
  };
}
