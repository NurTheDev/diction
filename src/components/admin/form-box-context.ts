'use client';
import {createContext} from 'react';

/** Inside a box that closes after saving: tell it the save went through, with the words to show. */
export const FormBoxContext=createContext<((message:string)=>void)|null>(null);
