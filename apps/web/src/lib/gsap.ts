/**
 * Centralized GSAP plugin registry.
 *
 * Register all plugins ONCE here. Every animation component imports from
 * this file instead of calling gsap.registerPlugin() individually.
 *
 * See: gsap-react skill §5 — "Plugin Registration Pattern"
 */

'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(useGSAP, ScrollTrigger);

export { gsap, ScrollTrigger, useGSAP };
