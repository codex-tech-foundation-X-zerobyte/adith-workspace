// What each website content type looks like in the HQ editor. The public pages read the same tables.
export type Field = { name: string; label: string; type: 'text' | 'textarea' | 'number' | 'checkbox' | 'company' | 'companies' | 'image'; required?: boolean; help?: string; max?: number };
export type Kind = { table: string; title: string; one: string; sub: string; fields: Field[]; listTitle: string; listSub?: string; fixed?: boolean; page: string };

export const KINDS: Record<string, Kind> = {
  team: { table: 'team_members', title: 'Team', one: 'person', sub: 'People shown on the public Team page. Change them here and the website updates.', page: '/team', listTitle: 'name', listSub: 'role_title', fields: [
    { name: 'name', label: 'Full name', type: 'text', required: true, max: 120 }, { name: 'role_title', label: 'Role', type: 'text', max: 120 },
    { name: 'company_id', label: 'Company (empty means the group)', type: 'company' }, { name: 'bio', label: 'Short bio', type: 'textarea', max: 1200 },
    { name: 'photo_path', label: 'Photo', type: 'image' }, { name: 'sort', label: 'Order (smaller shows first)', type: 'number' }, { name: 'published', label: 'Show on the website', type: 'checkbox' }] },
  services: { table: 'site_services', title: 'Services', one: 'service', sub: 'Services shown on the public Services page, and which company delivers each.', page: '/services', listTitle: 'name', listSub: 'summary', fields: [
    { name: 'name', label: 'Service name', type: 'text', required: true, max: 120 }, { name: 'summary', label: 'One-line description', type: 'textarea', max: 600 },
    { name: 'company_ids', label: 'Delivered by', type: 'companies' }, { name: 'sort', label: 'Order (smaller shows first)', type: 'number' }, { name: 'published', label: 'Show on the website', type: 'checkbox' }] },
  work: { table: 'case_studies', title: 'Work', one: 'case study', sub: 'Case studies shown on the public Work page. Each has its own page.', page: '/work', listTitle: 'title', listSub: 'client', fields: [
    { name: 'title', label: 'Title', type: 'text', required: true, max: 160 }, { name: 'slug', label: 'Web address (leave empty to make one from the title)', type: 'text', max: 80 },
    { name: 'client', label: 'Client', type: 'text', max: 120 }, { name: 'year', label: 'Year', type: 'text', max: 12 }, { name: 'company_id', label: 'Company that did the work', type: 'company' },
    { name: 'summary', label: 'Short summary', type: 'textarea', max: 400 }, { name: 'body', label: 'The full story (headings with ## are supported)', type: 'textarea', max: 50000 },
    { name: 'image_path', label: 'Cover picture', type: 'image' }, { name: 'published', label: 'Show on the website', type: 'checkbox' }] },
  companies: { table: 'companies', title: 'Companies', one: 'company', sub: 'The description and picture shown on the public Companies pages.', page: '/companies', listTitle: 'name', fixed: true, fields: [
    { name: 'public_description', label: 'Description (about two lines)', type: 'textarea', max: 1200 }, { name: 'public_image', label: 'Picture', type: 'image' }] },
};
export const kindOf = (k: string) => KINDS[k];
