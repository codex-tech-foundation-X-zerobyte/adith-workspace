import { officeData } from '@/lib/officeData';import { OfficeView } from '@/components/ws/OfficeViews';
export default async function Page({searchParams}:{searchParams:Promise<any>}){return <OfficeView d={await officeData()} path="/hq/office" sp={await searchParams}/>}
