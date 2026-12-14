// Content for the public site. Replace the draft text when the official copy is ready.
export const companies = [
  { slug: 'sephry-tech', name: 'Sephry Tech Corp', accent: '#6D9BFF', blurb: 'Description coming soon.' },
  { slug: 'sterling-technologies', name: 'Sterling Technologies', accent: '#3DD6C3', blurb: 'Description coming soon.' }, // name may change
  { slug: 'rizzbase', name: 'Rizzbase', accent: '#A78BFA', blurb: 'Description coming soon.' }, // name not yet confirmed
];
export const nameMeaning = [
  { k: 'A', w: 'Advancing', p: 'Moving every company, team and client forward together.' },
  { k: 'D', w: 'Digital', p: 'Building on modern, secure technology from the start.' },
  { k: 'I', w: 'Innovation', p: 'Trying better ways of working and proving them in practice.' },
  { k: 'TH', w: 'Through Humanity', p: 'Technology earns its place by serving people.' },
];
export const navLinks = [
  ['Services', '/services'], ['Companies', '/companies'], ['Work', '/work'], ['Marketplace', '/marketplace'], ['About', '/about'], ['News', '/blog'], ['Careers', '/careers'], ['Waitlist & Giveaway', '/giveaway'], ['Developers', '/console'], ['Docs', '/docs'],
] as const;
export const footerGroup = [['About', '/about'], ['Team', '/team'], ['Companies', '/companies'], ['Work', '/work'], ['Marketplace', '/marketplace'], ['News', '/blog'], ['Live', '/live'], ['Careers', '/careers']] as const;
export const footerConnect = [['FAQ', '/faq'], ['Partners', '/partners'], ['Press', '/press'], ['Contact', '/contact'], ['Sign in', '/login'], ['Search', '/search'], ['Privacy and terms', '/legal'], ['Developer console', '/console'], ['Developer docs', '/docs'], ['Developer terms', '/legal/developer-terms']] as const;
