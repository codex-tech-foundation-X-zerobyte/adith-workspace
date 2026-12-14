import { redirect } from 'next/navigation';

// The developer console moved out of the team workspace to its own isolated
// surface. This route only redirects old links there.
export default function MovedPage() { redirect('https://adith-console-kremz.vercel.app/legal/developer-terms'); }
