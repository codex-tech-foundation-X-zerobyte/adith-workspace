'use client';
import { useEffect, useState } from 'react';

// "Good morning / afternoon / evening" in the visitor's own time.
export default function Greeting() {
  const [text, setText] = useState('Welcome back');
  useEffect(() => { const h = new Date().getHours(); setText(h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'); }, []);
  return <>{text}</>;
}
