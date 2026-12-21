// Specialist department tools: the Codex department tool catalog adapted to
// ADITH. A tool key in departments.tools either maps to a workspace module
// (departmentTools.ts) or to one of these specialist tools, opened at
// /c/<slug>/tools/<key>. Records tools are backed by department_records
// (migration 0053) with department-scoped RLS; utility tools are real
// working utilities (browser-side, plus server actions for headers/DNS).
// A tool is real or it is not listed.
export type FieldDef = {
  key: string; label: string;
  type: 'text' | 'textarea' | 'select' | 'date' | 'url' | 'number';
  options?: string[]; required?: boolean; placeholder?: string;
};
export type SpecialistTool = {
  key: string; label: string; sub: string; group: string;
  kind?: string; stages?: string[]; fields?: FieldDef[];
  preset?: Record<string, string>; utility?: string; special?: 'repositories';
};

const sev: FieldDef = { key: 'severity', label: 'Severity', type: 'select', options: ['Low', 'Medium', 'High', 'Critical'], required: true };
const bugFields: FieldDef[] = [sev,
  { key: 'area', label: 'Area / page', type: 'text', placeholder: 'e.g. Login, checkout' },
  { key: 'steps', label: 'Steps to reproduce', type: 'textarea' },
  { key: 'expected', label: 'Expected', type: 'textarea' },
  { key: 'actual', label: 'Actual', type: 'textarea' }];
const contentFields: FieldDef[] = [
  { key: 'channel', label: 'Channel', type: 'text', placeholder: 'Instagram, blog, WhatsApp…' },
  { key: 'hook', label: 'Hook / opening', type: 'textarea' },
  { key: 'body', label: 'Body / script', type: 'textarea' },
  { key: 'cta', label: 'Call to action', type: 'text' },
  { key: 'hashtags', label: 'Hashtags', type: 'text' },
  { key: 'publish_on', label: 'Publish date', type: 'date' }];

