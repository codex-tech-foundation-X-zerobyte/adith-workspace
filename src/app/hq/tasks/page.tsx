import { officeData } from '@/lib/officeData';import { TasksView } from '@/components/ws/OfficeViews';
export default async function Page({searchParams}:{searchParams:Promise<any>}){return <TasksView d={await officeData()} path="/hq/tasks" sp={await searchParams}/>}
