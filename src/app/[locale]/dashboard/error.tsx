'use client';
import {PortalError} from '@/components/portal/portal-error';
import {useReportError} from '@/lib/report-error';
export default function ErrorPage({error,reset}:{error:Error;reset:()=>void}){useReportError(error);return <PortalError reset={reset}/>}