export const SPECIALIST_TOOLS: SpecialistTool[] = [
  // Developer tools (Frontend / Backend / DevOps)
  { key: 'bug-tracker', label: 'Bug tracker', sub: 'Report, triage and verify bugs in this department', group: 'Developer tools', kind: 'bug', stages: ['Reported', 'Triaged', 'In progress', 'Fixed', 'Verified'], fields: bugFields },
  { key: 'repositories', label: 'Repositories', sub: 'GitHub repositories connected to this company', group: 'Developer tools', special: 'repositories' },
  { key: 'api-tester', label: 'API request tester', sub: 'Send a request and inspect status, headers and body', group: 'Developer tools', utility: 'api' },
  { key: 'json-tools', label: 'JSON formatter', sub: 'Format, minify and validate JSON', group: 'Developer tools', utility: 'json' },
  { key: 'http-inspector', label: 'HTTP inspector', sub: 'Fetch a URL and inspect status and response headers', group: 'Developer tools', utility: 'http' },
  { key: 'jwt-tools', label: 'JWT inspector', sub: 'Decode a JWT header and payload locally', group: 'Developer tools', utility: 'jwt' },
  { key: 'cron-explainer', label: 'Cron explainer', sub: 'Read a cron expression in plain English', group: 'Developer tools', utility: 'cron' },
  { key: 'uuid-generator', label: 'UUID generator', sub: 'Generate UUIDs', group: 'Developer tools', utility: 'uuid' },
  { key: 'webhook-log', label: 'Webhook log', sub: 'Record webhook endpoints, events and delivery results', group: 'Backend tools', kind: 'webhook', stages: ['Watching', 'Issue', 'Resolved'], fields: [
    { key: 'endpoint', label: 'Endpoint URL', type: 'url', required: true },
    { key: 'event', label: 'Event', type: 'text', placeholder: 'e.g. charge.success' },
    { key: 'result', label: 'Last result', type: 'textarea', placeholder: 'Status code, retries, what happened' }] },
  { key: 'incident-log', label: 'Incident management', sub: 'Track incidents from open to resolved', group: 'DevOps tools', kind: 'incident', stages: ['Open', 'Investigating', 'Mitigated', 'Resolved'], fields: [sev,
    { key: 'impact', label: 'Impact', type: 'textarea' },
    { key: 'started_on', label: 'Started', type: 'date' },
    { key: 'root_cause', label: 'Root cause', type: 'textarea' },
    { key: 'resolution', label: 'Resolution', type: 'textarea' }] },
  { key: 'domain-watch', label: 'Domain & SSL watch list', sub: 'Domains, registrars and expiry dates', group: 'DevOps tools', kind: 'domain', stages: ['Watching', 'Renewed', 'Retired'], fields: [
    { key: 'domain', label: 'Domain', type: 'text', required: true },
    { key: 'registrar', label: 'Registrar', type: 'text' },
    { key: 'expires_on', label: 'Domain expires', type: 'date', required: true },
    { key: 'ssl_expires_on', label: 'SSL expires', type: 'date' },
    { key: 'notes', label: 'Notes', type: 'textarea' }] },
  { key: 'backup-log', label: 'Backup verification log', sub: 'Proof that backups were checked and restore works', group: 'DevOps tools', kind: 'backup_check', stages: ['Verified', 'Failed'], fields: [
    { key: 'scope', label: 'Scope', type: 'text', required: true, placeholder: 'e.g. Zerøbyte database' },
    { key: 'method', label: 'Method', type: 'text', placeholder: 'pg_dump, JSON export…' },
    { key: 'checked_on', label: 'Checked on', type: 'date', required: true },
    { key: 'result', label: 'Result', type: 'textarea' }] },
  { key: 'status-reference', label: 'HTTP status reference', sub: 'What each HTTP status code means', group: 'DevOps tools', utility: 'statusref' },

  // Cybersecurity tools (Security Lab)
  { key: 'security-issues', label: 'Security issues', sub: 'Vulnerabilities, incidents, risks and audit findings', group: 'Security Lab', kind: 'security_issue', stages: ['Identified', 'Triage', 'Investigating', 'Risk assessment', 'Remediation', 'Verification', 'Closed'], fields: [
    { key: 'type', label: 'Type', type: 'select', options: ['Vulnerability', 'Incident', 'Risk', 'Security review', 'Audit finding'], required: true }, sev,
    { key: 'affected', label: 'Affected system', type: 'text' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'remediation', label: 'Remediation', type: 'textarea' }] },
  { key: 'config-audits', label: 'Configuration audits', sub: 'Saved configuration check results', group: 'Security Lab', kind: 'config_audit', stages: ['Saved'], fields: [
    { key: 'scope', label: 'Scope', type: 'text', required: true, placeholder: 'e.g. zerobytebusiness.com.ng headers' },
    { key: 'score', label: 'Score', type: 'text', placeholder: 'e.g. 7/10' },
    { key: 'results', label: 'Results', type: 'textarea' }] },
  { key: 'training-log', label: 'Training environments', sub: 'Security training sessions and lab exercises', group: 'Security Lab', kind: 'training_session', stages: ['Planned', 'Done'], fields: [
    { key: 'topic', label: 'Topic', type: 'text', required: true },
    { key: 'environment', label: 'Environment', type: 'text', placeholder: 'Lab / platform used' },
    { key: 'notes', label: 'Notes', type: 'textarea' }] },
  { key: 'hash-tools', label: 'Hash & HMAC', sub: 'SHA-256 / SHA-512 hashes and HMAC, computed locally', group: 'Security Lab', utility: 'hash' },
  { key: 'encode-tools', label: 'Encoding & decoding', sub: 'Base64 and URL encode/decode', group: 'Security Lab', utility: 'encode' },
  { key: 'url-tools', label: 'URL parser', sub: 'Break a URL into protocol, host, path and parameters', group: 'Security Lab', utility: 'url' },
  { key: 'secret-generator', label: 'Secret generator', sub: 'Generate strong random secrets locally', group: 'Security Lab', utility: 'secret' },
  { key: 'header-analysis', label: 'HTTP header analysis', sub: 'Check a site\u2019s security headers from the server', group: 'Security Lab', utility: 'headers' },
  { key: 'dns-inspection', label: 'DNS inspection', sub: 'Look up A, AAAA, MX, TXT, CNAME and NS records', group: 'Security Lab', utility: 'dns' },
  { key: 'log-analysis', label: 'Log analysis', sub: 'Paste logs and count errors, statuses and IPs', group: 'Security Lab', utility: 'logs' },

  // Design / creative tools
  { key: 'design-reviews', label: 'Design reviews & feedback', sub: 'Request and track design reviews', group: 'Design tools', kind: 'design_review', stages: ['Requested', 'In review', 'Changes requested', 'Approved'], fields: [
    { key: 'figma_url', label: 'Design link', type: 'url' },
    { key: 'summary', label: 'Summary', type: 'textarea' },
    { key: 'feedback', label: 'Feedback', type: 'textarea' }] },
  { key: 'component-library', label: 'Component library', sub: 'Approved UI components and how to use them', group: 'Design tools', kind: 'component', stages: ['Draft', 'In review', 'Approved', 'Deprecated'], fields: [
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'usage', label: 'Usage', type: 'textarea' },
    { key: 'link', label: 'Link', type: 'url' }] },
  { key: 'creative-requests', label: 'Creative briefs & requests', sub: 'Request graphics and track them to final asset', group: 'Creative tools', kind: 'creative_request', stages: ['Request', 'Assigned', 'Designing', 'Review', 'Changes requested', 'Approved', 'Final asset'], fields: [
    { key: 'asset_type', label: 'Asset type', type: 'select', options: ['Social graphic', 'Poster', 'Flyer', 'Banner', 'Thumbnail', 'Presentation', 'Other'], required: true },
    { key: 'dimensions', label: 'Dimensions', type: 'text', placeholder: 'e.g. 1080×1350' },
    { key: 'brief', label: 'Brief', type: 'textarea' },
    { key: 'references', label: 'References', type: 'textarea' },
    { key: 'final_url', label: 'Final asset link', type: 'url' }] },
  { key: 'brand-assets', label: 'Brand & media assets', sub: 'Shelf of brand files, media and final assets (links)', group: 'Creative tools', kind: 'asset', stages: ['Current', 'Archived'], fields: [
    { key: 'category', label: 'Category', type: 'select', options: ['Brand', 'Media', 'Final', 'Versions'], required: true },
    { key: 'link', label: 'File link', type: 'url', required: true },
    { key: 'note', label: 'Note', type: 'textarea' }] },
  { key: 'color-contrast', label: 'Color & contrast', sub: 'Check text/background contrast against WCAG', group: 'Design tools', utility: 'color' },

  // Content tools
  { key: 'content-scripts', label: 'Script editor', sub: 'Video and Reel scripts from idea to published', group: 'Writing tools', kind: 'content_item', preset: { content_type: 'Script' }, stages: ['Idea', 'Draft', 'Review', 'Approved', 'Scheduled', 'Published'], fields: contentFields },
  { key: 'content-captions', label: 'Caption editor', sub: 'Social captions from idea to published', group: 'Writing tools', kind: 'content_item', preset: { content_type: 'Caption' }, stages: ['Idea', 'Draft', 'Review', 'Approved', 'Scheduled', 'Published'], fields: contentFields },
  { key: 'content-articles', label: 'Article editor', sub: 'Articles from idea to published', group: 'Writing tools', kind: 'content_item', preset: { content_type: 'Article' }, stages: ['Idea', 'Draft', 'Review', 'Approved', 'Scheduled', 'Published'], fields: contentFields },
  { key: 'content-calendar', label: 'Content calendar', sub: 'Everything scheduled, by publish date', group: 'Writing tools', kind: 'content_item', stages: ['Idea', 'Draft', 'Review', 'Approved', 'Scheduled', 'Published'], fields: contentFields },
  { key: 'text-diff', label: 'Text diff', sub: 'Compare two versions of a text line by line', group: 'Writing tools', utility: 'diff' },

  // Marketing tools
  { key: 'campaign-planner', label: 'Campaign planner', sub: 'Plan campaigns from idea to reported', group: 'Marketing tools', kind: 'campaign', stages: ['Idea', 'Planning', 'Assets in progress', 'Review', 'Scheduled', 'Live', 'Reported'], fields: [
    { key: 'goal', label: 'Goal', type: 'text', required: true },
    { key: 'audience', label: 'Audience', type: 'text' },
    { key: 'channels', label: 'Channels', type: 'text', placeholder: 'Instagram, WhatsApp groups…' },
    { key: 'start_on', label: 'Starts', type: 'date' },
    { key: 'end_on', label: 'Ends', type: 'date' },
    { key: 'kpis', label: 'KPIs', type: 'textarea' }] },
  { key: 'lead-tracker', label: 'Lead tracking', sub: 'Leads and where each one stands', group: 'Marketing tools', kind: 'lead', stages: ['New', 'Contacted', 'Qualified', 'Converted', 'Lost'], fields: [
    { key: 'source', label: 'Source', type: 'text', placeholder: 'Instagram DM, group, referral…' },
    { key: 'contact', label: 'Contact', type: 'text', placeholder: 'Handle, phone or email' },
    { key: 'interest', label: 'Interested in', type: 'text' },
    { key: 'notes', label: 'Notes', type: 'textarea' }] },
  { key: 'analytics-log', label: 'Analytics log', sub: 'Reach, followers, engagement and conversions by period', group: 'Marketing tools', kind: 'analytics_entry', stages: ['Entered'], fields: [
    { key: 'period', label: 'Period', type: 'text', required: true, placeholder: 'e.g. 15–21 Dec 2026' },
    { key: 'source', label: 'Source', type: 'text', required: true, placeholder: 'Instagram insights…' },
    { key: 'reach', label: 'Reach', type: 'number' },
    { key: 'followers', label: 'Followers', type: 'number' },
    { key: 'engagement', label: 'Engagement', type: 'number' },
    { key: 'conversions', label: 'Conversions', type: 'number' }] },
  { key: 'marketing-reports', label: 'Marketing reports', sub: 'Period reports from draft to shared', group: 'Marketing tools', kind: 'marketing_report', stages: ['Draft', 'Reviewed', 'Shared'], fields: [
    { key: 'period', label: 'Period', type: 'text', required: true },
    { key: 'summary', label: 'Summary', type: 'textarea' },
    { key: 'results', label: 'Results', type: 'textarea' }] },
  { key: 'utm-builder', label: 'UTM link builder', sub: 'Build tracked campaign links', group: 'Marketing tools', utility: 'utm' },

  // Finance / customer service tools (beside the Finance and HR modules)
  { key: 'reconciliation-log', label: 'Reconciliation log', sub: 'Period reconciliations and what was checked', group: 'Finance tools', kind: 'reconciliation', stages: ['Open', 'Checking', 'Reconciled', 'Issue'], fields: [
    { key: 'period', label: 'Period', type: 'text', required: true },
    { key: 'account', label: 'Account / channel', type: 'text', placeholder: 'Paystack, bank…' },
    { key: 'notes', label: 'Notes', type: 'textarea' }] },
  { key: 'vendor-watch', label: 'Vendor & renewal watch', sub: 'Subscriptions, vendors and renewal dates', group: 'Finance tools', kind: 'vendor', stages: ['Active', 'Renewing', 'Cancelled'], fields: [
    { key: 'vendor', label: 'Vendor', type: 'text', required: true },
    { key: 'plan', label: 'Plan', type: 'text' },
    { key: 'cost', label: 'Cost', type: 'text', placeholder: 'e.g. ₦7,500/month' },
    { key: 'renews_on', label: 'Renews on', type: 'date' },
    { key: 'notes', label: 'Notes', type: 'textarea' }] },
  { key: 'escalations', label: 'Escalations', sub: 'Customer issues escalated and their outcome', group: 'Support tools', kind: 'escalation', stages: ['Open', 'With technical team', 'Resolved'], fields: [
    { key: 'customer', label: 'Customer', type: 'text', required: true }, sev,
    { key: 'issue', label: 'Issue', type: 'textarea' },
    { key: 'escalated_to', label: 'Escalated to', type: 'text', placeholder: 'Frontend, Backend, DevOps, Security' },
    { key: 'outcome', label: 'Outcome', type: 'textarea' }] },
  { key: 'customer-feedback', label: 'Customer feedback', sub: 'What customers are saying, on record', group: 'Support tools', kind: 'feedback', stages: ['New', 'Reviewed', 'Acted on'], fields: [
    { key: 'customer', label: 'Customer', type: 'text' },
    { key: 'channel', label: 'Channel', type: 'text' },
    { key: 'feedback', label: 'Feedback', type: 'textarea', required: true }] },
];

