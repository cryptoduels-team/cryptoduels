/**
 * Centralized GSAP plugin registry.
 *
 * Register all plugins ONCE here. Every animation component imports from
 * this file instead of calling gsap.registerPlugin() individually.
 *
 * See: gsap-react skill §5 — "Plugin Registration Pattern"
 */

'use client';

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

export { gsap, ScrollTrigger, useGSAP };
