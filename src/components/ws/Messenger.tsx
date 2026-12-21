import { loadMessenger } from '@/lib/messengerData';
import ChatView from './ChatView';

// Messages for people and for channels. Used by HQ (all companies) and by
// each company. Data and access rules load here on the server; ChatView
// owns the collapsible panes and the phone list -> conversation flow.
export default async function Messenger({ base, companyId, slug, canCreate, sp }: { base: string; companyId?: string; slug?: string; canCreate?: boolean; sp: { dm?: string; ch?: string; q?: string; error?: string } }) {
  const d = await loadMessenger({ companyId, dm: sp.dm, ch: sp.ch, q: sp.q });
  return <ChatView base={base} slug={slug} canCreate={canCreate} sp={sp} d={d} />;
}