export const SPECIALIST_BY_KEY = new Map(SPECIALIST_TOOLS.map((t) => [t.key, t]));
export const isSpecialistTool = (key: string) => SPECIALIST_BY_KEY.has(key);

// Default specialist tool set per system department slug (seeded in 0053;
// department admins can edit the set afterwards).
export const DEPARTMENT_SPECIALIST_TOOLS: Record<string, string[]> = {
  'frontend-development': ['bug-tracker', 'repositories', 'api-tester', 'json-tools', 'http-inspector', 'color-contrast'],
  'backend-development': ['bug-tracker', 'repositories', 'api-tester', 'json-tools', 'jwt-tools', 'cron-explainer', 'uuid-generator', 'webhook-log'],
  'devops': ['incident-log', 'domain-watch', 'backup-log', 'repositories', 'cron-explainer', 'status-reference', 'http-inspector'],
  'cybersecurity': ['security-issues', 'config-audits', 'training-log', 'hash-tools', 'jwt-tools', 'encode-tools', 'url-tools', 'secret-generator', 'header-analysis', 'dns-inspection', 'log-analysis'],
  'ui-ux-design': ['design-reviews', 'component-library', 'color-contrast'],
  'graphics-creative': ['creative-requests', 'brand-assets', 'color-contrast'],
  'content': ['content-scripts', 'content-captions', 'content-articles', 'content-calendar', 'text-diff', 'brand-assets'],
  'marketing': ['campaign-planner', 'lead-tracker', 'analytics-log', 'marketing-reports', 'utm-builder', 'url-tools'],
  'finance': ['reconciliation-log', 'vendor-watch'],
  'customer-service': ['escalations', 'customer-feedback'],
};
