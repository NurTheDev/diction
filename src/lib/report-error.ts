'use client';
import * as Sentry from '@sentry/nextjs';
import {useEffect} from 'react';

/** Sends a crash an error screen caught to Sentry. Server errors arrive with a `digest` and were already reported on the server. */
export function useReportError(error:unknown){
  useEffect(()=>{if(!(error as {digest?:string}|null)?.digest)Sentry.captureException(error);},[error]);
}
