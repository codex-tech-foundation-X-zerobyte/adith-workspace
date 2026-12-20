import { officeData } from '@/lib/officeData';import { DecisionsView } from '@/components/ws/OfficeViews';
export default async function Page({searchParams}:{searchParams:Promise<any>}){return <DecisionsView d={await officeData()} path="/hq/decisions" sp={await searchParams}/>}
